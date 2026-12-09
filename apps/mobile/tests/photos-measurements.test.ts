/// <reference types="node" />
/**
 * Vücut ölçüleri v2 (more circumference types) and the on-device photo journal:
 * photos never enter a backup, a restore leaves them alone, "delete all"
 * removes their records and files, no XP, no analysis. Both adapters.
 * Synthetic values only; the photo store is an in-memory test double of the
 * PhotoFiles interface (the real native/web stores are platform code).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { MIGRATIONS } from '@/data/sqlite/migrations';
import { createSqliteRepository } from '@/data/sqlite/sqlite-repository';
import type { AvciRepository } from '@/data/types';
import { comparePair, validatePhotoMeta } from '@/domain/progress/photos';
import { MEASUREMENT_TYPES, validateMeasurement } from '@/domain/progress/measurements';
import { AvciService } from '@/services/avci-service';
import { BackupService } from '@/services/backup-service';
import { PhotoService, type PhotoFiles } from '@/services/photo-service';
import { ProgressService } from '@/services/progress-service';

import { backends, FakeClock } from './helpers';
import { nodeSqliteDriver } from './node-sqlite-driver';

class MemoryPhotoFiles implements PhotoFiles {
  files = new Map<string, string>();
  failClear = false;
  async save(id: string, source: { uri: string }) {
    this.files.set(id, source.uri);
  }
  async uri(id: string) {
    return this.files.get(id) ?? null;
  }
  async remove(id: string) {
    this.files.delete(id);
  }
  async prune(keep: ReadonlySet<string>) {
    for (const id of [...this.files.keys()]) if (!keep.has(id)) this.files.delete(id);
  }
  async clear() {
    if (this.failClear) throw new Error('disk');
    this.files.clear();
  }
}

describe('measurement types v2 and photo metadata (pure)', () => {
  it('accepts the new circumference types in cm/in only', () => {
    for (const t of ['neck', 'shoulders', 'forearm', 'calf']) expect(MEASUREMENT_TYPES).toContain(t);
    expect(validateMeasurement({ type: 'calf', unit: 'cm', valueText: '38,5', measuredOn: '2026-11-09' }, '2026-11-09').ok).toBe(true);
    expect(validateMeasurement({ type: 'calf', unit: 'kg', valueText: '38', measuredOn: '2026-11-09' }, '2026-11-09').ok).toBe(false);
  });
  it('photo metadata: known pose, calendar date, not in the future', () => {
    expect(validatePhotoMeta({ takenOn: '2026-11-09', pose: 'front' }, '2026-11-09')).toEqual({ ok: true, value: { takenOn: '2026-11-09', pose: 'front' } });
    expect(validatePhotoMeta({ takenOn: '2026-11-10', pose: 'front' }, '2026-11-09')).toEqual({ ok: false, error: 'date' });
    expect(validatePhotoMeta({ takenOn: '2026-11-09', pose: 'selfie' }, '2026-11-09')).toEqual({ ok: false, error: 'pose' });
  });
  it('compare pair: earliest and latest photo of the same pose', () => {
    const p = (id: string, takenOn: string, pose: 'front' | 'side') => ({ id, takenOn, pose, recordedAt: `${takenOn}T08:00:00.000Z` });
    const list = [p('a', '2026-09-01', 'front'), p('b', '2026-10-01', 'side'), p('c', '2026-11-01', 'front'), p('d', '2026-10-15', 'front')];
    expect(comparePair(list, 'front')).toEqual({ before: list[0], after: list[2] });
    expect(comparePair(list, 'side')).toBeNull();
  });
});

describe.each(backends)('photo journal ($name)', (backend) => {
  let repo: AvciRepository;
  let clock: FakeClock;
  let files: MemoryPhotoFiles;
  let photos: PhotoService;

  beforeEach(async () => {
    backend.setup();
    clock = new FakeClock(new Date('2026-11-09T07:00:00Z'));
    repo = await backend.open();
    files = new MemoryPhotoFiles();
    photos = new PhotoService(repo, files, clock);
    await new AvciService(repo, clock).createProfile({});
  });
  afterEach(async () => {
    await repo.close();
    backend.teardown();
  });

  it('adds, lists with a display uri, deletes for good; no XP', async () => {
    const ledger = await repo.transaction((tx) => tx.listLedger(100));
    const r = await photos.add({ uri: 'file:///picked/1.jpg' }, { takenOn: '2026-11-09', pose: 'front' });
    expect(r.status).toBe('ok');
    let list = await photos.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ takenOn: '2026-11-09', pose: 'front', uri: 'file:///picked/1.jpg' });
    expect(await photos.add({ uri: 'x' }, { takenOn: '2026-11-10', pose: 'front' })).toEqual({ status: 'rejected', reason: 'date' });
    expect(files.files.size).toBe(1);
    expect((await photos.remove(list[0].id)).status).toBe('ok');
    list = await photos.list();
    expect(list).toEqual([]);
    expect(files.files.size).toBe(0);
    expect(await repo.transaction((tx) => tx.listLedger(100))).toEqual(ledger);
  });

  it('a list that read the records before an add never sweeps the new photo', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const realPrune = files.prune.bind(files);
    files.prune = async (keep) => {
      await gate;
      return realPrune(keep);
    };
    const other = new PhotoService(repo, files, clock); // e.g. a second screen render
    const listing = photos.list();
    await new Promise((r) => setTimeout(r, 10));
    const adding = other.add({ uri: 'file:///picked/new.jpg' }, { takenOn: '2026-11-09', pose: 'front' });
    await new Promise((r) => setTimeout(r, 10));
    release();
    await listing;
    const r = await adding;
    expect(r.status).toBe('ok');
    const list = await photos.list();
    expect(list).toHaveLength(1);
    expect(list[0].uri).toBe('file:///picked/new.jpg');
  });

  it('a file left without a record is swept on the next list', async () => {
    files.files.set('orphan', 'file:///orphan.jpg');
    await photos.list();
    expect(files.files.has('orphan')).toBe(false);
  });

  it('backups never contain photos; restore keeps them; delete all removes records and files', async () => {
    await photos.add({ uri: 'file:///picked/1.jpg' }, { takenOn: '2026-11-09', pose: 'side' });
    await new ProgressService(repo, clock).addMeasurement({ type: 'neck', unit: 'cm', valueText: '39', measuredOn: '2026-11-09' });
    const backup = new BackupService(repo, clock);
    const out = await backup.exportBackup();
    expect(out.json).not.toContain('picked');
    expect(JSON.parse(out.json).data).not.toHaveProperty('photos');
    expect(JSON.parse(out.json).data.measurements[0].type).toBe('neck');
    expect((await backup.importBackup(out.json)).status).toBe('restored');
    expect(await photos.list()).toHaveLength(1);

    files.failClear = true;
    const failed = await backup.deleteAllData(async () => undefined, () => files.clear());
    expect(failed).toMatchObject({ status: 'deleted', photoFilesCleared: false });
    expect(await repo.transaction((tx) => tx.listPhotos())).toEqual([]);
    files.failClear = false;
    await photos.list(); // sweep
    expect(files.files.size).toBe(0);
  });
});

describe('SQLite v6 -> v7', () => {
  let dir = '';
  beforeEach(() => void (dir = mkdtempSync(join(tmpdir(), 'avci-mig7-'))));
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('rebuilds the measurement table with the new types and keeps every row; adds the photo table', async () => {
    const d = nodeSqliteDriver(join(dir, 'avci.db'));
    await d.exec('CREATE TABLE app_meta (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);');
    for (const mig of MIGRATIONS.slice(0, 6)) await d.exec(mig.sql);
    await d.run("INSERT INTO app_meta VALUES ('schema_version', '6')");
    await d.run("INSERT INTO measurement VALUES ('m1', 'waist', 80, 'cm', '2026-11-09', '2026-11-09T06:00:00.000Z', NULL)");
    await d.run("INSERT INTO measurement VALUES ('m2', 'body-weight', 72.5, 'kg', '2026-11-08', '2026-11-08T06:00:00.000Z', NULL)");
    const repo = await createSqliteRepository(d, 'test');
    const ms = await repo.transaction((tx) => tx.listMeasurements());
    expect(ms.map((m) => m.id).sort()).toEqual(['m1', 'm2']);
    const clock = new FakeClock(new Date('2026-11-09T07:00:00Z'));
    const r = await new ProgressService(repo, clock).addMeasurement({ type: 'calf', unit: 'cm', valueText: '37', measuredOn: '2026-11-09' });
    expect(r.status).toBe('ok');
    expect(await repo.transaction((tx) => tx.listPhotos())).toEqual([]);
    await repo.close();
  });
});
