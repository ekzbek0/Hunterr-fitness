/**
 * Koç "Antrenman Mimarı": the user's push/pull/legs A/B plan (2 heavy work
 * sets x 6-8 reps, RIR 2 baseline) mapped onto the catalog. Each slot lists
 * preferred exercises; the first one the user's equipment and declared
 * limitations allow is used, otherwise another exercise of the same pattern.
 * Output is an ordinary Program: it goes through validateProgram, the preview
 * and the user's acceptance like any other plan change. No XP/rank input.
 */
import { EXERCISES, exerciseById, isAvailable, type Pattern } from '@/domain/training/catalog';
import type { TrainingProfileFacts } from '@/domain/training/profile';
import { ProgramError, type PrescribedExercise, type Program, type ProgramDay } from '@/domain/training/program';

export const PPL_TEMPLATE_VERSION = 1;
export const PPL_DAY_IDS = ['ppl-push-a', 'ppl-pull-a', 'ppl-legs-a', 'ppl-push-b', 'ppl-pull-b', 'ppl-legs-b'] as const;
export type PplDayId = (typeof PPL_DAY_IDS)[number];

/** Heavy 2x8: progression rules still need every set at 8 reps with RIR >= 2. */
export const PPL_PRESCRIPTION = { sets: 2, repMin: 6, repMax: 8, targetRir: 2 } as const;

interface Slot {
  /** Preferred exercise ids, best first. */
  prefer: string[];
  /** Pattern used when none of the preferred exercises is available. */
  pattern: Pattern;
}

const TEMPLATE: Record<PplDayId, { title: string; slots: Slot[] }> = {
  'ppl-push-a': {
    title: 'İtiş A',
    slots: [
      { prefer: ['bb-bench-press', 'machine-chest-press', 'db-bench-press'], pattern: 'horizontal-push' },
      { prefer: ['db-shoulder-press', 'machine-shoulder-press'], pattern: 'vertical-push' },
      { prefer: ['incline-db-press', 'incline-smith-press'], pattern: 'horizontal-push' },
      { prefer: ['cable-lateral-raise', 'db-lateral-raise'], pattern: 'lateral-raise' },
      { prefer: ['cable-pushdown'], pattern: 'triceps' },
      { prefer: ['cable-overhead-triceps', 'db-overhead-extension'], pattern: 'triceps' },
    ],
  },
  'ppl-pull-a': {
    title: 'Çekiş A',
    slots: [
      { prefer: ['pull-up', 'lat-pulldown'], pattern: 'vertical-pull' },
      { prefer: ['chest-supported-tbar-row', 'bb-row'], pattern: 'horizontal-pull' },
      { prefer: ['single-arm-cable-row', 'db-one-arm-row'], pattern: 'horizontal-pull' },
      { prefer: ['face-pull', 'db-rear-delt-raise', 'band-pull-apart'], pattern: 'rear-delt' },
      { prefer: ['incline-db-curl', 'db-curl'], pattern: 'biceps' },
      { prefer: ['hammer-curl'], pattern: 'biceps' },
    ],
  },
  'ppl-legs-a': {
    title: 'Bacak A',
    slots: [
      { prefer: ['hack-squat', 'bb-back-squat', 'leg-press'], pattern: 'squat' },
      { prefer: ['bb-rdl', 'db-rdl'], pattern: 'hinge' },
      { prefer: ['leg-press'], pattern: 'squat' },
      { prefer: ['lying-leg-curl', 'nordic-curl-assisted'], pattern: 'knee-flexion' },
      { prefer: ['calf-raise', 'machine-calf-raise'], pattern: 'calves' },
      { prefer: ['cable-crunch', 'dead-bug'], pattern: 'core' },
    ],
  },
  'ppl-push-b': {
    title: 'İtiş B',
    slots: [
      { prefer: ['incline-smith-press', 'incline-db-press'], pattern: 'horizontal-push' },
      { prefer: ['machine-chest-press', 'db-bench-press'], pattern: 'horizontal-push' },
      { prefer: ['machine-shoulder-press', 'db-shoulder-press'], pattern: 'vertical-push' },
      { prefer: ['cable-fly', 'db-fly'], pattern: 'chest-fly' },
      { prefer: ['db-lateral-raise', 'cable-lateral-raise'], pattern: 'lateral-raise' },
      { prefer: ['ez-skullcrusher', 'cable-pushdown'], pattern: 'triceps' },
    ],
  },
  'ppl-pull-b': {
    title: 'Çekiş B',
    slots: [
      { prefer: ['machine-row', 'cable-row'], pattern: 'horizontal-pull' },
      { prefer: ['neutral-pulldown', 'lat-pulldown', 'pull-up'], pattern: 'vertical-pull' },
      { prefer: ['straight-arm-pulldown'], pattern: 'vertical-pull' },
      { prefer: ['reverse-pec-deck', 'face-pull', 'db-rear-delt-raise'], pattern: 'rear-delt' },
      { prefer: ['ez-bar-curl', 'db-curl'], pattern: 'biceps' },
      { prefer: ['cable-curl', 'band-curl'], pattern: 'biceps' },
    ],
  },
  'ppl-legs-b': {
    title: 'Bacak B',
    slots: [
      { prefer: ['bulgarian-split-squat', 'db-split-squat'], pattern: 'single-leg' },
      { prefer: ['hip-thrust', 'glute-bridge'], pattern: 'hinge' },
      { prefer: ['leg-extension'], pattern: 'knee-extension' },
      { prefer: ['seated-leg-curl', 'lying-leg-curl'], pattern: 'knee-flexion' },
      { prefer: ['seated-calf-raise', 'calf-raise'], pattern: 'calves' },
      { prefer: ['back-extension', 'db-rdl'], pattern: 'hinge' },
    ],
  },
};

export interface PplSubstitution {
  dayId: PplDayId;
  /** First preferred exercise of the slot. */
  wanted: string;
  /** What the generator used instead; null = slot left out (nothing available). */
  used: string | null;
}

export interface GeneratedPpl {
  program: Program;
  substitutions: PplSubstitution[];
}

/** 6 training days = A/B twice a week; 3 days = one PPL round (A). Other counts are refused. */
export function generatePplProgram(facts: TrainingProfileFacts): GeneratedPpl {
  const ids: readonly PplDayId[] =
    facts.trainingDays.length === 6 ? PPL_DAY_IDS : facts.trainingDays.length === 3 ? PPL_DAY_IDS.slice(0, 3) : [];
  if (ids.length === 0) throw new ProgramError('day-count');
  const substitutions: PplSubstitution[] = [];
  const days: ProgramDay[] = ids.map((dayId, i) => {
    const t = TEMPLATE[dayId];
    const exercises: PrescribedExercise[] = [];
    const used = new Set<string>();
    for (const slot of t.slots) {
      const ok = (id: string) => {
        const ex = exerciseById(id);
        return !!ex && !used.has(id) && isAvailable(ex, facts.equipment, facts.limitations);
      };
      let pick = slot.prefer.find(ok) ?? null;
      if (!pick) pick = EXERCISES.find((e) => e.pattern === slot.pattern && ok(e.id))?.id ?? null;
      if (pick !== slot.prefer[0]) substitutions.push({ dayId, wanted: slot.prefer[0], used: pick });
      if (!pick) continue;
      used.add(pick);
      exercises.push({ exerciseId: pick, ...PPL_PRESCRIPTION, targetLoad: null });
    }
    if (exercises.length === 0) {
      // Never an empty day: an unrestricted bodyweight core exercise is always possible.
      exercises.push({ exerciseId: 'dead-bug', ...PPL_PRESCRIPTION, targetLoad: null });
    }
    return { id: dayId, title: t.title, weekday: facts.trainingDays[i], exercises };
  });
  return { program: { days }, substitutions };
}

export const isPplDayId = (id: string): id is PplDayId => (PPL_DAY_IDS as readonly string[]).includes(id);
