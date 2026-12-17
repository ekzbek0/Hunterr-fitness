/**
 * Koç "Antrenman Mimarı": the user's push/pull/legs A/B plan (2 heavy work
 * sets, RIR 2 baseline) mapped onto the catalog. Template v2: compound slots
 * stay 6-8 reps; isolation slots are 8-12 so double progression can use the
 * smallest dumbbell/cable step (see incrementCapHundredths). Fewer weekly
 * exposures get a third set (3 days: every exercise; 5 days: the single legs
 * day) and sessions under 45 minutes keep the first 4 slots of each day. Each slot lists
 * preferred exercises; the first one the user's equipment and declared
 * limitations allow is used, otherwise another exercise of the same pattern.
 * Output is an ordinary Program: it goes through validateProgram, the preview
 * and the user's acceptance like any other plan change. No XP/rank input.
 */
import { EXERCISES, exerciseById, isAvailable, type Pattern } from '@/domain/training/catalog';
import type { TrainingProfileFacts } from '@/domain/training/profile';
import { ProgramError, type PrescribedExercise, type Program, type ProgramDay } from '@/domain/training/program';

export const PPL_TEMPLATE_VERSION = 2;
export const PPL_DAY_IDS = ['ppl-push-a', 'ppl-pull-a', 'ppl-legs-a', 'ppl-push-b', 'ppl-pull-b', 'ppl-legs-b'] as const;
export type PplDayId = (typeof PPL_DAY_IDS)[number];

/** Heavy 2x6-8 for compounds: progression rules still need every set at 8 reps with RIR >= 2. */
export const PPL_PRESCRIPTION = { sets: 2, repMin: 6, repMax: 8, targetRir: 2 } as const;
/**
 * Isolation work: still 2 sets and at least 8 reps, but a 4-rep span. With
 * 6-8 a 1 kg step on a 10 kg lateral raise (10%) could never be proposed.
 */
export const PPL_ISOLATION_PRESCRIPTION = { sets: 2, repMin: 8, repMax: 12, targetRir: 2 } as const;

/** Multi-joint patterns get the heavy compound prescription; everything else is isolation. */
const COMPOUND_PATTERNS: readonly Pattern[] = ['horizontal-push', 'vertical-push', 'horizontal-pull', 'vertical-pull', 'squat', 'hinge', 'single-leg'];
/** Isolation exercises whose catalog pattern is a compound one (they still get the isolation range). */
const ISOLATION_IDS: readonly string[] = ['straight-arm-pulldown', 'back-extension', 'glute-bridge'];

export function pplPrescriptionFor(exerciseId: string) {
  const ex = exerciseById(exerciseId);
  const compound = !!ex && COMPOUND_PATTERNS.includes(ex.pattern) && !ISOLATION_IDS.includes(ex.id);
  return compound ? PPL_PRESCRIPTION : PPL_ISOLATION_PRESCRIPTION;
}

/** Day lists per weekly training-day count. 5 = the user's PPLPP (legs once a week). */
const DAY_SETS: Record<number, readonly PplDayId[]> = {
  3: ['ppl-push-a', 'ppl-pull-a', 'ppl-legs-a'],
  5: ['ppl-push-a', 'ppl-pull-a', 'ppl-legs-a', 'ppl-push-b', 'ppl-pull-b'],
  6: PPL_DAY_IDS,
};

/** Sessions shorter than this keep only the first SHORT_SESSION_SLOTS slots (highest priority first). */
const SHORT_SESSION_MINUTES = 45;
const SHORT_SESSION_SLOTS = 4;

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

/**
 * 6 training days = A/B twice a week; 5 = PPLPP (legs once); 3 = one PPL round (A).
 * Other counts are refused.
 */
export function generatePplProgram(facts: TrainingProfileFacts): GeneratedPpl {
  const ids = DAY_SETS[facts.trainingDays.length];
  if (!ids) throw new ProgramError('day-count');
  const kindOf = (d: PplDayId) => d.split('-')[1]; // push | pull | legs
  const short = facts.sessionMinutes !== null && facts.sessionMinutes < SHORT_SESSION_MINUTES;
  const substitutions: PplSubstitution[] = [];
  const days: ProgramDay[] = ids.map((dayId, i) => {
    const t = TEMPLATE[dayId];
    const exposures = ids.filter((d) => kindOf(d) === kindOf(dayId)).length;
    // A muscle group trained once a week gets a third set so its weekly volume is not halved.
    const sets = exposures === 1 ? 3 : PPL_PRESCRIPTION.sets;
    const exercises: PrescribedExercise[] = [];
    const used = new Set<string>();
    for (const slot of short ? t.slots.slice(0, SHORT_SESSION_SLOTS) : t.slots) {
      const ok = (id: string) => {
        const ex = exerciseById(id);
        return !!ex && !used.has(id) && isAvailable(ex, facts.equipment, facts.limitations);
      };
      let pick = slot.prefer.find(ok) ?? null;
      if (!pick) pick = EXERCISES.find((e) => e.pattern === slot.pattern && ok(e.id))?.id ?? null;
      if (pick !== slot.prefer[0]) substitutions.push({ dayId, wanted: slot.prefer[0], used: pick });
      if (!pick) continue;
      used.add(pick);
      exercises.push({ exerciseId: pick, ...pplPrescriptionFor(pick), sets, targetLoad: null });
    }
    if (exercises.length === 0) {
      // Never an empty day: an unrestricted bodyweight core exercise is always possible.
      exercises.push({ exerciseId: 'dead-bug', ...PPL_ISOLATION_PRESCRIPTION, sets, targetLoad: null });
    }
    return { id: dayId, title: t.title, weekday: facts.trainingDays[i], exercises };
  });
  return { program: { days }, substitutions };
}

export const isPplDayId = (id: string): id is PplDayId => (PPL_DAY_IDS as readonly string[]).includes(id);
