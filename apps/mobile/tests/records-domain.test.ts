/** Kişisel rekorlar (derived, never stored), weekly work sets, cosmetic achievements. Pure. */
import { describe, expect, it } from 'vitest';

import { achievementsFor, ACHIEVEMENTS } from '@/domain/game/achievements';
import { bestRecords, recordEvents, weeklyWorkSets } from '@/domain/progress/records';
import { buildExerciseSeries, type SeriesSessionInput } from '@/domain/progress/series';

const work = (exerciseId: string, load: number, reps: number, unit: 'kg' | 'lb' = 'kg') =>
  ({ exerciseId, kind: 'work' as const, load, reps, unit, loadConvention: 'total' as const });
const warm = (exerciseId: string, load: number, reps: number) => ({ ...work(exerciseId, load, reps), kind: 'warmup' as const });
const session = (date: string, sets: SeriesSessionInput['sets']): SeriesSessionInput => ({ sessionId: `s-${date}`, date, sets });

describe('personal records (no 1RM, kg and lb never merged)', () => {
  const series = buildExerciseSeries([
    session('2026-11-02', [work('bb-bench-press', 60, 8), work('bb-bench-press', 60, 7)]),
    session('2026-11-04', [work('bb-bench-press', 60, 9), warm('bb-bench-press', 100, 1)]),
    session('2026-11-06', [work('bb-bench-press', 62.5, 6)]),
    session('2026-11-09', [work('bb-bench-press', 62.5, 6), work('bb-bench-press', 50, 12)]),
    session('2026-11-09', [work('bb-bench-press', 140, 5, 'lb')]),
  ]);

  it('first session is the baseline; heavier load or more reps at the same top load is a record; warm-ups never count', () => {
    const ev = recordEvents(series).filter((e) => e.unit === 'kg');
    expect(ev.map((e) => [e.date, e.kind, e.value, e.reps])).toEqual([
      ['2026-11-04', 'reps-at-load', 60, 9],
      ['2026-11-06', 'top-load', 62.5, 6],
    ]);
    expect(ev[1].previous).toBe(60);
  });

  it('best record per series: heaviest load with the most reps there, earliest date it was reached', () => {
    const best = bestRecords(series);
    const kg = best.find((b) => b.unit === 'kg')!;
    expect(kg).toMatchObject({ exerciseId: 'bb-bench-press', metric: 'load', value: 62.5, reps: 6, date: '2026-11-06', sessions: 4 });
    const lb = best.find((b) => b.unit === 'lb')!;
    expect(lb).toMatchObject({ value: 140, reps: 5, sessions: 1 });
  });

  it('bodyweight / band series use reps', () => {
    const s = buildExerciseSeries([
      session('2026-11-02', [work('pull-up', 0, 5)]),
      session('2026-11-04', [work('pull-up', 0, 7)]),
      session('2026-11-06', [work('pull-up', 0, 6)]),
    ]);
    expect(recordEvents(s).map((e) => [e.kind, e.value])).toEqual([['best-reps', 7]]);
    expect(bestRecords(s)[0]).toMatchObject({ metric: 'reps', value: 7, date: '2026-11-04' });
  });
});

describe('weekly work sets (Monday weeks, zeros kept, oldest first)', () => {
  it('counts work sets per week for the last N weeks', () => {
    const w = weeklyWorkSets(
      [
        { date: '2026-11-09', workSets: 10 },
        { date: '2026-11-11', workSets: 8 },
        { date: '2026-10-28', workSets: 5 },
        { date: '2026-08-01', workSets: 99 },
      ],
      '2026-11-12',
      4,
    );
    expect(w).toEqual([
      { weekStart: '2026-10-19', workSets: 0 },
      { weekStart: '2026-10-26', workSets: 5 },
      { weekStart: '2026-11-02', workSets: 0 },
      { weekStart: '2026-11-09', workSets: 18 },
    ]);
  });
});

describe('achievements (cosmetic only, no XP)', () => {
  it('unlock from record count and training tier; ids are unique; none carries XP', () => {
    const none = achievementsFor({ recordCount: 0, tierReached: 1, bestStreak: 0, recoveryDays: 0, weeklyReviews: 0, bossWins: 0 });
    expect(none.every((a) => !a.unlocked)).toBe(true);
    const some = achievementsFor({ recordCount: 10, tierReached: 3, bestStreak: 0, recoveryDays: 0, weeklyReviews: 0, bossWins: 0 });
    const ids = some.filter((a) => a.unlocked).map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(['first-record', 'record-10', 'tier-2', 'tier-3']));
    expect(ids).not.toContain('tier-4');
    expect(ids).not.toContain('record-25');
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(ACHIEVEMENTS.length);
    expect(ACHIEVEMENTS.every((a) => !('xp' in a))).toBe(true);
  });
});
