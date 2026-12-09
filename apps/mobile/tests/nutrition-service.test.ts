/// <reference types="node" />
/**
 * Beslenme service on both real adapters: targets (estimate + manual), meal
 * log, repeat-a-meal, hard delete, the protein habit link (existing 15 XP
 * slot, granted once), backup v2 round-trip and the coach hook.
 * 2026-11-09 is a Monday. Synthetic values only.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { AvciRepository } from '@/data/types';
import { backupChecksum, parseBackupText } from '@/domain/backup/format';
import { AvciService } from '@/services/avci-service';
import { BackupService } from '@/services/backup-service';
import { CoachService } from '@/services/coach-service';
import { ProgressService } from '@/services/progress-service';
import { NutritionService } from '@/services/nutrition-service';

import { backends, FakeClock } from './helpers';

function ok<T>(r: { status: 'ok'; value: T } | { status: 'rejected'; reason: string }): T {
  if (r.status !== 'ok') throw new Error(`expected ok, got ${r.reason}`);
  return r.value;
}

const MEAL = { name: 'Tavuk pilav', kcal: 650, proteinG: 45, carbsG: 70, fatG: 15 };

describe.each(backends)('nutrition service ($name)', (backend) => {
  let repo: AvciRepository;
  let clock: FakeClock;
  let service: AvciService;
  let nutrition: NutritionService;

  beforeEach(async () => {
    backend.setup();
    clock = new FakeClock(new Date('2026-11-09T07:00:00Z'));
    repo = await backend.open();
    service = new AvciService(repo, clock);
    nutrition = new NutritionService(repo, clock);
    await service.createProfile({ habitKeys: ['protein', 'walk10'] });
  });
  afterEach(async () => {
    await repo.close();
    backend.teardown();
  });

  it('starts without targets; an estimate needs a weight; manual targets are validated', async () => {
    const s0 = ok(await nutrition.load());
    expect(s0.targets).toBeNull();
    expect(s0.estimate).toBeNull();
    expect(await nutrition.setTargets('cut', { kcal: 900, proteinG: 150, carbsG: 50, fatG: 30 })).toEqual({ status: 'rejected', reason: 'kcal-floor' });
    ok(await nutrition.setTargets('maintain', { kcal: 2500, proteinG: 160, carbsG: 300, fatG: 70 }));
    const s1 = ok(await nutrition.load());
    expect(s1.goal).toBe('maintain');
    expect(s1.targets).toEqual({ kcal: 2500, proteinG: 160, carbsG: 300, fatG: 70 });
    // A kg body weight enables the estimate (lb is never converted: no estimate).
    await new ProgressService(repo, clock).addMeasurement({ type: 'body-weight', unit: 'kg', valueText: '85', measuredOn: '2026-11-09' });
    expect(ok(await nutrition.load()).estimate).toEqual({ weightKg: 85, targets: { kcal: 2810, proteinG: 170, carbsG: 379, fatG: 68 } });
  });

  it('logs meals for today, totals them, repeats a meal, deletes for good', async () => {
    const r = ok(await nutrition.addMeal(MEAL));
    expect(r.meal.localDate).toBe('2026-11-09');
    expect(await nutrition.addMeal({ ...MEAL, name: ' ' })).toEqual({ status: 'rejected', reason: 'name' });
    clock.set('2026-11-10T07:00:00Z');
    let s = ok(await nutrition.load());
    expect(s.meals).toEqual([]);
    expect(s.recent.map((m) => m.name)).toEqual(['Tavuk pilav']);
    ok(await nutrition.repeatMeal(r.meal.id));
    s = ok(await nutrition.load());
    expect(s.totals).toEqual({ kcal: 650, proteinG: 45, carbsG: 70, fatG: 15, meals: 1 });
    ok(await nutrition.deleteMeal(s.meals[0].id));
    expect(ok(await nutrition.load()).meals).toEqual([]);
    const dump = await repo.transaction((tx) => tx.dumpAll());
    expect(dump.meals.map((m) => m.localDate)).toEqual(['2026-11-09']);
    expect(await nutrition.deleteMeal('missing')).toEqual({ status: 'rejected', reason: 'not-found' });
  });

  it('reaching the protein target completes the chosen protein habit once (15 XP), calories never give XP', async () => {
    ok(await nutrition.setTargets('maintain', { kcal: 2500, proteinG: 100, carbsG: 375, fatG: 70 }));
    const first = ok(await nutrition.addMeal({ ...MEAL, proteinG: 60 }));
    expect(first.habitCompleted).toBe(false);
    const second = ok(await nutrition.addMeal({ ...MEAL, proteinG: 40 }));
    expect(second.habitCompleted).toBe(true);
    const third = ok(await nutrition.addMeal({ ...MEAL, proteinG: 40 }));
    expect(third.habitCompleted).toBe(false);
    const ledger = await repo.transaction((tx) => tx.listLedger(50));
    expect(ledger.filter((e) => e.slotKey === 'habit-1')).toHaveLength(1);
    expect(ledger.filter((e) => e.slotKey === 'habit-1')[0].baseXp).toBe(15);
    expect(ledger.every((e) => ['habit-1'].includes(e.slotKey))).toBe(true);
    expect(ok(await nutrition.load()).proteinHabit).toEqual({ slotKey: 'habit-1', completed: true });
  });

  it('without the protein habit chosen, meals never touch XP', async () => {
    await service.updateSettings({ habitKeys: ['walk10', 'mobility'] });
    ok(await nutrition.setTargets('maintain', { kcal: 2500, proteinG: 100, carbsG: 375, fatG: 70 }));
    // Today's slots were created with the old habits; tomorrow uses the new ones.
    clock.set('2026-11-10T07:00:00Z');
    const r = ok(await nutrition.addMeal({ ...MEAL, proteinG: 150 }));
    expect(r.habitCompleted).toBe(false);
    expect(ok(await nutrition.load()).proteinHabit).toBeNull();
    const ledger = await repo.transaction((tx) => tx.listLedger(50));
    expect(ledger).toEqual([]);
  });

  it('feeds today targets + protein to the coach briefing', async () => {
    ok(await nutrition.setTargets('maintain', { kcal: 2500, proteinG: 160, carbsG: 300, fatG: 70 }));
    ok(await nutrition.addMeal({ ...MEAL, proteinG: 60 }));
    const snap = ok(await new CoachService(repo, clock).load());
    expect(snap.briefing.nutrition).toMatchObject({ kcal: 2500, proteinG: 160, proteinTodayG: 60, proteinRemainingG: 100 });
  });

  it('backup round-trips meals and nutrition settings', async () => {
    ok(await nutrition.setTargets('bulk', { kcal: 3000, proteinG: 170, carbsG: 420, fatG: 70 }));
    ok(await nutrition.addMeal(MEAL));
    const backup = new BackupService(repo, clock);
    const out = await backup.exportBackup();
    const env = JSON.parse(out.json);
    expect(env.data.meals).toHaveLength(1);
    expect(env.data.settings.nutrition.goal).toBe('bulk');
    expect((await backup.importBackup(out.json)).status).toBe('restored');
    expect(ok(await nutrition.load()).meals).toHaveLength(1);
    const bad = structuredClone(env.data);
    bad.meals[0].proteinG = -1;
    expect(parseBackupText(JSON.stringify({ ...env, checksum: backupChecksum(bad), data: bad })).ok).toBe(false);
    const precise = structuredClone(env.data);
    precise.meals[0].kcal = 650.123;
    expect(parseBackupText(JSON.stringify({ ...env, checksum: backupChecksum(precise), data: precise })).ok).toBe(false);
    // A v2 file must carry the meals table (no silent defaulting inside a version).
    const missing = structuredClone(env.data);
    delete missing.meals;
    expect(parseBackupText(JSON.stringify({ ...env, checksum: backupChecksum(missing), data: missing })).ok).toBe(false);
    expect(parseBackupText(JSON.stringify({ ...env, checksum: backupChecksum(env.data), data: env.data })).ok).toBe(true);
  });
});
