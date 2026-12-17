/**
 * Versioned backup file: `{ format, version, exportedAt, appSchema, checksum, data }`.
 * The checksum is SHA-256 (hex) of the canonical JSON of `data`. Parsing runs
 * every check (size, JSON, format, version, checksum, full data validation)
 * before the caller may write anything. Pure: the time is passed in.
 */
import { DEFAULT_COACH, DEFAULT_GAME, DEFAULT_NUTRITION, DEFAULT_REST, type BackupData } from '@/data/types';

import { canonicalJson } from './canonical-json';
import { sha256Hex } from './sha256';
import { IssueList, isIsoTimestamp, validateBackupData, type BackupIssue } from './validate';

export const BACKUP_FORMAT = 'avci-backup';
/**
 * v2 (Koç): adds `healthMarkers` and `settings.coach`. v1 files are still
 * accepted: after their checksum is verified they are upgraded in memory with
 * the v2 defaults (no markers, default coach settings) and fully validated.
 */
export const BACKUP_VERSION = 3;
/** Largest accepted backup text, in UTF-16 characters (about 20 MB of JSON). */
export const MAX_BACKUP_CHARS = 20 * 1024 * 1024;
/** Same limit for a picked file's byte size, checked before reading it. */
export const MAX_BACKUP_BYTES = MAX_BACKUP_CHARS;

export interface BackupEnvelope {
  format: typeof BACKUP_FORMAT;
  /** The file's own version (an upgraded v1 file reports 1). */
  version: number;
  exportedAt: string;
  /** Informational: the app data schema the file was written from. */
  appSchema: string;
  checksum: string;
  data: BackupData;
}

export type ParsedBackup =
  | { ok: true; envelope: BackupEnvelope }
  | { ok: false; errors: BackupIssue[]; totalErrors: number };

export function backupChecksum(data: BackupData): string {
  return sha256Hex(canonicalJson(data));
}

export function buildBackupEnvelope(data: BackupData, exportedAt: string, appSchema: string): BackupEnvelope {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt, appSchema, checksum: backupChecksum(data), data };
}

/** Human-readable JSON (2-space indentation); key order of the envelope is fixed. */
export function serializeBackup(envelope: BackupEnvelope): string {
  return `${JSON.stringify(envelope, null, 2)}\n`;
}

/** `avci-yedek-YYYY-MM-DD.json` for the given local date. */
export function backupFileName(localDate: string): string {
  return `avci-yedek-${localDate}.json`;
}

const isRec = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function fail(list: IssueList): ParsedBackup {
  return { ok: false, errors: list.issues, totalErrors: list.total };
}

/** Parses and fully validates backup text. Nothing here has side effects. */
export function parseBackupText(text: unknown): ParsedBackup {
  const list = new IssueList();
  if (typeof text !== 'string') {
    list.add('not-json', '', 'Dosya okunamadı (metin değil).');
    return fail(list);
  }
  if (text.length > MAX_BACKUP_CHARS) {
    list.add('too-large', '', `Dosya çok büyük (en fazla ${MAX_BACKUP_CHARS / (1024 * 1024)} MB). Bu bir AVCI yedeği değil gibi görünüyor.`);
    return fail(list);
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch {
    list.add('not-json', '', 'Dosya geçerli bir JSON değil; bozulmuş ya da yarım kalmış olabilir.');
    return fail(list);
  }
  if (!isRec(raw) || raw.format !== BACKUP_FORMAT) {
    list.add('unknown-format', 'format', 'Bu dosya bir AVCI yedeği değil (biçim tanınmıyor).');
    return fail(list);
  }
  const version = raw.version;
  if (!Number.isInteger(version) || (version as number) < 1) {
    list.add('bad-version', 'version', 'Yedeğin sürüm bilgisi geçersiz.');
    return fail(list);
  }
  if ((version as number) > BACKUP_VERSION) {
    list.add(
      'future-version',
      'version',
      `Bu yedek uygulamanın daha yeni bir sürümüyle oluşturulmuş (yedek sürümü ${String(version)}, desteklenen ${BACKUP_VERSION}). Önce uygulamayı güncelle.`,
    );
    return fail(list);
  }
  for (const k of Object.keys(raw)) {
    if (!['format', 'version', 'exportedAt', 'appSchema', 'checksum', 'data'].includes(k)) {
      list.add('envelope', k, `Yedek dosyasında bilinmeyen alan: "${k}".`);
    }
  }
  if (!isIsoTimestamp(raw.exportedAt)) list.add('envelope', 'exportedAt', 'Yedeğin oluşturulma zamanı geçersiz.');
  if (typeof raw.appSchema !== 'string' || raw.appSchema.length > 200) list.add('envelope', 'appSchema', 'Yedeğin şema bilgisi geçersiz.');
  if (typeof raw.checksum !== 'string' || !/^[0-9a-f]{64}$/.test(raw.checksum)) {
    list.add('checksum', 'checksum', 'Yedeğin sağlama toplamı eksik veya geçersiz.');
  }
  if (!isRec(raw.data)) list.add('structure', 'data', 'Yedekte veri bölümü yok.');
  if (list.total > 0) return fail(list);

  let actual: string;
  try {
    actual = sha256Hex(canonicalJson(raw.data));
  } catch {
    list.add('structure', 'data', 'Yedekteki veri okunamadı.');
    return fail(list);
  }
  if (actual !== raw.checksum) {
    list.add('checksum', 'checksum', 'Sağlama toplamı tutmuyor: dosya bozulmuş veya sonradan değiştirilmiş.');
    return fail(list);
  }
  const upgraded = upgradeBackupData(raw.data as Record<string, unknown>, version as number, list);
  if (!upgraded) return fail(list);
  const v = validateBackupData(upgraded);
  if (!v.ok) return { ok: false, errors: v.errors, totalErrors: v.totalErrors };
  return {
    ok: true,
    envelope: {
      format: BACKUP_FORMAT,
      version: version as number,
      exportedAt: raw.exportedAt as string,
      appSchema: raw.appSchema as string,
      checksum: actual,
      data: v.data,
    },
  };
}

/**
 * Brings older backup data to the current shape. Pure; never mutates `data`.
 * v1: written before Koç; must not carry any later table or setting.
 * v2: grew during development (Koç, then meals/nutrition, game, rest and the
 * weekly-review switch); every later part that is missing gets its default.
 * v3: current; nothing to fill.
 */
function upgradeBackupData(data: Record<string, unknown>, version: number, list: IssueList): Record<string, unknown> | null {
  if (version >= BACKUP_VERSION) return data;
  const settings = data.settings;
  if (version === 1) {
    for (const t of ['healthMarkers', 'meals']) {
      if (t in data) {
        list.add('structure', t, `Sürüm 1 yedekte bu tablo olamaz: "${t}".`);
        return null;
      }
    }
    for (const k of ['coach', 'nutrition', 'game', 'rest']) {
      if (isRec(settings) && k in settings) {
        list.add('structure', `settings.${k}`, `Sürüm 1 yedekte bu alan olamaz: "settings.${k}".`);
        return null;
      }
    }
  }
  const keep = <T>(obj: Record<string, unknown>, key: string, fallback: T): unknown => (key in obj ? obj[key] : structuredClone(fallback));
  return {
    ...data,
    healthMarkers: keep(data, 'healthMarkers', []),
    meals: keep(data, 'meals', []),
    settings: isRec(settings)
      ? {
          ...settings,
          coach: keep(settings, 'coach', DEFAULT_COACH),
          nutrition: keep(settings, 'nutrition', DEFAULT_NUTRITION),
          game: keep(settings, 'game', DEFAULT_GAME),
          rest: keep(settings, 'rest', DEFAULT_REST),
          // Older reminders had no weekly-review switch: off, as before.
          reminders: isRec(settings.reminders) && !('weeklyReview' in settings.reminders) ? { ...settings.reminders, weeklyReview: false } : settings.reminders,
        }
      : settings,
  };
}
