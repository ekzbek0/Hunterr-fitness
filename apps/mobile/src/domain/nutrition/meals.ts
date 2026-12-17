/** Meal log: free-text name + optional macros. No food database, no judgement words. */
export interface MealInput {
  name: string;
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

export type MealError = 'name' | 'empty' | 'kcal' | 'protein' | 'carbs' | 'fat';

export const MEAL_NAME_MAX = 60;
const LIMITS = { kcal: 5000, proteinG: 300, carbsG: 1000, fatG: 400 } as const;
const ERR: Record<keyof typeof LIMITS, MealError> = { kcal: 'kcal', proteinG: 'protein', carbsG: 'carbs', fatG: 'fat' };

const round1 = (v: number) => Math.round(v * 10) / 10;

export function validateMeal(input: MealInput): { ok: true; value: MealInput } | { ok: false; error: MealError } {
  const name = typeof input.name === 'string' ? input.name.trim() : '';
  if (name.length < 1 || name.length > MEAL_NAME_MAX) return { ok: false, error: 'name' };
  const out: MealInput = { name, kcal: null, proteinG: null, carbsG: null, fatG: null };
  for (const k of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    const v = input[k];
    if (v === null || v === undefined) continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > LIMITS[k]) return { ok: false, error: ERR[k] };
    out[k] = round1(v);
  }
  if (out.kcal === null && out.proteinG === null && out.carbsG === null && out.fatG === null) return { ok: false, error: 'empty' };
  return { ok: true, value: out };
}

export interface MealLike {
  localDate: string;
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
}

export interface DailyTotals {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  meals: number;
}

export function dailyTotals(meals: readonly MealLike[], localDate: string): DailyTotals {
  const t: DailyTotals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, meals: 0 };
  for (const m of meals) {
    if (m.localDate !== localDate) continue;
    t.meals += 1;
    t.kcal += m.kcal ?? 0;
    t.proteinG += m.proteinG ?? 0;
    t.carbsG += m.carbsG ?? 0;
    t.fatG += m.fatG ?? 0;
  }
  return { ...t, kcal: round1(t.kcal), proteinG: round1(t.proteinG), carbsG: round1(t.carbsG), fatG: round1(t.fatG) };
}
