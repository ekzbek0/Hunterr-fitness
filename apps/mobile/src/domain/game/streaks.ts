/**
 * Seri: consecutive local days with a completed daily core. Training, planned
 * recovery and illness recovery all count the same. A missed day only restarts
 * the current count: no debt, no make-up work, and the best is kept. Today
 * still open never breaks the streak. The user can hide streaks entirely.
 */
import { addDays } from '@/domain/training/schedule';

export interface StreakDay {
  localDate: string;
  /** Daily core completed (any resolution). */
  positive: boolean;
}

export function dayStreak(days: readonly StreakDay[], today: string): { current: number; best: number } {
  const positive = new Set(days.filter((x) => x.positive && x.localDate <= today).map((x) => x.localDate));
  const sorted = [...positive].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const date of sorted) {
    run = prev !== null && addDays(prev, 1) === date ? run + 1 : 1;
    best = Math.max(best, run);
    prev = date;
  }
  let current = 0;
  let cursor = positive.has(today) ? today : addDays(today, -1);
  while (positive.has(cursor)) {
    current += 1;
    cursor = addDays(cursor, -1);
  }
  return { current, best };
}
