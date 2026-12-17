/**
 * Antrenman Kademesi K1-K6: the training track of the two-track level design.
 * Separate from game XP/rank (domain/game): XP never unlocks a tier and a tier
 * never changes a prescription by itself. A tier needs ALL of
 *  - adherence: the last 4 reviewed weeks, at least 75% of planned sessions done
 *  - safety: no pain/illness "yes" in the last 14 days and green health markers
 *  - performance (K3+): one logged work set meeting the tier's standard
 * Standards are product hypotheses (ratios of the user's own body weight) and
 * are compared only in the same unit: kg and lb are never converted.
 * Pure. The stored "highest reached" tier never goes down (no punishment).
 */
import type { LoadUnit } from '@/domain/training/workout';

import type { HealthLevel } from './health';

export interface TierSet {
  exerciseId: string;
  /** Total load (barbell) or added load (bodyweight exercises). */
  load: number;
  unit: LoadUnit;
  reps: number;
}

export interface TierInput {
  bodyWeight: { value: number; unit: LoadUnit } | null;
  /** Sums from the most recent completed weekly reviews (at most 4). */
  adherence: { planned: number; done: number; weeks: number };
  safetyFlagsLast14Days: number;
  healthLevel: HealthLevel;
  /** Logged work sets from finished sessions (recent window chosen by the caller). */
  bestSets: readonly TierSet[];
}

type Standard =
  | { kind: 'ratio'; exerciseId: string; ratio: number; reps: number; label: string }
  | { kind: 'reps'; exerciseId: string; reps: number; label: string };

export interface TierRule {
  tier: number;
  name: string;
  /** Any one standard is enough (sport-specific choice); empty = adherence + safety only. */
  standards: Standard[];
}

export const TIER_ADHERENCE = { weeks: 4, ratio: 0.75 } as const;

export const TIER_RULES: readonly TierRule[] = [
  { tier: 1, name: 'K1 Çırak', standards: [] },
  { tier: 2, name: 'K2 İzci', standards: [] },
  {
    tier: 3,
    name: 'K3 Avcı',
    standards: [
      { kind: 'ratio', exerciseId: 'bb-back-squat', ratio: 1, reps: 5, label: 'Halter squat: vücut ağırlığı x5' },
      { kind: 'ratio', exerciseId: 'bb-bench-press', ratio: 0.75, reps: 5, label: 'Bench press: vücut ağırlığının %75’i x5' },
      { kind: 'reps', exerciseId: 'pull-up', reps: 8, label: 'Barfiks: 8 tekrar' },
    ],
  },
  {
    tier: 4,
    name: 'K4 İz Sürücü',
    standards: [
      { kind: 'ratio', exerciseId: 'bb-back-squat', ratio: 1.25, reps: 5, label: 'Halter squat: vücut ağırlığının 1,25 katı x5' },
      { kind: 'ratio', exerciseId: 'bb-bench-press', ratio: 1, reps: 5, label: 'Bench press: vücut ağırlığı x5' },
      { kind: 'reps', exerciseId: 'pull-up', reps: 12, label: 'Barfiks: 12 tekrar' },
    ],
  },
  {
    tier: 5,
    name: 'K5 Usta Avcı',
    standards: [
      { kind: 'ratio', exerciseId: 'bb-back-squat', ratio: 1.5, reps: 5, label: 'Halter squat: vücut ağırlığının 1,5 katı x5' },
      { kind: 'ratio', exerciseId: 'bb-bench-press', ratio: 1.25, reps: 5, label: 'Bench press: vücut ağırlığının 1,25 katı x5' },
      { kind: 'ratio', exerciseId: 'pull-up', ratio: 0.25, reps: 5, label: 'Barfiks: vücut ağırlığının %25’i ek yükle x5' },
    ],
  },
  {
    tier: 6,
    name: 'K6 Efsane',
    standards: [
      { kind: 'ratio', exerciseId: 'bb-back-squat', ratio: 1.75, reps: 5, label: 'Halter squat: vücut ağırlığının 1,75 katı x5' },
      { kind: 'ratio', exerciseId: 'bb-bench-press', ratio: 1.5, reps: 5, label: 'Bench press: vücut ağırlığının 1,5 katı x5' },
      { kind: 'ratio', exerciseId: 'pull-up', ratio: 0.4, reps: 5, label: 'Barfiks: vücut ağırlığının %40’ı ek yükle x5' },
    ],
  },
];

export type TierMissing = 'adherence-weeks' | 'adherence-ratio' | 'safety' | 'health' | 'body-weight' | 'performance';

export interface TierEvaluation {
  /** Highest tier the current evidence supports (>= 1). */
  tier: number;
  next: { tier: number; name: string; missing: TierMissing[]; standards: string[] } | null;
}

function meets(s: Standard, input: TierInput): boolean {
  return input.bestSets.some((x) => {
    if (x.exerciseId !== s.exerciseId || x.reps < s.reps) return false;
    if (s.kind === 'reps') return true;
    const bw = input.bodyWeight;
    return !!bw && bw.unit === x.unit && x.load >= bw.value * s.ratio;
  });
}

function missingFor(rule: TierRule, input: TierInput): TierMissing[] {
  if (rule.tier === 1) return [];
  const out: TierMissing[] = [];
  const a = input.adherence;
  if (a.weeks < TIER_ADHERENCE.weeks) out.push('adherence-weeks');
  else if (a.planned === 0 || a.done / a.planned < TIER_ADHERENCE.ratio) out.push('adherence-ratio');
  if (input.safetyFlagsLast14Days > 0) out.push('safety');
  if (input.healthLevel !== 'green') out.push('health');
  if (rule.standards.length > 0 && !rule.standards.some((s) => meets(s, input))) {
    const needsWeight = rule.standards.every((s) => s.kind === 'ratio') && input.bodyWeight === null;
    out.push(needsWeight ? 'body-weight' : 'performance');
  }
  return out;
}

export function evaluateTier(input: TierInput): TierEvaluation {
  let tier = 1;
  for (const rule of TIER_RULES) {
    if (missingFor(rule, input).length === 0) tier = rule.tier;
    else break;
  }
  const nextRule = TIER_RULES.find((r) => r.tier === tier + 1);
  return {
    tier,
    next: nextRule
      ? { tier: nextRule.tier, name: nextRule.name, missing: missingFor(nextRule, input), standards: nextRule.standards.map((s) => s.label) }
      : null,
  };
}

export const tierName = (tier: number) => TIER_RULES.find((r) => r.tier === tier)?.name ?? `K${tier}`;
