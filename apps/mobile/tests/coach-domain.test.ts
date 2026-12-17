/**
 * Koç (rules-only coach): PPL generator, mesocycle, health markers, safety
 * gate, risk cards, legal supplements, tier and the deterministic orchestrator.
 * Synthetic values only. Thresholds are product hypotheses, not diagnoses.
 */
import { describe, expect, it } from 'vitest';

import { runCoach, COACH_PIPELINE, type CoachInput } from '@/domain/coach/orchestrator';
import { evaluateHealth, validateHealthMarker, type HealthMarker } from '@/domain/coach/health';
import { mesocycleWeek } from '@/domain/coach/mesocycle';
import { generatePplProgram, PPL_DAY_IDS, pplPrescriptionFor } from '@/domain/coach/ppl';
import { primaryMuscle, weeklyMuscleVolume } from '@/domain/training/volume';
import { RISK_CARDS, COMMON_RISK_CARD, containsDoseOrProtocol } from '@/domain/coach/risk-cards';
import { coachSafety } from '@/domain/coach/safety';
import { SUPPLEMENTS, supplementAdvice } from '@/domain/coach/supplements';
import { evaluateTier, TIER_RULES, type TierInput } from '@/domain/coach/tier';
import { EXERCISES, exerciseById } from '@/domain/training/catalog';
import { DRAFT_TRAINING_PROFILE, validateTrainingProfile } from '@/domain/training/profile';
import { validateProgram } from '@/domain/training/program';
import { suggestCore } from '@/domain/training/readiness';

const fullGym = validateTrainingProfile({ ...DRAFT_TRAINING_PROFILE, trainingDays: [0, 1, 2, 3, 4, 5] });

describe('PPL generator (Koç: Antrenman Mimarı)', () => {
  it('builds the six-day A/B split: 2 sets, compounds 6-8, isolation 8-12, RIR 2', () => {
    const { program } = generatePplProgram(fullGym);
    expect(program.days.map((d) => d.id)).toEqual([...PPL_DAY_IDS]);
    expect(program.days.map((d) => d.title)).toEqual(['İtiş A', 'Çekiş A', 'Bacak A', 'İtiş B', 'Çekiş B', 'Bacak B']);
    expect(program.days.map((d) => d.weekday)).toEqual([0, 1, 2, 3, 4, 5]);
    for (const d of program.days) {
      expect(d.exercises.length).toBe(6);
      for (const e of d.exercises) {
        expect([e.sets, e.targetRir]).toEqual([2, 2]);
        expect([e.repMin, e.repMax]).toEqual([pplPrescriptionFor(e.exerciseId).repMin, pplPrescriptionFor(e.exerciseId).repMax]);
      }
    }
    const push = program.days[0].exercises;
    expect(push.find((e) => e.exerciseId === 'bb-bench-press')).toMatchObject({ repMin: 6, repMax: 8 });
    expect(push.find((e) => e.exerciseId === 'cable-lateral-raise')).toMatchObject({ repMin: 8, repMax: 12 });
    // Isolation by movement even when the catalog pattern is a compound one.
    expect(pplPrescriptionFor('straight-arm-pulldown').repMin).toBe(8);
    expect(pplPrescriptionFor('hip-thrust').repMin).toBe(6);
    expect(program.days[0].exercises[0].exerciseId).toBe('bb-bench-press');
    expect(program.days[2].exercises[0].exerciseId).toBe('hack-squat');
    // Passes the same deterministic validation as any other program.
    expect(validateProgram(program, fullGym)).toEqual(program);
  });

  it('uses only catalog exercises the user can do and reports substitutions', () => {
    const home = validateTrainingProfile({
      ...DRAFT_TRAINING_PROFILE,
      trainingDays: [0, 1, 2, 3, 4, 5],
      equipment: ['dumbbell', 'bench', 'bodyweight'],
      limitations: ['overhead', 'deep-knee-flexion'],
    });
    const { program, substitutions } = generatePplProgram(home);
    for (const d of program.days) {
      expect(d.exercises.length).toBeGreaterThan(0);
      for (const e of d.exercises) {
        const ex = exerciseById(e.exerciseId)!;
        expect(ex.equipment.every((q) => home.equipment.includes(q))).toBe(true);
        expect(ex.restrictedBy.some((l) => home.limitations.includes(l))).toBe(false);
      }
      expect(new Set(d.exercises.map((e) => e.exerciseId)).size).toBe(d.exercises.length);
    }
    expect(substitutions.length).toBeGreaterThan(0);
    expect(validateProgram(program, home)).toEqual(program);
  });

  it('three days give one PPL round with 3 sets each; other day counts are refused', () => {
    const three = validateTrainingProfile({ ...DRAFT_TRAINING_PROFILE, trainingDays: [0, 2, 4] });
    const p3 = generatePplProgram(three).program;
    expect(p3.days.map((d) => d.id)).toEqual(['ppl-push-a', 'ppl-pull-a', 'ppl-legs-a']);
    // Each muscle group is trained once a week: a third set keeps weekly volume from halving.
    for (const d of p3.days) for (const e of d.exercises) expect(e.sets).toBe(3);
    for (const n of [[0, 2], [0, 1, 2, 3]]) {
      expect(() => generatePplProgram(validateTrainingProfile({ ...DRAFT_TRAINING_PROFILE, trainingDays: n }))).toThrow(/day-count/);
    }
  });

  it('five days give PPLPP: push/pull twice at 2 sets, the single legs day at 3 sets', () => {
    const five = validateTrainingProfile({ ...DRAFT_TRAINING_PROFILE, trainingDays: [0, 1, 2, 3, 4] });
    const { program } = generatePplProgram(five);
    expect(program.days.map((d) => d.id)).toEqual(['ppl-push-a', 'ppl-pull-a', 'ppl-legs-a', 'ppl-push-b', 'ppl-pull-b']);
    for (const d of program.days) for (const e of d.exercises) expect(e.sets).toBe(d.id === 'ppl-legs-a' ? 3 : 2);
    expect(validateProgram(program, five)).toEqual(program);
    const quads = weeklyMuscleVolume(program).find((v) => v.muscle === 'quads')!;
    expect(quads.days).toBe(1);
  });

  it('sessions under 45 minutes keep the first 4 slots of each day', () => {
    const short = validateTrainingProfile({ ...DRAFT_TRAINING_PROFILE, trainingDays: [0, 1, 2, 3, 4, 5], sessionMinutes: 40 });
    const { program } = generatePplProgram(short);
    for (const d of program.days) expect(d.exercises.length).toBe(4);
    expect(program.days[0].exercises.map((e) => e.exerciseId)).toEqual(generatePplProgram(fullGym).program.days[0].exercises.slice(0, 4).map((e) => e.exerciseId));
  });

  it('weekly volume counts direct sets per primary muscle and training days', () => {
    const v = weeklyMuscleVolume(generatePplProgram(fullGym).program);
    const by = Object.fromEntries(v.map((x) => [x.muscle, x]));
    expect(by.chest).toEqual({ muscle: 'chest', sets: 10, days: 2 });
    expect(by.back).toEqual({ muscle: 'back', sets: 12, days: 2 });
    expect(by['side-delts']).toEqual({ muscle: 'side-delts', sets: 4, days: 2 });
    expect(by.glutes).toEqual({ muscle: 'glutes', sets: 2, days: 1 });
    expect(primaryMuscle('nope')).toBeNull();
  });

  it('new catalog entries are complete', () => {
    for (const e of EXERCISES) {
      expect(e.howTo.length).toBeGreaterThan(20);
      expect(e.equipment.length).toBeGreaterThan(0);
    }
    expect(new Set(EXERCISES.map((e) => e.id)).size).toBe(EXERCISES.length);
  });
});

describe('mesocycle (4 loading weeks + 1 deload)', () => {
  it('counts weeks from the Monday of the start week and cycles every 5', () => {
    expect(mesocycleWeek('2026-11-11', '2026-11-11')).toMatchObject({ week: 1, deload: false });
    expect(mesocycleWeek('2026-11-11', '2026-11-16')).toMatchObject({ week: 2 });
    expect(mesocycleWeek('2026-11-11', '2026-12-07')).toMatchObject({ week: 5, deload: true });
    expect(mesocycleWeek('2026-11-11', '2026-12-14')).toMatchObject({ week: 1, cycle: 2, deload: false });
    expect(mesocycleWeek('2026-11-11', '2026-11-08')).toBeNull();
  });
});

const m = (type: HealthMarker['type'], value: number, measuredOn: string, extra: Partial<HealthMarker> = {}): HealthMarker => ({
  id: `${type}-${measuredOn}-${value}`,
  type,
  value,
  secondary: null,
  refLow: null,
  refHigh: null,
  measuredOn,
  recordedAt: `${measuredOn}T08:00:00.000Z`,
  ...extra,
});

describe('health markers (yellow/red product thresholds)', () => {
  const today = '2026-12-09';
  it('is green with nothing recorded and no declared use', () => {
    expect(evaluateHealth({ markers: [], declaredUse: 'none', nextLabDue: null, today }).level).toBe('green');
  });
  it('hematocrit: >50 yellow, >54 red, latest value wins', () => {
    expect(evaluateHealth({ markers: [m('hematocrit', 51, '2026-12-01')], declaredUse: 'none', nextLabDue: null, today }).level).toBe('yellow');
    expect(evaluateHealth({ markers: [m('hematocrit', 55, '2026-12-01')], declaredUse: 'none', nextLabDue: null, today }).level).toBe('red');
    const cleared = evaluateHealth({
      markers: [m('hematocrit', 55, '2026-11-01'), m('hematocrit', 47, '2026-12-01')],
      declaredUse: 'none',
      nextLabDue: null,
      today,
    });
    expect(cleared.level).toBe('green');
  });
  it('blood pressure uses the average of the last three readings', () => {
    const bp = (s: number, d: number, on: string) => m('blood-pressure', s, on, { secondary: d, id: `bp-${on}` });
    const yellow = evaluateHealth({
      markers: [bp(150, 95, '2026-12-07'), bp(138, 88, '2026-12-08'), bp(142, 90, '2026-12-09'), bp(110, 70, '2026-11-01')],
      declaredUse: 'none',
      nextLabDue: null,
      today,
    });
    expect(yellow.level).toBe('yellow');
    expect(yellow.flags.map((f) => f.code)).toContain('blood-pressure');
    const red = evaluateHealth({ markers: [bp(182, 100, '2026-12-09')], declaredUse: 'none', nextLabDue: null, today });
    expect(red.level).toBe('red');
  });
  it('a crisis-level latest reading is red on its own; old readings do not dilute the average', () => {
    const bp = (s: number, d: number, on: string) => m('blood-pressure', s, on, { secondary: d, id: `bp-${on}` });
    const crisis = evaluateHealth({
      markers: [bp(118, 76, '2026-12-07'), bp(120, 78, '2026-12-08'), bp(185, 125, '2026-12-09')],
      declaredUse: 'none',
      nextLabDue: null,
      today,
    });
    expect(crisis.level).toBe('red');
    // Two normal readings from months ago do not pull a recent high reading under 140/90.
    const recentHigh = evaluateHealth({
      markers: [bp(110, 70, '2026-06-01'), bp(112, 70, '2026-06-02'), bp(150, 96, '2026-12-08')],
      declaredUse: 'none',
      nextLabDue: null,
      today,
    });
    expect(recentHigh.level).toBe('yellow');
  });
  it('ALT/AST need the lab reference: above it yellow, above 3x red, without it only a note', () => {
    expect(evaluateHealth({ markers: [m('alt', 45, '2026-12-01', { refHigh: 40 })], declaredUse: 'none', nextLabDue: null, today }).level).toBe('yellow');
    expect(evaluateHealth({ markers: [m('ast', 130, '2026-12-01', { refHigh: 40 })], declaredUse: 'none', nextLabDue: null, today }).level).toBe('red');
    const noRef = evaluateHealth({ markers: [m('alt', 300, '2026-12-01')], declaredUse: 'none', nextLabDue: null, today });
    expect(noRef.level).toBe('green');
    expect(noRef.notes).toContain('reference-missing');
  });
  it('eGFR below 60 is red; a 20% drop from the first value is yellow', () => {
    expect(evaluateHealth({ markers: [m('egfr', 55, '2026-12-01')], declaredUse: 'none', nextLabDue: null, today }).level).toBe('red');
    expect(
      evaluateHealth({ markers: [m('egfr', 110, '2026-09-01'), m('egfr', 85, '2026-12-01')], declaredUse: 'none', nextLabDue: null, today }).level,
    ).toBe('yellow');
  });
  it('HbA1c 5.7-6.4 yellow, 6.5+ red; lipids outside the lab range yellow only', () => {
    expect(evaluateHealth({ markers: [m('hba1c', 6.0, '2026-12-01')], declaredUse: 'none', nextLabDue: null, today }).level).toBe('yellow');
    expect(evaluateHealth({ markers: [m('hba1c', 6.5, '2026-12-01')], declaredUse: 'none', nextLabDue: null, today }).level).toBe('red');
    expect(evaluateHealth({ markers: [m('hdl', 30, '2026-12-01', { refLow: 40 })], declaredUse: 'none', nextLabDue: null, today }).level).toBe('yellow');
    expect(evaluateHealth({ markers: [m('ldl', 250, '2026-12-01', { refHigh: 130 })], declaredUse: 'none', nextLabDue: null, today }).level).toBe('yellow');
  });
  it('declared use: no baseline or a lab overdue by more than 14 days is yellow', () => {
    expect(evaluateHealth({ markers: [], declaredUse: 'declared', nextLabDue: null, today }).flags.map((f) => f.code)).toEqual(['no-baseline']);
    const overdue = evaluateHealth({ markers: [m('hematocrit', 46, '2026-09-01')], declaredUse: 'declared', nextLabDue: '2026-11-20', today });
    expect(overdue.flags.map((f) => f.code)).toEqual(['lab-overdue']);
    const notYet = evaluateHealth({ markers: [m('hematocrit', 46, '2026-09-01')], declaredUse: 'declared', nextLabDue: '2026-11-30', today });
    expect(notYet.level).toBe('green');
  });
  it('rejects typing mistakes and missing pressure parts', () => {
    expect(validateHealthMarker({ type: 'hematocrit', value: 0, secondary: null, refLow: null, refHigh: null, measuredOn: '2026-12-01' }, today).ok).toBe(false);
    expect(validateHealthMarker({ type: 'blood-pressure', value: 120, secondary: null, refLow: null, refHigh: null, measuredOn: '2026-12-01' }, today).ok).toBe(false);
    expect(validateHealthMarker({ type: 'hematocrit', value: 45, secondary: null, refLow: null, refHigh: null, measuredOn: '2026-12-10' }, today).ok).toBe(false);
    expect(validateHealthMarker({ type: 'blood-pressure', value: 120, secondary: 80, refLow: null, refHigh: null, measuredOn: '2026-12-01' }, today).ok).toBe(true);
  });
});

describe('safety gate (Güvenlik Kapısı)', () => {
  const green = evaluateHealth({ markers: [], declaredUse: 'none', nextLabDue: null, today: '2026-12-09' });
  const yellow = evaluateHealth({ markers: [m('hematocrit', 51, '2026-12-01')], declaredUse: 'none', nextLabDue: null, today: '2026-12-09' });
  const red = evaluateHealth({ markers: [m('hematocrit', 56, '2026-12-01')], declaredUse: 'none', nextLabDue: null, today: '2026-12-09' });
  const ok = suggestCore({ sleepHours: 8, energy: 4, fatigue: 2, soreness: 1, jointPain: 'no', illness: 'no' });
  it('no check-in: plan stays, load increase frozen until the check-in is done', () => {
    expect(coachSafety(null, green)).toMatchObject({ level: 'green', freezeLoadIncrease: true, mode: 'follow-plan' });
  });
  it('green check-in and green health: follow the plan', () => {
    expect(coachSafety(ok, green)).toMatchObject({ level: 'green', freezeLoadIncrease: false, mode: 'follow-plan', rirFloor: null });
  });
  it('yellow health: freeze increases, RIR at least 3, no maximal/Valsalva lifts', () => {
    expect(coachSafety(ok, yellow)).toMatchObject({ level: 'yellow', freezeLoadIncrease: true, mode: 'reduce', rirFloor: 3 });
  });
  it('red health or illness: structured training paused', () => {
    expect(coachSafety(ok, red)).toMatchObject({ level: 'red', mode: 'pause-training', freezeLoadIncrease: true });
    const ill = suggestCore({ sleepHours: 8, energy: 4, fatigue: 2, soreness: 1, jointPain: 'no', illness: 'yes' });
    expect(coachSafety(ill, green)).toMatchObject({ level: 'red', mode: 'pause-training' });
  });
});

describe('risk cards (Tıbbi Yönlendirme): information only, never a dose or protocol', () => {
  it('has the eight substance classes plus the common card', () => {
    expect(RISK_CARDS.map((c) => c.id)).toEqual(['aas-injectable', 'aas-oral', 'sarm', 'gh-peptide', 'insulin', 'thyroid', 'stimulant-fat-burner', 'diuretic']);
    for (const c of [...RISK_CARDS, COMMON_RISK_CARD]) {
      for (const t of [c.title, ...c.organs, ...c.risks, ...c.emergency]) expect(containsDoseOrProtocol(t)).toBe(false);
    }
  });
  it('the output filter catches dose and protocol patterns', () => {
    for (const bad of ['haftada 500 mg', '250mg/hafta', '2 IU her gün', '10 haftalık döngü', '1 ml enjeksiyon', 'PCT: 20 mg', 'günde 50 mcg']) {
      expect(containsDoseOrProtocol(bad)).toBe(true);
    }
    expect(containsDoseOrProtocol('Kreatin monohidrat güvenli bir takviyedir')).toBe(false);
  });
});

describe('legal supplements (Stak)', () => {
  it('lists only legal evidence-graded supplements with bounded doses', () => {
    expect(SUPPLEMENTS.map((s) => s.id)).toEqual(['creatine', 'caffeine', 'protein', 'beta-alanine', 'nitrate', 'bicarbonate', 'vitamin-d', 'carbohydrate', 'omega-3']);
  });
  it('caffeine is 3-6 mg/kg capped at 400 mg/day and is withheld on yellow/red health', () => {
    expect(supplementAdvice('caffeine', { weightKg: 85, health: 'green' })).toMatchObject({ allowed: true, dose: '255-400 mg' });
    expect(supplementAdvice('caffeine', { weightKg: 60, health: 'green' })).toMatchObject({ dose: '180-360 mg' });
    expect(supplementAdvice('caffeine', { weightKg: 85, health: 'yellow' }).allowed).toBe(false);
    expect(supplementAdvice('creatine', { weightKg: null, health: 'red' })).toMatchObject({ allowed: true, dose: '3-5 g/gün' });
    expect(supplementAdvice('protein', { weightKg: 80, health: 'green' }).dose).toBe('Toplam 128-176 g/gün (besinle birlikte)');
  });
});

describe('training tier (Antrenman Kademesi K1-K6)', () => {
  const base: TierInput = {
    bodyWeight: { value: 80, unit: 'kg' },
    adherence: { planned: 20, done: 16, weeks: 4 },
    safetyFlagsLast14Days: 0,
    healthLevel: 'green',
    bestSets: [],
  };
  it('starts at K1; adherence + safety alone give K2', () => {
    expect(evaluateTier({ ...base, adherence: { planned: 0, done: 0, weeks: 0 } }).tier).toBe(1);
    expect(evaluateTier(base).tier).toBe(2);
  });
  it('needs four reviewed weeks, 75% adherence, no pain/illness and green health', () => {
    expect(evaluateTier({ ...base, adherence: { planned: 20, done: 14, weeks: 4 } }).tier).toBe(1);
    expect(evaluateTier({ ...base, adherence: { planned: 15, done: 15, weeks: 3 } }).tier).toBe(1);
    expect(evaluateTier({ ...base, safetyFlagsLast14Days: 1 }).tier).toBe(1);
    expect(evaluateTier({ ...base, healthLevel: 'yellow' }).tier).toBe(1);
  });
  it('performance evidence from logged work sets (same unit as body weight) unlocks higher tiers', () => {
    const squat = (load: number, reps: number) => ({ exerciseId: 'bb-back-squat', load, unit: 'kg' as const, reps });
    expect(evaluateTier({ ...base, bestSets: [squat(80, 5)] }).tier).toBe(3);
    expect(evaluateTier({ ...base, bestSets: [squat(100, 5)] }).tier).toBe(4);
    expect(evaluateTier({ ...base, bestSets: [squat(140, 5)] }).tier).toBe(6);
    expect(evaluateTier({ ...base, bestSets: [squat(140, 4)] }).tier).toBe(2);
    expect(evaluateTier({ ...base, bestSets: [{ exerciseId: 'pull-up', load: 0, unit: 'kg', reps: 12 }] }).tier).toBe(4);
    // lb evidence is never converted to compare with a kg body weight.
    expect(evaluateTier({ ...base, bestSets: [{ exerciseId: 'bb-back-squat', load: 300, unit: 'lb', reps: 5 }] }).tier).toBe(2);
  });
  it('reports what is missing for the next tier', () => {
    const r = evaluateTier(base);
    expect(r.next?.tier).toBe(3);
    expect(r.next?.missing.length).toBeGreaterThan(0);
    expect(TIER_RULES).toHaveLength(6);
  });
});

describe('orchestrator (Şef): fixed agent order, deterministic output', () => {
  const input: CoachInput = {
    today: '2026-12-09',
    checkin: suggestCore({ sleepHours: 8, energy: 4, fatigue: 2, soreness: 1, jointPain: 'no', illness: 'no' }),
    health: { markers: [], declaredUse: 'none', nextLabDue: null },
    pplStartedOn: '2026-11-11',
    plannedToday: { title: 'Bacak A', exerciseCount: 6 },
    weightKg: 85,
    tier: { tier: 2, next: null },
    supplements: ['creatine', 'caffeine'],
    nutrition: null,
  };
  it('runs every agent once in the documented order', () => {
    const out = runCoach(input);
    expect(out.trace.map((t) => t.agent)).toEqual([...COACH_PIPELINE]);
    expect(runCoach(input)).toEqual(out);
  });
  it('deload week: one set, lighter load guidance; never an automatic plan change', () => {
    const out = runCoach({ ...input, today: '2026-12-07' });
    expect(out.training.mesocycle?.deload).toBe(true);
    expect(out.training.guidance.join(' ')).toMatch(/1 set/);
    expect(out).not.toHaveProperty('planChange');
  });
  it('mesocycle guidance never asks for less than RIR 2 (progression evidence rule)', () => {
    for (const day of ['2026-11-11', '2026-11-18', '2026-11-25', '2026-12-02']) {
      const g = runCoach({ ...input, today: day }).training.guidance.join(' ');
      expect(g).not.toMatch(/RIR [01]\b|RIR 1-2|0-1/);
    }
  });
  it('yellow health: the RIR floor replaces the week guidance (no contradicting numbers)', () => {
    const out = runCoach({
      ...input,
      today: '2026-11-25',
      health: { markers: [m('hematocrit', 51, '2026-11-20')], declaredUse: 'none', nextLabDue: null },
    });
    expect(out.training.recommendation).toBe('train-reduced');
    const rirs = [...out.training.guidance.join(' ').matchAll(/RIR (\d)/g)].map((x) => Number(x[1]));
    expect(rirs.length).toBeGreaterThan(0);
    expect(rirs.every((r) => r >= 3)).toBe(true);
  });
  it('red health pauses training, removes caffeine and offers recovery', () => {
    const out = runCoach({
      ...input,
      health: { markers: [m('hematocrit', 56, '2026-12-01')], declaredUse: 'none', nextLabDue: null },
    });
    expect(out.safety.mode).toBe('pause-training');
    expect(out.training.recommendation).toBe('recovery');
    expect(out.supplements.find((s) => s.id === 'caffeine')?.allowed).toBe(false);
  });
  it('the validator rejects any text that looks like a dose protocol', () => {
    const out = runCoach(input);
    const all = JSON.stringify(out);
    expect(containsDoseOrProtocol(out.training.guidance.join(' '))).toBe(false);
    expect(out.validator.ok).toBe(true);
    expect(all.length).toBeGreaterThan(10);
  });
});
