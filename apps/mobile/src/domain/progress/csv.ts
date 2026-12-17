/**
 * Workout history as CSV (data ownership: the user's own records, opened in
 * any spreadsheet). UTF-8 with BOM so Turkish letters survive Excel, CRLF
 * rows, RFC 4180 quoting, decimal point. Cells that a spreadsheet would run
 * as a formula (=, +, -, @, tab, CR) get a leading apostrophe.
 */
export interface CsvSet {
  exerciseId: string;
  kind: 'work' | 'warmup';
  reps: number;
  load: number;
  unit: 'kg' | 'lb';
  rir: number | null;
}

export interface CsvHistoryEntry {
  date: string;
  title: string;
  exercises: { exerciseId: string; sets: CsvSet[] }[];
}

export const CSV_HEADER = ['tarih', 'antrenman', 'egzersiz', 'set_turu', 'tekrar', 'agirlik', 'birim', 'rir'] as const;

function cell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function historyCsv(entries: readonly CsvHistoryEntry[], nameOf: (exerciseId: string) => string): string {
  const rows: string[] = [CSV_HEADER.join(',')];
  const ordered = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  for (const e of ordered) {
    for (const ex of e.exercises) {
      for (const s of ex.sets) {
        rows.push(
          [
            cell(e.date),
            cell(e.title),
            cell(nameOf(s.exerciseId)),
            s.kind === 'warmup' ? 'ısınma' : 'çalışma',
            String(s.reps),
            String(s.load),
            s.unit,
            s.rir === null ? '' : String(s.rir),
          ].join(','),
        );
      }
    }
  }
  return `﻿${rows.join('\r\n')}\r\n`;
}
