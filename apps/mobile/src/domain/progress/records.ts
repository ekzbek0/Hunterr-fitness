/**
 * Kişisel rekorlar, derived from the per-exercise series (never stored, so a
 * corrected or deleted set corrects its records too). Pure and deterministic.
 *
 * A record is set when a dated point beats every earlier point of the same
 * series (exercise + unit + load convention; kg/lb and per-dumbbell/total are
 * never merged): a heavier top work-set load, or more reps at the same top
 * load. Bodyweight/band series compare reps. The first date is the baseline.
 * No 1RM estimate and no volume record: extra volume is never celebrated.
 */
import type { LoadConvention } from '@/domain/training/catalog';
import { addDays, weekStartOf } from '@/domain/training/schedule';
import type { LoadUnit } from '@/domain/training/workout';

import type { ChartMetric, ExerciseSeries } from './series';

export type RecordKind = 'top-load' | 'reps-at-load' | 'best-reps';

export interface RecordEvent {
  seriesKey: string;
  exerciseId: string;
  unit: LoadUnit;
  loadConvention: LoadConvention;
  kind: RecordKind;
  date: string;
  /** Load for top-load / reps-at-load, reps for best-reps. */
  value: number;
  /** Reps of the record set. */
  reps: number;
  /** The beaten value (load for top-load, reps otherwise). */
  previous: number;
}

export interface ExerciseRecord {
  seriesKey: string;
  exerciseId: string;
  unit: LoadUnit;
  loadConvention: LoadConvention;
  metric: ChartMetric;
  /** Heaviest load (metric load) or most reps (metric reps). */
  value: number;
  reps: number;
  /** First date the best was reached. */
  date: string;
  /** Dated points in the series. */
  sessions: number;
}

/** All record events, oldest first. */
export function recordEvents(series: readonly ExerciseSeries[]): RecordEvent[] {
  const out: RecordEvent[] = [];
  for (const s of series) {
    const base = { seriesKey: s.key, exerciseId: s.exerciseId, unit: s.unit, loadConvention: s.loadConvention };
    const [first, ...rest] = s.points;
    if (!first) continue;
    if (s.metric === 'reps') {
      let best = first.bestReps;
      for (const p of rest) {
        if (p.bestReps > best) out.push({ ...base, kind: 'best-reps', date: p.date, value: p.bestReps, reps: p.bestReps, previous: best });
        best = Math.max(best, p.bestReps);
      }
      continue;
    }
    let topLoad = first.topLoad;
    let repsAtTop = first.repsAtTop;
    for (const p of rest) {
      if (p.topLoad > topLoad) {
        out.push({ ...base, kind: 'top-load', date: p.date, value: p.topLoad, reps: p.repsAtTop, previous: topLoad });
        topLoad = p.topLoad;
        repsAtTop = p.repsAtTop;
      } else if (p.topLoad === topLoad && p.repsAtTop > repsAtTop) {
        out.push({ ...base, kind: 'reps-at-load', date: p.date, value: p.topLoad, reps: p.repsAtTop, previous: repsAtTop });
        repsAtTop = p.repsAtTop;
      }
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.seriesKey.localeCompare(b.seriesKey));
}

/** Current best per series (series with at least one work set). */
export function bestRecords(series: readonly ExerciseSeries[]): ExerciseRecord[] {
  const out: ExerciseRecord[] = [];
  for (const s of series) {
    if (s.points.length === 0) continue;
    let best = s.points[0];
    for (const p of s.points) {
      const better =
        s.metric === 'reps'
          ? p.bestReps > best.bestReps
          : p.topLoad > best.topLoad || (p.topLoad === best.topLoad && p.repsAtTop > best.repsAtTop);
      if (better) best = p;
    }
    out.push({
      seriesKey: s.key,
      exerciseId: s.exerciseId,
      unit: s.unit,
      loadConvention: s.loadConvention,
      metric: s.metric,
      value: s.metric === 'reps' ? best.bestReps : best.topLoad,
      reps: s.metric === 'reps' ? best.bestReps : best.repsAtTop,
      date: best.date,
      sessions: s.points.length,
    });
  }
  return out;
}

export interface WeekSets {
  weekStart: string;
  workSets: number;
}

/** Work sets per Monday-based week for the last `weeks` weeks ending with today's week. */
export function weeklyWorkSets(days: readonly { date: string; workSets: number }[], today: string, weeks: number): WeekSets[] {
  const current = weekStartOf(today);
  const out: WeekSets[] = [];
  for (let i = weeks - 1; i >= 0; i--) out.push({ weekStart: addDays(current, -7 * i), workSets: 0 });
  const index = new Map(out.map((w, i) => [w.weekStart, i]));
  for (const d of days) {
    const i = index.get(weekStartOf(d.date));
    if (i !== undefined) out[i].workSets += d.workSets;
  }
  return out;
}
