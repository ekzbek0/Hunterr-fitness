/// <reference types="node" />
/**
 * Seri, haftalık meydan okuma, zirve haftası and achievements from real records
 * on both adapters. Nothing here writes XP. 2026-11-09 is a Monday.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { AvciRepository } from '@/data/types';
import { DRAFT_TRAINING_PROFILE } from '@/domain/training/profile';
import { AvciService } from '@/services/avci-service';
import { CoachService } from '@/services/coach-service';
import { GameService } from '@/services/game-service';

import { backends, FakeClock, goodCheckin } from './helpers';

function ok<T>(r: { status: 'ok'; value: T } | { status: 'rejected'; reason: string }): T {
  if (r.status !== 'ok') throw new Error(`expected ok, got ${r.reason}`);
  return r.value;
}
const morning = (date: string) => `${date}T07:00:00Z`;

describe.each(backends)('game service ($name)', (backend) => {
  let repo: AvciRepository;
  let clock: FakeClock;
  let service: AvciService;
  let game: GameService;

  const recoverOn = async (date: string, checkin = true) => {
    clock.set(morning(date));
    const t = await service.loadToday();
    if (checkin) await service.recordCheckin(t.today!.id, goodCheckin);
    expect((await service.completeCore(t.today!.id, 'recovery')).status).toBe('awarded');
  };

  beforeEach(async () => {
    backend.setup();
    clock = new FakeClock(new Date(morning('2026-11-09')));
    repo = await backend.open();
    service = new AvciService(repo, clock);
    game = new GameService(repo, clock);
    await service.createProfile({});
  });
  afterEach(async () => {
    await repo.close();
    backend.teardown();
  });

  it('streak counts recovery days, survives an open today, and restarts after a gap without debt', async () => {
    for (const d of ['2026-11-09', '2026-11-10', '2026-11-11']) await recoverOn(d);
    clock.set(morning('2026-11-12'));
    let g = ok(await game.load());
    expect(g.streak).toEqual({ current: 3, best: 3, visible: true });
    expect(g.achievements.find((a) => a.id === 'streak-3')?.unlocked).toBe(true);
    expect(g.achievements.find((a) => a.id === 'first-recovery')?.unlocked).toBe(true);
    clock.set(morning('2026-11-14'));
    g = ok(await game.load());
    expect(g.streak).toMatchObject({ current: 0, best: 3 });
    expect(g.achievements.find((a) => a.id === 'streak-3')?.unlocked).toBe(true);
  });

  it('streaks can be hidden (presentation off), and nothing here writes XP', async () => {
    await recoverOn('2026-11-09');
    const ledger = await repo.transaction((tx) => tx.listLedger(100));
    ok(await game.setShowStreaks(false));
    const g = ok(await game.load());
    expect(g.streak.visible).toBe(false);
    expect(g.achievements.some((a) => a.id.startsWith('streak-'))).toBe(false);
    expect(await repo.transaction((tx) => tx.listLedger(100))).toEqual(ledger);
    ok(await game.setShowStreaks(true));
    expect(ok(await game.load()).streak.visible).toBe(true);
  });

  it('weekly challenge progress comes from this week only', async () => {
    await recoverOn('2026-11-09');
    await recoverOn('2026-11-10');
    const g = ok(await game.load());
    expect(g.challenge.weekStart).toBe('2026-11-09');
    expect(g.challenge.progress).toBeLessThanOrEqual(g.challenge.target);
    const expectations: Record<string, number> = { 'core-days': 2, checkins: 2, sleep: 2, warmups: 0, 'weekly-review': 0 };
    expect(g.challenge.progress).toBe(expectations[g.challenge.id]);
  });

  it('boss week = mesocycle week 4 of the coach plan; recovery on planned days wins it', async () => {
    ok(await service.confirmTrainingProfile({ ...DRAFT_TRAINING_PROFILE, trainingDays: [0, 2, 4] }));
    const coach = new CoachService(repo, clock);
    const p = ok(await coach.proposePpl());
    ok(await coach.acceptPpl({ baseVersionId: p.baseVersionId, program: p.program }));
    clock.set(morning('2026-11-23'));
    expect(ok(await game.load()).boss).toBeNull();
    // Week 4 starts Monday 2026-11-30; planned Mon/Wed/Fri.
    await recoverOn('2026-11-30');
    let g = ok(await game.load());
    expect(g.boss).toMatchObject({ weekStart: '2026-11-30', done: 1, target: 3, won: false });
    await recoverOn('2026-12-02', false);
    await recoverOn('2026-12-04', false);
    g = ok(await game.load());
    expect(g.boss).toMatchObject({ done: 3, target: 3, won: true });
    clock.set(morning('2026-12-08'));
    g = ok(await game.load());
    expect(g.boss).toBeNull();
    expect(g.bossWins).toBe(1);
    expect(g.achievements.find((a) => a.id === 'boss-1')?.unlocked).toBe(true);
  });
});
