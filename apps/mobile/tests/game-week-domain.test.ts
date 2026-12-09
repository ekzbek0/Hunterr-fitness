/** Seri, haftalık meydan okuma, zirve haftası (boss) and the extended achievements. Pure. */
import { describe, expect, it } from 'vitest';

import { achievementsFor } from '@/domain/game/achievements';
import { bossForWeek, bossVictory } from '@/domain/game/boss';
import { challengeForWeek, challengeProgress, type ChallengeWeekInput } from '@/domain/game/challenges';
import { dayStreak } from '@/domain/game/streaks';

const d = (localDate: string, positive = true) => ({ localDate, positive });

describe('day streak (training and planned recovery count the same; no debt)', () => {
  it('counts consecutive completed days; an open today does not break it', () => {
    const days = [d('2026-11-05'), d('2026-11-06'), d('2026-11-07'), d('2026-11-08'), d('2026-11-09', false)];
    expect(dayStreak(days, '2026-11-09')).toEqual({ current: 4, best: 4 });
    expect(dayStreak([...days.slice(0, 4), d('2026-11-09')], '2026-11-09')).toEqual({ current: 5, best: 5 });
  });
  it('a missed day restarts the current streak but keeps the best; missing task days also break it', () => {
    const days = [d('2026-11-01'), d('2026-11-02'), d('2026-11-03'), d('2026-11-05'), d('2026-11-06')];
    expect(dayStreak(days, '2026-11-07')).toEqual({ current: 2, best: 3 });
    expect(dayStreak(days, '2026-11-08')).toEqual({ current: 0, best: 3 });
    expect(dayStreak([], '2026-11-08')).toEqual({ current: 0, best: 0 });
  });
});

const week = (over: Partial<ChallengeWeekInput> = {}): ChallengeWeekInput => ({
  coreDays: 0,
  checkinDays: 0,
  sleep7Days: 0,
  sessions: 0,
  sessionsWithWarmup: 0,
  weeklyReviewDone: false,
  proteinDays: 0,
  hasNutritionTargets: false,
  ...over,
});

describe('weekly challenge (adherence-based, never an exercise quota, no XP)', () => {
  it('is deterministic per week and skips the protein challenge without targets', () => {
    const a = challengeForWeek('2026-11-09', false);
    expect(challengeForWeek('2026-11-09', false)).toEqual(a);
    const ids = new Set<string>();
    for (let i = 0; i < 20; i++) ids.add(challengeForWeek(`2026-${String(1 + (i % 12)).padStart(2, '0')}-0${1 + (i % 7)}`, false).id);
    expect(ids.has('protein')).toBe(false);
    expect(ids.size).toBeGreaterThan(2);
  });
  it('progress is capped at the target and done only when reached', () => {
    const c = { id: 'core-days' as const, title: '', target: 5 };
    expect(challengeProgress(c, week({ coreDays: 3 }))).toEqual({ progress: 3, target: 5, done: false });
    expect(challengeProgress(c, week({ coreDays: 7 }))).toEqual({ progress: 5, target: 5, done: true });
    const w = { id: 'warmups' as const, title: '', target: 1 };
    expect(challengeProgress(w, week({ sessions: 0 }))).toEqual({ progress: 0, target: 1, done: false });
    expect(challengeProgress(w, week({ sessions: 3, sessionsWithWarmup: 3 }))).toEqual({ progress: 3, target: 3, done: true });
  });
});

describe('boss week (mesocycle week 4 of the coach PPL plan)', () => {
  it('appears only in loading week 4, with an original name per cycle', () => {
    expect(bossForWeek(null, '2026-11-30')).toBeNull();
    expect(bossForWeek('2026-11-09', '2026-11-23')).toBeNull();
    const b = bossForWeek('2026-11-09', '2026-11-30')!;
    expect(b).toMatchObject({ weekStart: '2026-11-30', cycle: 1 });
    expect(b.name.length).toBeGreaterThan(3);
    expect(bossForWeek('2026-11-09', '2027-01-04')!.cycle).toBe(2);
    expect(bossForWeek('2026-11-09', '2027-01-04')!.name).not.toBe(b.name);
  });
  it('victory = every planned day of the week has its daily core completed (recovery counts)', () => {
    const planned = ['2026-11-30', '2026-12-01', '2026-12-03'];
    expect(bossVictory(planned, new Set(['2026-11-30', '2026-12-01']))).toEqual({ done: 2, target: 3, won: false });
    expect(bossVictory(planned, new Set(planned))).toEqual({ done: 3, target: 3, won: true });
    expect(bossVictory([], new Set())).toEqual({ done: 0, target: 0, won: false });
  });
});

describe('achievements v2', () => {
  const base = { recordCount: 0, tierReached: 1, bestStreak: 0, recoveryDays: 0, weeklyReviews: 0, bossWins: 0 };
  it('streak, recovery, review and boss achievements unlock from their inputs', () => {
    const ids = (i: typeof base) => achievementsFor(i).filter((a) => a.unlocked).map((a) => a.id);
    expect(ids(base)).toEqual([]);
    expect(ids({ ...base, bestStreak: 7, recoveryDays: 1, weeklyReviews: 4, bossWins: 1 })).toEqual(
      expect.arrayContaining(['streak-3', 'streak-7', 'first-recovery', 'reviews-4', 'boss-1']),
    );
    expect(ids({ ...base, bestStreak: 7 })).not.toContain('streak-30');
  });
});
