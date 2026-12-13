/// <reference types="node" />
/**
 * Koç service on both real adapters: PPL plan acceptance (preview + accept,
 * mesocycle start stored atomically), health markers, the health gate on load
 * increases, the monotonic tier, and backup format v2 (v1 files still import).
 * 2026-11-09 is a Monday. Synthetic values only.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MIGRATIONS } from '@/data/sqlite/migrations';
import { createSqliteRepository } from '@/data/sqlite/sqlite-repository';
import { DEFAULT_COACH, DEFAULT_GAME, DEFAULT_NUTRITION, DEFAULT_REST } from '@/data/types';

import type { AvciRepository, BackupData } from '@/data/types';
import { backupChecksum, BACKUP_VERSION, parseBackupText } from '@/domain/backup/format';
import { DRAFT_TRAINING_PROFILE } from '@/domain/training/profile';
import { AvciService } from '@/services/avci-service';
import { BackupService, emptyBackupData } from '@/services/backup-service';
import { CoachService } from '@/services/coach-service';

import { backends, FakeClock, goodCheckin } from './helpers';
import { nodeSqliteDriver } from './node-sqlite-driver';

function ok<T>(r: { status: 'ok'; value: T } | { status: 'rejected'; reason: string }): T {
  if (r.status !== 'ok') throw new Error(`expected ok, got ${r.reason}`);
  return r.value;
}

const SIX_DAYS = { ...DRAFT_TRAINING_PROFILE, trainingDays: [0, 1, 2, 3, 4, 5] };

describe.each(backends)('coach service ($name)', (backend) => {
  let repo: AvciRepository;
  let clock: FakeClock;
  let service: AvciService;
  let coach: CoachService;

  beforeEach(async () => {
    backend.setup();
    clock = new FakeClock(new Date('2026-11-09T07:00:00Z'));
    repo = await backend.open();
    service = new AvciService(repo, clock);
    coach = new CoachService(repo, clock);
    await service.createProfile({});
  });
  afterEach(async () => {
    await repo.close();
    backend.teardown();
  });

  it('PPL plan: preview, accept as a normal plan version, mesocycle starts on the accept date', async () => {
    ok(await service.confirmTrainingProfile(SIX_DAYS));
    const p = ok(await coach.proposePpl());
    expect(p.program.days.map((d) => d.id)).toEqual(['ppl-push-a', 'ppl-pull-a', 'ppl-legs-a', 'ppl-push-b', 'ppl-pull-b', 'ppl-legs-b']);
    expect(p.baseVersionId).toBeNull();
    const accepted = ok(await coach.acceptPpl({ baseVersionId: p.baseVersionId, program: p.program }));
    expect(accepted.plan.source).toBe('generated');
    const snap = ok(await coach.load());
    expect(snap.settings.pplStartedOn).toBe('2026-11-09');
    expect(snap.briefing.training.mesocycle).toMatchObject({ week: 1 });
    const t = await service.loadTraining();
    expect(t.plan?.id).toBe(accepted.plan.id);
    expect(t.week.find((w) => w.date === '2026-11-09')?.title).toBe('İtiş A');
  });

  it('refuses an edited program under the coach label and a stale base version', async () => {
    ok(await service.confirmTrainingProfile(SIX_DAYS));
    const p = ok(await coach.proposePpl());
    const edited = structuredClone(p.program);
    edited.days[0].exercises[0].sets = 5;
    expect(await coach.acceptPpl({ baseVersionId: null, program: edited })).toMatchObject({ status: 'rejected', reason: 'invalid' });
    ok(await coach.acceptPpl({ baseVersionId: null, program: p.program }));
    expect(await coach.acceptPpl({ baseVersionId: null, program: p.program })).toMatchObject({ status: 'rejected', reason: 'plan-changed' });
    expect((await repo.transaction((tx) => tx.listPlans(10))).length).toBe(1);
  });

  it('PPL needs 3, 5 or 6 training days', async () => {
    ok(await service.confirmTrainingProfile({ ...DRAFT_TRAINING_PROFILE, trainingDays: [0, 2, 4, 6] }));
    expect(await coach.proposePpl()).toMatchObject({ status: 'rejected', reason: 'invalid' });
    // Three days: the A rotation only, accepted like the six-day plan.
    ok(await service.confirmTrainingProfile({ ...DRAFT_TRAINING_PROFILE, trainingDays: [0, 2, 4] }));
    const p = ok(await coach.proposePpl());
    expect(p.program.days.map((d) => d.id)).toEqual(['ppl-push-a', 'ppl-pull-a', 'ppl-legs-a']);
    ok(await coach.acceptPpl({ baseVersionId: p.baseVersionId, program: p.program }));
  });

  it('health markers: add, validate, hard delete; red level pauses training in the briefing', async () => {
    expect(await coach.addHealthMarker({ type: 'hematocrit', value: 0, secondary: null, refLow: null, refHigh: null, measuredOn: '2026-11-09' }))
      .toMatchObject({ status: 'rejected', reason: 'invalid' });
    const m = ok(await coach.addHealthMarker({ type: 'hematocrit', value: 56, secondary: null, refLow: null, refHigh: null, measuredOn: '2026-11-08' }));
    let snap = ok(await coach.load());
    expect(snap.markers).toHaveLength(1);
    expect(snap.briefing.safety.level).toBe('red');
    expect(snap.briefing.training.recommendation).toBe('recovery');
    ok(await coach.deleteHealthMarker(m.id));
    snap = ok(await coach.load());
    expect(snap.markers).toHaveLength(0);
    expect(snap.briefing.safety.level).toBe('green');
    expect((await repo.transaction((tx) => tx.dumpAll())).healthMarkers).toEqual([]);
  });

  it('declared use without a baseline is yellow and enables risk cards', async () => {
    ok(await coach.setHealthProfile({ declaredUse: 'declared', nextLabDue: null }));
    const snap = ok(await coach.load());
    expect(snap.briefing.safety.level).toBe('yellow');
    expect(snap.briefing.medical.showRiskCards).toBe(true);
    expect(await coach.setHealthProfile({ declaredUse: 'declared', nextLabDue: '2026-13-01' })).toMatchObject({ status: 'rejected' });
  });

  it('supplements: only known legal ids, deduplicated', async () => {
    expect(await coach.setSupplements(['creatine', 'trenbolone'])).toMatchObject({ status: 'rejected', reason: 'invalid' });
    ok(await coach.setSupplements(['creatine', 'creatine', 'omega-3']));
    const snap = ok(await coach.load());
    expect(snap.settings.supplements).toEqual(['creatine', 'omega-3']);
    expect(snap.briefing.quests.suggestedHabits).toContain('creatine');
  });

  it('a yellow/red health flag blocks accepting a load increase (readiness-style hold, not stale)', async () => {
    // Two qualifying bench sessions -> one pending proposal (same setup as the M2 tests).
    ok(await service.confirmTrainingProfile(DRAFT_TRAINING_PROFILE));
    const gen = ok(await service.proposeGeneratedProgram());
    ok(await service.acceptProgram({ baseVersionId: null, program: gen.program, source: 'generated' }));
    ok(await service.confirmIncrement('barbell', 'kg', 2.5));
    for (const date of ['2026-11-09', '2026-11-13']) {
      clock.set(`${date}T07:00:00Z`);
      const today = await service.loadToday();
      await service.recordCheckin(today.today!.id, goodCheckin);
      const t = await service.loadTraining();
      const s = ok(await service.startWorkout(t.week.find((w) => w.date === date)!.slotId));
      for (const ex of s.exercises) {
        for (let i = 0; i < ex.sets; i++) {
          ok(await service.logSet(s.id, { exerciseId: ex.exerciseId, kind: 'work', reps: ex.repMax, load: 60, unit: 'kg', rir: 2 }));
        }
      }
      ok(await service.finishWorkout(s.id));
    }
    const review = ok(await service.loadWeeklyReview());
    const pending = review.proposals.find((p) => p.status === 'pending' && p.exerciseId === 'bb-bench-press');
    expect(pending).toBeDefined();
    ok(await coach.addHealthMarker({ type: 'blood-pressure', value: 150, secondary: 95, refLow: null, refHigh: null, measuredOn: '2026-11-13' }));
    expect((await service.loadWeeklyReview()).status === 'ok' && ok(await service.loadWeeklyReview()).healthBlocked).toBe(true);
    expect(await service.acceptProposal(pending!.id, { techniqueConfirmed: true })).toMatchObject({ status: 'rejected', reason: 'health-blocked' });
    expect((await repo.transaction((tx) => tx.getProposal(pending!.id)))?.status).toBe('pending');
  });

  it('tier is stored when reached and never goes down', async () => {
    await repo.transaction(async (tx) => {
      const s = await tx.getSettings();
      await tx.putSettings({ ...s, coach: { ...s.coach, tierReached: 3, tierReachedOn: '2026-11-01' } });
    });
    const snap = ok(await coach.load());
    expect(snap.tier.current).toBe(1);
    expect(snap.settings.tierReached).toBe(3);
    expect(snap.briefing.body.tier).toBe(3);
  });

  it('backup v2 round-trips health markers and coach settings; v1 files still import with defaults', async () => {
    ok(await coach.addHealthMarker({ type: 'blood-pressure', value: 128, secondary: 82, refLow: null, refHigh: null, measuredOn: '2026-11-09' }));
    ok(await coach.setSupplements(['creatine']));
    const backup = new BackupService(repo, clock);
    const out = await backup.exportBackup();
    expect(BACKUP_VERSION).toBe(3);
    const env = JSON.parse(out.json);
    expect(env.version).toBe(3);
    expect(env.data.healthMarkers).toHaveLength(1);
    expect(env.data.settings.coach.supplements).toEqual(['creatine']);
    expect((await backup.importBackup(out.json)).status).toBe('restored');

    // A v1 file (written before Koç): no healthMarkers table, no coach settings.
    const v1data = structuredClone(env.data) as Record<string, unknown>;
    delete v1data.healthMarkers;
    delete v1data.meals;
    delete (v1data.settings as Record<string, unknown>).coach;
    delete (v1data.settings as Record<string, unknown>).nutrition;
    delete (v1data.settings as Record<string, unknown>).game;
    delete (v1data.settings as Record<string, unknown>).rest;
    delete ((v1data.settings as Record<string, unknown>).reminders as Record<string, unknown>).weeklyReview;
    const v1 = JSON.stringify({ ...env, version: 1, checksum: backupChecksum(v1data as unknown as BackupData), data: v1data });
    const parsed = parseBackupText(v1);
    expect(parsed.ok).toBe(true);
    expect((await backup.importBackup(v1)).status).toBe('restored');
    const after = await repo.transaction((tx) => tx.dumpAll());
    expect(after.healthMarkers).toEqual([]);
    expect(after.settings.coach.supplements).toEqual([]);
    expect(after.meals).toEqual([]);
    expect(after.settings.nutrition).toEqual(DEFAULT_NUTRITION);
    // A v1 file that already carries a later table is refused, not merged.
    const mixed = { ...v1data, meals: [] };
    expect(parseBackupText(JSON.stringify({ ...env, version: 1, checksum: backupChecksum(mixed as unknown as BackupData), data: mixed })).ok).toBe(false);

    // Early v2 files (Koç only, before meals/game/rest/weekly review) still restore with defaults.
    const early = structuredClone(env.data) as Record<string, unknown>;
    delete early.meals;
    delete (early.settings as Record<string, unknown>).nutrition;
    delete (early.settings as Record<string, unknown>).game;
    delete (early.settings as Record<string, unknown>).rest;
    delete ((early.settings as Record<string, unknown>).reminders as Record<string, unknown>).weeklyReview;
    const v2 = JSON.stringify({ ...env, version: 2, checksum: backupChecksum(early as unknown as BackupData), data: early });
    expect(parseBackupText(v2).ok).toBe(true);
    expect((await backup.importBackup(v2)).status).toBe('restored');
    const afterV2 = await repo.transaction((tx) => tx.dumpAll());
    expect(afterV2.healthMarkers).toHaveLength(1);
    expect(afterV2.settings.coach.supplements).toEqual(['creatine']);
    expect(afterV2.settings.game).toEqual(DEFAULT_GAME);
    expect(afterV2.settings.rest).toEqual(DEFAULT_REST);
    expect(afterV2.settings.reminders.weeklyReview).toBe(false);
    expect(afterV2.meals).toEqual([]);

    // v2 shape rules: a v1 file must not carry v2 tables; unknown marker types are refused.
    const bad = structuredClone(env.data);
    bad.healthMarkers[0].type = 'testosterone';
    expect(parseBackupText(JSON.stringify({ ...env, checksum: backupChecksum(bad), data: bad })).ok).toBe(false);
    const empty = { ...emptyBackupData() };
    expect(parseBackupText(JSON.stringify({ ...env, version: 4, checksum: backupChecksum(empty), data: empty })).ok).toBe(false);
  });
});

describe('SQLite v4 (M3) -> latest (Koç + Beslenme)', () => {
  let dir = '';
  beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'avci-mig5-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('keeps M3 measurements and settings, adds an empty health table and coach defaults', async () => {
    const d = nodeSqliteDriver(join(dir, 'avci.db'));
    await d.exec('CREATE TABLE app_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);');
    for (const mig of MIGRATIONS.slice(0, 4)) await d.exec(mig.sql);
    await d.run("INSERT INTO app_meta VALUES ('schema_version', '4')");
    await d.run("INSERT INTO measurement VALUES ('m1', 'waist', 80, 'cm', '2026-11-09', '2026-11-09T06:00:00.000Z', NULL)");
    await d.run("INSERT INTO app_setting VALUES ('settings', ?)", [JSON.stringify({ speechEnabled: false, reminders: { enabled: true, times: ['07:30'] } })]);
    const repo = await createSqliteRepository(d, 'test');
    expect(await repo.transaction((tx) => tx.listMeasurements())).toHaveLength(1);
    expect(await repo.transaction((tx) => tx.listHealthMarkers())).toEqual([]);
    expect(await repo.transaction((tx) => tx.getSettings())).toEqual({
      speechEnabled: false,
      reminders: { enabled: true, times: ['07:30'], weeklyReview: false },
      coach: DEFAULT_COACH,
      nutrition: DEFAULT_NUTRITION,
      game: DEFAULT_GAME,
      rest: DEFAULT_REST,
    });
    expect(await repo.transaction((tx) => tx.listMeals('2000-01-01', '2100-01-01'))).toEqual([]);
    await repo.close();
  });
});
