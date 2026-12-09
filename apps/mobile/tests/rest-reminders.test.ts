/// <reference types="node" />
/**
 * Dinlenme bildirimi + otomatik dinlenme + haftalık değerlendirme hatırlatması.
 * The scheduler is an in-memory double of ReminderScheduler (the real one is
 * expo-notifications on iOS and unsupported on web). Both adapters.
 * 2026-11-09 is a Monday. Synthetic values only.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { AvciRepository } from '@/data/types';
import { planReminders } from '@/domain/reminders/plan';
import { REST_ID_PREFIX, restNotification } from '@/domain/reminders/rest';
import { DRAFT_TRAINING_PROFILE } from '@/domain/training/profile';
import type { SetInput } from '@/domain/training/workout';
import type { ReminderPermission, ReminderScheduler, ScheduledReminder } from '@/platform/reminder-types';
import { AvciService } from '@/services/avci-service';
import { ReminderService } from '@/services/reminder-service';
import { RestService } from '@/services/rest-service';

import { backends, FakeClock, goodCheckin } from './helpers';

class FakeScheduler implements ReminderScheduler {
  supported = true;
  perm: ReminderPermission = 'undetermined';
  answer: ReminderPermission = 'granted';
  requests = 0;
  scheduled = new Map<string, ScheduledReminder>();
  async permission() {
    return this.perm;
  }
  async requestPermission() {
    this.requests++;
    this.perm = this.answer;
    return this.perm;
  }
  async listScheduledIds() {
    return [...this.scheduled.keys()].filter((id) => id.startsWith('avci-'));
  }
  async schedule(r: ScheduledReminder) {
    if (this.scheduled.has(r.id)) throw new Error(`duplicate ${r.id}`);
    this.scheduled.set(r.id, r);
  }
  async cancel(id: string) {
    this.scheduled.delete(id);
  }
  async cancelAll() {
    for (const id of [...this.scheduled.keys()]) if (id.startsWith('avci')) this.scheduled.delete(id);
  }
  async clearDelivered() {}
}

function ok<T>(r: { status: 'ok'; value: T } | { status: 'rejected'; reason: string }): T {
  if (r.status !== 'ok') throw new Error(`expected ok, got ${r.reason}`);
  return r.value;
}

describe('rest notification and weekly review reminder (pure)', () => {
  const session = { id: 's1', status: 'in-progress' as const, restStartedAt: '2026-11-09T07:00:00.000Z', restDurationS: 90, restUncertain: false };
  it('fires at start + duration with a generic body; nothing when uncertain, finished or already over', () => {
    const now = new Date('2026-11-09T07:00:10Z');
    expect(restNotification(session, now)).toMatchObject({ id: `${REST_ID_PREFIX}s1`, fireAt: '2026-11-09T07:01:30.000Z' });
    expect(restNotification(session, now)!.body).not.toMatch(/kg|set \d/);
    expect(restNotification({ ...session, restUncertain: true }, now)).toBeNull();
    expect(restNotification({ ...session, status: 'finished' }, now)).toBeNull();
    expect(restNotification(session, new Date('2026-11-09T07:02:00Z'))).toBeNull();
    expect(restNotification({ ...session, restStartedAt: null }, now)).toBeNull();
    expect(REST_ID_PREFIX.startsWith('avci-')).toBe(false);
  });
  it('weekly review reminder: Sundays only, at the first reminder time, own id', () => {
    const days = Array.from({ length: 7 }, (_, i) => ({ date: `2026-11-${String(9 + i).padStart(2, '0')}`, kind: 'open' as const }));
    const now = new Date('2026-11-09T05:00:00Z');
    const plain = planReminders({ now, timeZone: 'Europe/Istanbul', times: ['07:30', '19:00'], days });
    const withReview = planReminders({ now, timeZone: 'Europe/Istanbul', times: ['07:30', '19:00'], days, weeklyReview: true });
    const extra = withReview.filter((r) => !plain.some((p) => p.id === r.id));
    expect(extra).toHaveLength(1);
    expect(extra[0].fireAt).toBe('2026-11-15T04:30:00.000Z');
    expect(extra[0].body).toMatch(/Haftalık değerlendirme/);
  });
});

describe.each(backends)('rest service ($name)', (backend) => {
  let repo: AvciRepository;
  let clock: FakeClock;
  let service: AvciService;
  let sched: FakeScheduler;
  let rest: RestService;
  let sessionId: string;
  const work: SetInput = { exerciseId: 'bb-bench-press', kind: 'work', reps: 8, load: 60, unit: 'kg', rir: 2 };

  beforeEach(async () => {
    backend.setup();
    clock = new FakeClock(new Date('2026-11-09T07:00:00Z'));
    repo = await backend.open();
    service = new AvciService(repo, clock);
    sched = new FakeScheduler();
    rest = new RestService(repo, sched, clock);
    await service.createProfile({});
    ok(await service.confirmTrainingProfile(DRAFT_TRAINING_PROFILE));
    const prop = ok(await service.proposeGeneratedProgram());
    ok(await service.acceptProgram({ baseVersionId: null, program: prop.program, source: 'generated' }));
    const t0 = await service.loadToday();
    await service.recordCheckin(t0.today!.id, goodCheckin);
    const slot = (await service.loadTraining()).week.find((w) => w.date === '2026-11-09')!;
    sessionId = ok(await service.startWorkout(slot.slotId)).id;
  });
  afterEach(async () => {
    await repo.close();
    backend.teardown();
  });

  it('defaults: no notification, no auto-start, 90 s; preferences are validated', async () => {
    expect(await rest.prefs()).toEqual({ notify: false, autoStart: false, seconds: 90 });
    expect(await rest.setPrefs({ notify: false, autoStart: true, seconds: 7 })).toEqual({ status: 'rejected', reason: 'invalid' });
    ok(await rest.setPrefs({ notify: false, autoStart: true, seconds: 120 }));
    expect(sched.requests).toBe(0);
    expect(ok(await rest.startRest(sessionId, 90)).notification).toBe('off');
    expect(sched.scheduled.size).toBe(0);
  });

  it('notify on: asks permission once, schedules the end, restart replaces it, clear cancels it', async () => {
    const r = ok(await rest.setPrefs({ notify: true, autoStart: false, seconds: 90 }));
    expect(r.permission).toBe('granted');
    expect(sched.requests).toBe(1);
    expect(ok(await rest.startRest(sessionId, 90)).notification).toBe('scheduled');
    expect(sched.scheduled.get(`${REST_ID_PREFIX}${sessionId}`)?.fireAt).toBe('2026-11-09T07:01:30.000Z');
    clock.set('2026-11-09T07:00:30Z');
    ok(await rest.startRest(sessionId, 60));
    expect([...sched.scheduled.values()].map((x) => x.fireAt)).toEqual(['2026-11-09T07:01:30.000Z']);
    ok(await rest.clearRest(sessionId));
    expect(sched.scheduled.size).toBe(0);
  });

  it('permission denied: the rest timer still runs, nothing is scheduled, the result says so', async () => {
    sched.answer = 'denied';
    ok(await rest.setPrefs({ notify: true, autoStart: false, seconds: 90 }));
    const r = ok(await rest.startRest(sessionId, 90));
    expect(r.notification).toBe('denied');
    expect(r.session.restDurationS).toBe(90);
    expect(sched.scheduled.size).toBe(0);
  });

  it('auto-start after a logged work set (not after a warm-up); finishing cancels the notification', async () => {
    ok(await rest.setPrefs({ notify: true, autoStart: true, seconds: 120 }));
    const warm = ok(await rest.logSet(sessionId, { ...work, kind: 'warmup', rir: null }));
    expect(warm.rest).toBeNull();
    const w = ok(await rest.logSet(sessionId, work));
    expect(w.rest?.session.restDurationS).toBe(120);
    expect(sched.scheduled.has(`${REST_ID_PREFIX}${sessionId}`)).toBe(true);
    ok(await rest.finishWorkout(sessionId));
    expect(sched.scheduled.size).toBe(0);
  });

  it('reminder reconciliation never cancels a running rest notification; weekly review reminder is scheduled on Sunday', async () => {
    ok(await rest.setPrefs({ notify: true, autoStart: false, seconds: 90 }));
    ok(await rest.startRest(sessionId, 90));
    const reminders = new ReminderService(repo, sched, clock);
    const res = await reminders.save({ enabled: true, times: ['19:00'], weeklyReview: true });
    expect(res.state).toBe('scheduled');
    expect(sched.scheduled.has(`${REST_ID_PREFIX}${sessionId}`)).toBe(true);
    expect([...sched.scheduled.values()].some((x) => /Haftalık değerlendirme/.test(x.body) && x.fireAt === '2026-11-15T16:00:00.000Z')).toBe(true);
    await reminders.wipe();
    expect(sched.scheduled.size).toBe(0);
  });

  it('with daily reminders off (or permission missing) reconciliation still leaves the rest notification alone', async () => {
    ok(await rest.setPrefs({ notify: true, autoStart: false, seconds: 90 }));
    ok(await rest.startRest(sessionId, 90));
    const reminders = new ReminderService(repo, sched, clock);
    expect((await reminders.reconcile()).state).toBe('off');
    expect(sched.scheduled.has(`${REST_ID_PREFIX}${sessionId}`)).toBe(true);
    await reminders.save({ enabled: true, times: ['19:00'], weeklyReview: false });
    sched.perm = 'denied';
    expect((await reminders.reconcile()).state).toBe('permission-denied');
    expect(sched.scheduled.has(`${REST_ID_PREFIX}${sessionId}`)).toBe(true);
    expect([...sched.scheduled.keys()].filter((id) => id.startsWith('avci-'))).toEqual([]);
  });
});
