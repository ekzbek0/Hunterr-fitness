/**
 * Warm-up ramp suggestion (information only, never logged automatically and
 * never XP): empty bar × 10 for barbell lifts, then 40 % × 5, 60 % × 3 and
 * 80 % × 2 of the working load, rounded DOWN to the smallest common step.
 * Steps that are not lighter than the working load, not heavier than the
 * previous step, or zero are dropped.
 */
import { BAR_WEIGHT } from './plates';
import type { LoadUnit } from './workout';

export interface WarmupStep {
  load: number;
  reps: number;
}

const STEP: Record<LoadUnit, number> = { kg: 2.5, lb: 5 };
const RAMP = [
  { pct: 0.4, reps: 5 },
  { pct: 0.6, reps: 3 },
  { pct: 0.8, reps: 2 },
] as const;

export function warmupRamp(workLoad: number, unit: LoadUnit, opts: { barbell: boolean }): WarmupStep[] {
  if (!Number.isFinite(workLoad) || workLoad <= 0) return [];
  const bar = opts.barbell ? BAR_WEIGHT[unit] : 0;
  if (opts.barbell && workLoad <= bar) return [];
  const steps: WarmupStep[] = opts.barbell ? [{ load: bar, reps: 10 }] : [];
  const step = STEP[unit];
  for (const r of RAMP) {
    const load = Math.floor((workLoad * r.pct) / step + 1e-9) * step;
    const prev = steps.length ? steps[steps.length - 1].load : 0;
    if (load > prev && load < workLoad) steps.push({ load, reps: r.reps });
  }
  return steps;
}
