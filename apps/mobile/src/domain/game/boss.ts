/**
 * Zirve haftası "boss": week 4 of the coach PPL mesocycle gets an original
 * guardian. It is beaten by showing up as planned: every planned training day
 * of that week has its daily core completed, and planned/illness recovery
 * counts exactly like training. No extra sets, no lower RIR, no XP; a lost boss
 * week has no consequence. Cosmetic only.
 */
import { mesocycleWeek } from '@/domain/coach/mesocycle';
import { weekStartOf } from '@/domain/training/schedule';

export const BOSS_MESOCYCLE_WEEK = 4;
const NAMES = ['Demir Muhafız', 'Gölge Bekçisi', 'Fırtına Devi', 'Kristal Golem', 'Kül Ejderi', 'Sis Avcısı'] as const;

export interface BossWeek {
  weekStart: string;
  cycle: number;
  name: string;
}

export function bossForWeek(pplStartedOn: string | null, date: string): BossWeek | null {
  if (!pplStartedOn) return null;
  const m = mesocycleWeek(pplStartedOn, date);
  if (!m || m.week !== BOSS_MESOCYCLE_WEEK) return null;
  return { weekStart: weekStartOf(date), cycle: m.cycle, name: NAMES[(m.cycle - 1) % NAMES.length] };
}

export function bossVictory(plannedDates: readonly string[], completedCoreDates: ReadonlySet<string>): { done: number; target: number; won: boolean } {
  const target = plannedDates.length;
  const done = plannedDates.filter((x) => completedCoreDates.has(x)).length;
  return { done, target, won: target > 0 && done === target };
}
