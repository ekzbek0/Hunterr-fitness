/**
 * Koç service: gathers the coach's inputs from real records, runs the
 * rule-based orchestrator, stores the user's coach preferences and health
 * markers, and keeps the monotonic training tier. It never writes a plan by
 * itself: the PPL plan is accepted through AvciService (preview + explicit
 * acceptance + immutable plan version), load increases still need the weekly
 * review proposal flow.
 */
import { newId } from '@/data/ids';
import type { AvciRepository, CoachSettings, HealthMarker, PlanVersion, StoreTx } from '@/data/types';
import { evaluateHealth, validateHealthMarker, type DeclaredUse, type HealthMarkerInput } from '@/domain/coach/health';
import { runCoach, type CoachNutritionTargets, type CoachOutput } from '@/domain/coach/orchestrator';
import { SUPPLEMENTS, type SupplementId } from '@/domain/coach/supplements';
import { evaluateTier, type TierEvaluation, type TierSet } from '@/domain/coach/tier';
import { isValidTimeZone, localDateIn } from '@/domain/game/task-day';
import type { Program, ProgramChange } from '@/domain/training/program';
import { suggestCore } from '@/domain/training/readiness';
import { addDays, buildWeek, weekStartOf } from '@/domain/training/schedule';
import { coachNutrition } from '@/services/nutrition-service';
import { AvciService, systemClock, type Clock, type TrainingResult } from '@/services/avci-service';

/** Window for tier performance evidence (finished sessions). */
export const TIER_EVIDENCE_DAYS = 28;

export interface CoachSnapshot {
  today: string;
  settings: CoachSettings;
  markers: HealthMarker[];
  briefing: CoachOutput;
  tier: { current: number; reached: number; reachedOn: string | null; promoted: boolean; evaluation: TierEvaluation };
  hasTrainingProfile: boolean;
  trainingDays: number;
  weight: { value: number; unit: 'kg' | 'lb'; source: 'measurement' | 'profile' } | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (v: string) => {
  if (!DATE_RE.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
};

export class CoachService {
  private readonly avci: AvciService;

  constructor(
    private readonly repo: AvciRepository,
    private readonly clock: Clock = systemClock,
    /** Supplies today's nutrition targets inside the same transaction (default: the meal log). */
    private readonly nutrition: (tx: StoreTx, today: string) => Promise<CoachNutritionTargets | null> = coachNutrition,
  ) {
    this.avci = new AvciService(repo, clock);
  }

  /** Briefing for today. Opens today's task day like the other screens do; stores a newly reached tier. */
  async load(): Promise<TrainingResult<CoachSnapshot>> {
    const todaySnap = await this.avci.loadToday();
    if (!todaySnap.profile || !todaySnap.today) return { status: 'rejected', reason: 'no-profile' };
    const today = todaySnap.today.localDate;
    const taskDayId = todaySnap.today.id;
    return this.repo.transaction(async (tx) => {
      const settings = await tx.getSettings();
      const markers = await tx.listHealthMarkers();
      const tp = await tx.getTrainingProfile();
      const checkin = await tx.getCheckin(taskDayId);
      const plan = await tx.getLatestPlan();
      const weight = await this.bodyWeight(tx, tp?.weightKg ?? null);
      const health = { markers, declaredUse: settings.coach.declaredUse, nextLabDue: settings.coach.nextLabDue };

      const tierEval = evaluateTier({
        bodyWeight: weight ? { value: weight.value, unit: weight.unit } : null,
        adherence: await this.adherence(tx),
        safetyFlagsLast14Days: await this.safetyFlags(tx, today),
        healthLevel: evaluateHealth({ ...health, today }).level,
        bestSets: await this.recentWorkSets(tx, today),
      });
      let coach = settings.coach;
      let promoted = false;
      if (tierEval.tier > coach.tierReached) {
        coach = { ...coach, tierReached: tierEval.tier, tierReachedOn: today };
        await tx.putSettings({ ...settings, coach });
        promoted = true;
      }

      const briefing = runCoach({
        today,
        checkin: checkin ? suggestCore(checkin) : null,
        health,
        pplStartedOn: coach.pplStartedOn,
        plannedToday: plan ? await this.plannedToday(tx, plan, today) : null,
        weightKg: weight && weight.unit === 'kg' ? weight.value : null,
        tier: { tier: coach.tierReached, next: tierEval.next },
        supplements: coach.supplements,
        nutrition: await this.nutrition(tx, today),
      });
      return {
        status: 'ok',
        value: {
          today,
          settings: coach,
          markers,
          briefing,
          tier: { current: tierEval.tier, reached: coach.tierReached, reachedOn: coach.tierReachedOn, promoted, evaluation: tierEval },
          hasTrainingProfile: tp !== null,
          trainingDays: tp?.trainingDays.length ?? 0,
          weight,
        },
      };
    });
  }

  proposePpl() {
    return this.avci.proposeCoachPpl();
  }

  acceptPpl(input: { baseVersionId: string | null; program: Program }): Promise<
    TrainingResult<{ plan: PlanVersion; changes: ProgramChange[] }>
  > {
    return this.avci.acceptCoachPpl(input);
  }

  async addHealthMarker(input: HealthMarkerInput): Promise<TrainingResult<HealthMarker>> {
    // Same "today" as the rest of the app: the open task day's local date.
    const snap = await this.avci.loadToday();
    const today = snap.today?.localDate ?? this.localToday();
    const v = validateHealthMarker(input, today);
    if (!v.ok) return { status: 'rejected', reason: 'invalid', detail: v.error };
    return this.repo.transaction(async (tx) => {
      if (!(await tx.getProfile())) return { status: 'rejected', reason: 'no-profile' };
      const m: HealthMarker = { ...v.value, id: newId(), recordedAt: this.clock.now().toISOString() };
      await tx.insertHealthMarker(m);
      return { status: 'ok', value: m };
    });
  }

  /** Hard delete: the value is gone from the device and from future backups. */
  async deleteHealthMarker(id: string): Promise<TrainingResult<null>> {
    return this.repo.transaction(async (tx) => {
      await tx.deleteHealthMarker(id);
      return { status: 'ok', value: null };
    });
  }

  async setHealthProfile(input: { declaredUse: DeclaredUse; nextLabDue: string | null }): Promise<TrainingResult<CoachSettings>> {
    if (!['none', 'declared', 'prefer-not-to-say'].includes(input.declaredUse)) return { status: 'rejected', reason: 'invalid' };
    if (input.nextLabDue !== null && !isDate(input.nextLabDue)) return { status: 'rejected', reason: 'invalid' };
    return this.updateCoach((c) => ({ ...c, declaredUse: input.declaredUse, nextLabDue: input.nextLabDue }));
  }

  async setSupplements(ids: readonly string[]): Promise<TrainingResult<CoachSettings>> {
    const known = SUPPLEMENTS.map((s) => s.id as string);
    if (!ids.every((id) => known.includes(id))) return { status: 'rejected', reason: 'invalid' };
    const unique = [...new Set(ids)] as SupplementId[];
    return this.updateCoach((c) => ({ ...c, supplements: unique }));
  }

  // ---- internals ----

  private async updateCoach(edit: (c: CoachSettings) => CoachSettings): Promise<TrainingResult<CoachSettings>> {
    return this.repo.transaction(async (tx) => {
      if (!(await tx.getProfile())) return { status: 'rejected', reason: 'no-profile' };
      const s = await tx.getSettings();
      const coach = edit(s.coach);
      await tx.putSettings({ ...s, coach });
      return { status: 'ok', value: coach };
    });
  }

  private localToday(): string {
    const tz = this.clock.timeZone();
    return localDateIn(this.clock.now(), isValidTimeZone(tz) ? tz : 'UTC');
  }

  /** Latest body-weight measurement, else the confirmed profile weight (kg). No conversion. */
  private async bodyWeight(tx: StoreTx, profileKg: number | null): Promise<CoachSnapshot['weight']> {
    const m = (await tx.listMeasurements()).find((x) => x.type === 'body-weight' && x.deletedAt === null);
    if (m && (m.unit === 'kg' || m.unit === 'lb')) return { value: m.value, unit: m.unit, source: 'measurement' };
    return profileKg !== null ? { value: profileKg, unit: 'kg', source: 'profile' } : null;
  }

  private async adherence(tx: StoreTx): Promise<{ planned: number; done: number; weeks: number }> {
    const reviews = await tx.listWeeklyReviews(4);
    return {
      planned: reviews.reduce((s, r) => s + r.summary.planned, 0),
      done: reviews.reduce((s, r) => s + r.summary.done, 0),
      weeks: reviews.length,
    };
  }

  private async safetyFlags(tx: StoreTx, today: string): Promise<number> {
    const from = addDays(today, -13);
    let n = 0;
    for (const d of await tx.listTaskDays(30)) {
      if (d.localDate < from || d.localDate > today) continue;
      const c = await tx.getCheckin(d.id);
      if (c && (c.jointPain === 'yes' || c.illness === 'yes')) n += 1;
    }
    return n;
  }

  private async recentWorkSets(tx: StoreTx, today: string): Promise<TierSet[]> {
    const from = addDays(today, -(TIER_EVIDENCE_DAYS - 1));
    const days = new Map((await tx.listTaskDays(400)).map((d) => [d.id, d.localDate]));
    const sessions = (await tx.listFinishedSessions(200)).filter((s) => {
      const date = days.get(s.taskDayId);
      return date !== undefined && date >= from && date <= today;
    });
    const sets = await tx.listSetsForSessions(sessions.map((s) => s.id));
    return sets
      .filter((x) => x.kind === 'work' && x.loadConvention !== 'band')
      .map((x) => ({ exerciseId: x.exerciseId, load: x.load, unit: x.unit, reps: x.reps }));
  }

  private async plannedToday(tx: StoreTx, plan: PlanVersion, today: string): Promise<{ title: string; exerciseCount: number } | null> {
    const weekStart = weekStartOf(today);
    const sessions = await tx.listSessionsForWeek(weekStart);
    const week = buildWeek(plan.program, weekStart, await tx.listMoves(weekStart), sessions, today);
    const p = week.find((w) => w.date === today);
    if (!p) return null;
    const day = plan.program.days.find((d) => d.id === p.programDayId);
    return { title: p.title, exerciseCount: day?.exercises.length ?? 0 };
  }
}
