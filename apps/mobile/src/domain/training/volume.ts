/**
 * Weekly direct work sets per muscle group for a program, so a plan states
 * its real weekly exposure (TRAINING_RULES "Program frequency"). Each
 * exercise counts once, for its primary muscle group only; no fractional
 * credit for synergists. Pure, no XP or rank input.
 */
import { exerciseById, type Pattern } from './catalog';
import type { Program } from './program';

export const MUSCLE_GROUPS = [
  'chest',
  'back',
  'front-delts',
  'side-delts',
  'rear-delts',
  'triceps',
  'biceps',
  'quads',
  'hamstrings',
  'glutes',
  'calves',
  'core',
] as const;
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];

const BY_PATTERN: Record<Pattern, MuscleGroup> = {
  'horizontal-push': 'chest',
  'chest-fly': 'chest',
  'vertical-push': 'front-delts',
  'lateral-raise': 'side-delts',
  'rear-delt': 'rear-delts',
  triceps: 'triceps',
  'horizontal-pull': 'back',
  'vertical-pull': 'back',
  biceps: 'biceps',
  squat: 'quads',
  'single-leg': 'quads',
  'knee-extension': 'quads',
  hinge: 'hamstrings',
  'knee-flexion': 'hamstrings',
  calves: 'calves',
  core: 'core',
};

/** Hinge-pattern exercises whose primary mover is the glutes. */
const GLUTE_IDS: readonly string[] = ['hip-thrust', 'glute-bridge'];

export function primaryMuscle(exerciseId: string): MuscleGroup | null {
  const ex = exerciseById(exerciseId);
  if (!ex) return null;
  return GLUTE_IDS.includes(ex.id) ? 'glutes' : BY_PATTERN[ex.pattern];
}

export interface MuscleVolume {
  muscle: MuscleGroup;
  /** Direct work sets per week. */
  sets: number;
  /** Training days per week with at least one direct set. */
  days: number;
}

/** Groups in MUSCLE_GROUPS order; groups without direct work are left out. */
export function weeklyMuscleVolume(program: Program): MuscleVolume[] {
  const sets = new Map<MuscleGroup, number>();
  const days = new Map<MuscleGroup, number>();
  for (const day of program.days) {
    const seen = new Set<MuscleGroup>();
    for (const p of day.exercises) {
      const m = primaryMuscle(p.exerciseId);
      if (!m) continue;
      sets.set(m, (sets.get(m) ?? 0) + p.sets);
      seen.add(m);
    }
    for (const m of seen) days.set(m, (days.get(m) ?? 0) + 1);
  }
  return MUSCLE_GROUPS.filter((m) => sets.has(m)).map((m) => ({ muscle: m, sets: sets.get(m)!, days: days.get(m)! }));
}
