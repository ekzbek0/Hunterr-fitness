/**
 * Koç mesocycle: 4 loading weeks then 1 deload week, counted in Monday-based
 * local weeks from the week the PPL plan was accepted. Guidance only: the
 * accepted prescription never changes by itself (TRAINING_RULES "Change
 * lifecycle"); the coach tells the user what the week is for.
 */
import { addDays, weekStartOf } from '@/domain/training/schedule';

export const MESOCYCLE_WEEKS = 5;

export interface MesocycleWeek {
  /** 1..5; 5 = deload. */
  week: number;
  /** 1-based mesocycle number since the start. */
  cycle: number;
  deload: boolean;
  /** Short Turkish guidance for the week (no automatic prescription change). */
  rirGuide: string;
}

// Never below RIR 2: TRAINING_RULES needs RIR >= 2 in every work set as evidence
// for a load increase, and the accepted PPL prescription is RIR 2.
const GUIDE = [
  'RIR 2-3, tekniği oturt',
  'RIR 2, tekrar aralığının üstüne doğru ilerle',
  'RIR 2, en yoğun hafta; RIR 2’nin altına inme',
  'RIR 2, haftalık değerlendirmede yük artışı önerisi gelebilir',
  'Deload önerisi: istersen hareket başına 1 set ve daha hafif yük, RIR 4',
];

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function mesocycleWeek(startedOn: string, today: string): MesocycleWeek | null {
  const start = weekStartOf(startedOn);
  const current = weekStartOf(today);
  const weeks = Math.floor(daysBetween(start, current) / 7);
  if (weeks < 0) return null;
  const week = (weeks % MESOCYCLE_WEEKS) + 1;
  return { week, cycle: Math.floor(weeks / MESOCYCLE_WEEKS) + 1, deload: week === MESOCYCLE_WEEKS, rirGuide: GUIDE[week - 1] };
}

/** First day of the next deload week (for the plan screen). */
export function nextDeloadStart(startedOn: string, today: string): string | null {
  const w = mesocycleWeek(startedOn, today);
  if (!w) return null;
  return addDays(weekStartOf(today), 7 * ((MESOCYCLE_WEEKS - w.week + MESOCYCLE_WEEKS) % MESOCYCLE_WEEKS));
}
