/// <reference types="node" />
/**
 * Records, weekly work sets and achievements from real logged workouts on both
 * adapters. Records are derived: correcting a set corrects the record.
 * 2026-11-09 is a Monday. Synthetic values only.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { AvciRepository } from '@/data/types';
import { DRAFT_TRAINING_PROFILE } from '@/domain/training/profile';
import type { SetInput } from '@/domain/training/workout';
import { AvciService } from '@/services/avci-service';
import { GameService } from '@/services/game-service';
import { ProgressService } from '@/services/progress-service';

import { backends, FakeClock, goodCheckin } from './helpers';

function ok<T>(r: { status: 'ok'; value: T } | { status: 'rejected'; reason: string }): T {
  if (r.status !== 'ok') throw new Error(`expected ok, got ${r.reason}`);
  return r.value;
}
const morning = (date: string) => `${date}T07:00:00Z`;
const bench = (load: number, reps: number): SetInput => ({ exerciseId: 'bb-bench-press', kind: 'work', reps, load, unit: 'kg', rir: 2 });

describe.each(backends)('records service ($name)', (backend) => {
  let repo: AvciRepository;
  let clock: FakeClock;
  let service: AvciService;
  let progress: ProgressService;

  const train = async (date: string, sets: SetInput[], end: 'finish' | 'abandon' = 'finish') => {
    clock.set(morning(date));
    const t0 = await service.loadToday();
    await service.recordCheckin(t0.today!.id, goodCheckin);
    const t = await service.loadTraining();
    const slot = t.week.find((w) => w.date === date)!;
    const s = ok(await service.startWorkout(slot.slotId));
    const ids: string[] = [];
    for (const x of sets) ids.push(ok(await service.logSet(s.id, x)).id);
    if (end === 'finish') ok(await service.finishWorkout(s.id));
    else ok(await service.abandonWorkout(s.id));
    return { sessionId: s.id, setIds: ids };
  };

  beforeEach(async () => {
    backend.setup();
    clock = new FakeClock(new Date(morning('2026-11-09')));
    repo = await backend.open();
    service = new AvciService(repo, clock);
    progress = new ProgressService(repo, clock);
    await service.createProfile({});
    ok(await service.confirmTrainingProfile(DRAFT_TRAINING_PROFILE));
    const prop = ok(await service.proposeGeneratedProgram());
    ok(await service.acceptProgram({ baseVersionId: null, program: prop.program, source: 'generated' }));
  });
  afterEach(async () => {
    await repo.close();
    backend.teardown();
  });

  it('a heavier work set on a later day is a record; the session reports it; abandoned workouts never make records', async () => {
    await train('2026-11-09', [bench(60, 10), bench(60, 9)]);
    const fri = await train('2026-11-13', [bench(62.5, 8)]);
    const p = await progress.loadProgress();
    expect(p.records.find((r) => r.exerciseId === 'bb-bench-press')).toMatchObject({ value: 62.5, reps: 8, date: '2026-11-13' });
    expect(p.recentRecords.map((e) => [e.kind, e.value])).toEqual([['top-load', 62.5]]);
    expect(p.weeklySets.at(-1)).toEqual({ weekStart: '2026-11-09', workSets: 3 });
    expect(ok(await new GameService(repo, clock).load()).achievements.find((a) => a.id === 'first-record')?.unlocked).toBe(true);
    expect((await progress.recordsForSession(fri.sessionId)).map((e) => e.value)).toEqual([62.5]);

    await train('2026-11-16', [bench(70, 8)], 'abandon');
    const after = await progress.loadProgress();
    expect(after.recentRecords.map((e) => e.value)).toEqual([62.5]);
    expect(after.records.find((r) => r.exerciseId === 'bb-bench-press')?.value).toBe(62.5);
  });

  it('tier achievements follow the stored training tier; achievements never touch the XP ledger', async () => {
    await repo.transaction(async (tx) => {
      const s = await tx.getSettings();
      await tx.putSettings({ ...s, coach: { ...s.coach, tierReached: 3, tierReachedOn: '2026-11-09' } });
    });
    const before = await repo.transaction((tx) => tx.listLedger(100));
    const p = ok(await new GameService(repo, clock).load());
    expect(p.achievements.filter((a) => a.category === 'tier' && a.unlocked).map((a) => a.id)).toEqual(['tier-2', 'tier-3']);
    expect(await repo.transaction((tx) => tx.listLedger(100))).toEqual(before);
  });
});
