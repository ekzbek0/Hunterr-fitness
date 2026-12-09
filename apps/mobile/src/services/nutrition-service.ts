/**
 * Beslenme service: user-owned daily targets, a free-text meal log and the
 * single XP link — when the user chose the "protein" habit and today's logged
 * protein reaches the target, that existing 15 XP habit slot is completed
 * (granted once by the ledger). Calories, deficits or restriction never earn XP.
 */
import { newId } from '@/data/ids';
import type { AvciRepository, Meal, QuestSlot, StoreTx } from '@/data/types';
import type { CoachNutritionTargets } from '@/domain/coach/orchestrator';
import { habitTitle } from '@/domain/game/quests';
import { dailyTotals, validateMeal, type DailyTotals, type MealError, type MealInput } from '@/domain/nutrition/meals';
import {
  estimateTargets,
  validateTargets,
  WEIGHT_RANGE_KG,
  type NutritionGoal,
  type NutritionTargets,
  type TargetError,
} from '@/domain/nutrition/targets';
import { addDays } from '@/domain/training/schedule';
import { AvciService, systemClock, type Clock } from '@/services/avci-service';

export type NutritionResult<T> = { status: 'ok'; value: T } | { status: 'rejected'; reason: string };

/** Days of history offered for "repeat a meal". */
export const RECENT_MEAL_DAYS = 14;
const MAX_RECENT = 8;

export interface NutritionSnapshot {
  today: string;
  goal: NutritionGoal | null;
  targets: NutritionTargets | null;
  /** Starting-point estimate from the latest kg body weight; null without one (lb is never converted). */
  estimate: { weightKg: number; targets: NutritionTargets } | null;
  meals: Meal[];
  totals: DailyTotals;
  /** Distinct recent meals (newest first) for one-tap repeat. */
  recent: Meal[];
  /** Today's protein habit slot, when the user chose that habit. */
  proteinHabit: { slotKey: string; completed: boolean } | null;
}

const PROTEIN_HABIT = 'protein';

/**
 * Today's habit slot for "protein". Slots snapshot their habit when the day
 * opens, so a mid-day habit change does not move today's link.
 */
function proteinSlot(slots: readonly QuestSlot[]): QuestSlot | null {
  const title = habitTitle(PROTEIN_HABIT);
  return slots.find((s) => s.kind === 'habit' && s.title === title) ?? null;
}

/** Latest kg body-weight measurement (no unit conversion). */
async function latestKg(tx: StoreTx): Promise<number | null> {
  const m = (await tx.listMeasurements()).find((x) => x.type === 'body-weight' && x.deletedAt === null);
  if (!m || m.unit !== 'kg') return null;
  return m.value >= WEIGHT_RANGE_KG.min && m.value <= WEIGHT_RANGE_KG.max ? m.value : null;
}

/** Coach hook: today's targets plus logged protein, read inside the coach's transaction. */
export async function coachNutrition(tx: StoreTx, today: string): Promise<CoachNutritionTargets | null> {
  const s = await tx.getSettings();
  if (!s.nutrition.targets) return null;
  const totals = dailyTotals(await tx.listMeals(today, today), today);
  return { ...s.nutrition.targets, proteinTodayG: totals.meals > 0 ? totals.proteinG : null };
}

export class NutritionService {
  private readonly avci: AvciService;

  constructor(
    private readonly repo: AvciRepository,
    private readonly clock: Clock = systemClock,
  ) {
    this.avci = new AvciService(repo, clock);
  }

  async load(): Promise<NutritionResult<NutritionSnapshot>> {
    const snap = await this.avci.loadToday();
    if (!snap.profile || !snap.today) return { status: 'rejected', reason: 'no-profile' };
    const today = snap.today.localDate;
    const habitSlot = proteinSlot(snap.slots)?.slotKey ?? null;
    return this.repo.transaction(async (tx) => {
      const s = await tx.getSettings();
      const meals = await tx.listMeals(today, today);
      const history = await tx.listMeals(addDays(today, -RECENT_MEAL_DAYS), today);
      const seen = new Set<string>();
      const recent: Meal[] = [];
      for (const m of history) {
        const key = m.name.toLocaleLowerCase('tr');
        if (seen.has(key)) continue;
        seen.add(key);
        recent.push(m);
        if (recent.length >= MAX_RECENT) break;
      }
      const kg = await latestKg(tx);
      const slot = habitSlot ? await tx.getSlot(snap.today!.id, habitSlot) : null;
      return {
        status: 'ok',
        value: {
          today,
          goal: s.nutrition.goal,
          targets: s.nutrition.targets,
          estimate: kg === null ? null : { weightKg: kg, targets: estimateTargets(kg, s.nutrition.goal ?? 'maintain') },
          meals,
          totals: dailyTotals(meals, today),
          recent,
          proteinHabit: slot ? { slotKey: slot.slotKey, completed: slot.status === 'completed' } : null,
        },
      };
    });
  }

  async setTargets(goal: NutritionGoal, targets: NutritionTargets): Promise<NutritionResult<NutritionTargets>> {
    if (!['bulk', 'maintain', 'cut'].includes(goal)) return { status: 'rejected', reason: 'goal' };
    const v = validateTargets(targets);
    if (!v.ok) return { status: 'rejected', reason: v.error satisfies TargetError };
    return this.repo.transaction(async (tx) => {
      const s = await tx.getSettings();
      await tx.putSettings({ ...s, nutrition: { goal, targets: v.value } });
      return { status: 'ok', value: v.value };
    });
  }

  async clearTargets(): Promise<NutritionResult<null>> {
    return this.repo.transaction(async (tx) => {
      const s = await tx.getSettings();
      await tx.putSettings({ ...s, nutrition: { goal: null, targets: null } });
      return { status: 'ok', value: null };
    });
  }

  async addMeal(input: MealInput): Promise<NutritionResult<{ meal: Meal; habitCompleted: boolean }>> {
    const v = validateMeal(input);
    if (!v.ok) return { status: 'rejected', reason: v.error satisfies MealError };
    const snap = await this.avci.loadToday();
    if (!snap.profile || !snap.today) return { status: 'rejected', reason: 'no-profile' };
    const day = snap.today;
    const meal: Meal = { ...v.value, id: newId(), localDate: day.localDate, recordedAt: this.clock.now().toISOString() };
    const reached = await this.repo.transaction(async (tx) => {
      await tx.insertMeal(meal);
      const s = await tx.getSettings();
      if (!s.nutrition.targets) return false;
      return dailyTotals(await tx.listMeals(day.localDate, day.localDate), day.localDate).proteinG >= s.nutrition.targets.proteinG;
    });
    let habitCompleted = false;
    const slot = proteinSlot(snap.slots);
    if (reached && slot && slot.status === 'open') {
      // Same path as tapping the habit: one ledger entry per day, never more.
      const r = await this.avci.completeHabit(day.id, slot.slotKey);
      habitCompleted = r.status === 'awarded';
    }
    return { status: 'ok', value: { meal, habitCompleted } };
  }

  /** Logs a copy of an earlier meal for today (common request in meal-log apps). */
  async repeatMeal(id: string): Promise<NutritionResult<{ meal: Meal; habitCompleted: boolean }>> {
    const m = await this.repo.transaction((tx) => tx.getMeal(id));
    if (!m) return { status: 'rejected', reason: 'not-found' };
    return this.addMeal({ name: m.name, kcal: m.kcal, proteinG: m.proteinG, carbsG: m.carbsG, fatG: m.fatG });
  }

  async deleteMeal(id: string): Promise<NutritionResult<null>> {
    return this.repo.transaction(async (tx) => {
      if (!(await tx.getMeal(id))) return { status: 'rejected', reason: 'not-found' };
      await tx.deleteMeal(id);
      return { status: 'ok', value: null };
    });
  }
}
