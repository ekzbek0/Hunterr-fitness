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

const GUIDE = ['RIR 2', 'RIR 1-2', 'RIR 1, izolede 0-1', 'RIR 1, izolede 0-1', 'Deload: hareket başına 1 set, yük %10-15 aşağı, RIR 4'];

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
