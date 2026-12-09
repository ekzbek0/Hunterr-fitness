/**
 * Daily nutrition targets. The estimate is a starting point the user can
 * edit, never a prescription: maintenance ≈ kg × 33 kcal, bulk ×1.1,
 * cut ×0.8; protein 2.0 g/kg (2.2 on a cut), fat 0.8 g/kg (0.7 on a cut),
 * carbohydrate fills the rest. A calorie floor blocks crash diets.
 */
export type NutritionGoal = 'bulk' | 'maintain' | 'cut';

export interface NutritionTargets {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** Below this the app never suggests or accepts a daily target. */
export const KCAL_FLOOR = 1200;
export const KCAL_CEILING = 6000;
export const PROTEIN_MAX_G = 400;
export const FAT_MAX_G = 400;
export const WEIGHT_RANGE_KG = { min: 30, max: 300 } as const;

/** Rounds half up despite binary float error (85 × 0.7 = 59.4999…). */
const roundHalfUp = (v: number) => Math.round(v + 1e-9);

const FACTOR: Record<NutritionGoal, number> = { bulk: 1.1, maintain: 1, cut: 0.8 };

export function estimateTargets(weightKg: number, goal: NutritionGoal): NutritionTargets {
  if (!Number.isFinite(weightKg) || weightKg < WEIGHT_RANGE_KG.min || weightKg > WEIGHT_RANGE_KG.max) {
    throw new RangeError('weight');
  }
  const raw = Math.round((weightKg * 33 * FACTOR[goal]) / 10) * 10;
  const kcal = Math.min(KCAL_CEILING, Math.max(KCAL_FLOOR, raw));
  const proteinG = Math.min(PROTEIN_MAX_G, roundHalfUp(weightKg * (goal === 'cut' ? 2.2 : 2.0)));
  const fatG = Math.min(FAT_MAX_G, roundHalfUp(weightKg * (goal === 'cut' ? 0.7 : 0.8)));
  const carbsG = Math.max(0, Math.floor((kcal - proteinG * 4 - fatG * 9) / 4));
  return { kcal, proteinG, carbsG, fatG };
}

export type TargetError = 'kcal-floor' | 'kcal' | 'protein' | 'carbs' | 'fat' | 'macro-sum';

const intIn = (v: number, min: number, max: number) => Number.isInteger(v) && v >= min && v <= max;

export function validateTargets(t: NutritionTargets): { ok: true; value: NutritionTargets } | { ok: false; error: TargetError } {
  if (!Number.isFinite(t.kcal)) return { ok: false, error: 'kcal' };
  if (t.kcal < KCAL_FLOOR) return { ok: false, error: 'kcal-floor' };
  if (!intIn(t.kcal, KCAL_FLOOR, KCAL_CEILING)) return { ok: false, error: 'kcal' };
  if (!intIn(t.proteinG, 0, PROTEIN_MAX_G)) return { ok: false, error: 'protein' };
  if (!intIn(t.carbsG, 0, 1000)) return { ok: false, error: 'carbs' };
  if (!intIn(t.fatG, 0, FAT_MAX_G)) return { ok: false, error: 'fat' };
  const fromMacros = t.proteinG * 4 + t.carbsG * 4 + t.fatG * 9;
  if (Math.abs(fromMacros - t.kcal) > t.kcal * 0.15) return { ok: false, error: 'macro-sum' };
  return { ok: true, value: { kcal: t.kcal, proteinG: t.proteinG, carbsG: t.carbsG, fatG: t.fatG } };
}

/**
 * A calorie target shown as a ±10 % range (rounded to 10 kcal, never below
 * the floor): users of rigid exact targets report guilt and disengagement.
 */
export interface KcalRange {
  low: number;
  high: number;
}

export function targetRange(kcal: number): KcalRange {
  const r10 = (v: number) => Math.round(v / 10 + 1e-9) * 10;
  return { low: Math.max(KCAL_FLOOR, r10(kcal * 0.9)), high: r10(kcal * 1.1) };
}

/** Neutral day status; the UI never colours it as a failure. */
export function kcalStatus(total: number, range: KcalRange): 'empty' | 'below' | 'in' | 'above' {
  if (total <= 0) return 'empty';
  if (total < range.low) return 'below';
  return total > range.high ? 'above' : 'in';
}
