/**
 * Koç health monitoring (bloodwork + home blood pressure). The user types the
 * values from their own lab report; nothing is read from photos or files.
 * Yellow/red levels are PRODUCT HYPOTHESES taken from the AVCI Koç design, not
 * diagnoses: yellow = see a doctor within days and freeze load increases,
 * red = see a doctor the same day and pause structured training. A flag clears
 * only with a newer normal value (the latest value of a marker wins).
 * Pure: `today` is passed in. Never imports game logic.
 */
import { addDays as shiftDate } from '@/domain/training/schedule';

/** Home blood-pressure readings older than this do not enter the average. */
export const BP_WINDOW_DAYS = 14;

export const HEALTH_MARKER_TYPES = ['hematocrit', 'blood-pressure', 'alt', 'ast', 'egfr', 'hba1c', 'ldl', 'hdl'] as const;
export type HealthMarkerType = (typeof HEALTH_MARKER_TYPES)[number];

export interface HealthMarker {
  id: string;
  type: HealthMarkerType;
  /** Blood pressure: systolic. */
  value: number;
  /** Blood pressure: diastolic. Null for every other marker. */
  secondary: number | null;
  /** Lab reference range as printed on the user's report (ALT/AST/LDL need refHigh, HDL refLow). */
  refLow: number | null;
  refHigh: number | null;
  measuredOn: string;
  recordedAt: string;
}

export const MARKER_UNITS: Record<HealthMarkerType, string> = {
  hematocrit: '%',
  'blood-pressure': 'mmHg',
  alt: 'U/L',
  ast: 'U/L',
  egfr: 'mL/dk/1,73 m²',
  hba1c: '%',
  ldl: 'mg/dL',
  hdl: 'mg/dL',
};

/** Typing-mistake guards only. */
export const MARKER_RANGES: Record<HealthMarkerType, { min: number; max: number }> = {
  hematocrit: { min: 10, max: 80 },
  'blood-pressure': { min: 60, max: 260 },
  alt: { min: 1, max: 5000 },
  ast: { min: 1, max: 5000 },
  egfr: { min: 1, max: 200 },
  hba1c: { min: 3, max: 20 },
  ldl: { min: 10, max: 500 },
  hdl: { min: 5, max: 200 },
};
const DIASTOLIC = { min: 30, max: 180 };

export type DeclaredUse = 'none' | 'declared' | 'prefer-not-to-say';
export type HealthLevel = 'green' | 'yellow' | 'red';
export type HealthFlagCode = HealthMarkerType | 'egfr-drop' | 'no-baseline' | 'lab-overdue';
export interface HealthFlag {
  code: HealthFlagCode;
  level: Exclude<HealthLevel, 'green'>;
}
export type HealthNote = 'reference-missing' | 'creatine-creatinine';

export interface HealthInput {
  markers: readonly HealthMarker[];
  /** Hormone/PED use declared by the user. Optional; never required to use the app. */
  declaredUse: DeclaredUse;
  /** Next lab date the user's doctor set (YYYY-MM-DD), if any. */
  nextLabDue: string | null;
  today: string;
}

export interface HealthEvaluation {
  level: HealthLevel;
  flags: HealthFlag[];
  notes: HealthNote[];
}

/** Grace period after a missed lab date before it becomes a yellow flag (design: 14 days). */
export const LAB_OVERDUE_DAYS = 14;
/** eGFR drop from the first recorded value that counts as "marked" (product hypothesis). */
export const EGFR_DROP_FRACTION = 0.2;

const byDate = (a: HealthMarker, b: HealthMarker) => a.measuredOn.localeCompare(b.measuredOn) || a.recordedAt.localeCompare(b.recordedAt);

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

export function evaluateHealth(input: HealthInput): HealthEvaluation {
  const flags: HealthFlag[] = [];
  const notes = new Set<HealthNote>();
  const of = (t: HealthMarkerType) => input.markers.filter((x) => x.type === t).sort(byDate);
  const latest = (t: HealthMarkerType) => of(t).at(-1) ?? null;
  const add = (code: HealthFlagCode, level: HealthFlag['level']) => flags.push({ code, level });

  const hct = latest('hematocrit');
  if (hct) {
    if (hct.value > 54) add('hematocrit', 'red');
    else if (hct.value > 50) add('hematocrit', 'yellow');
  }

  // Blood pressure: a crisis-level latest reading is red on its own; otherwise
  // average up to three readings from the last BP_WINDOW_DAYS (latest alone if none).
  const allBp = of('blood-pressure');
  const lastBp = allBp.at(-1);
  if (lastBp) {
    const from = shiftDate(input.today, -BP_WINDOW_DAYS);
    const recent = allBp.filter((x) => x.measuredOn >= from).slice(-3);
    const bp = recent.length > 0 ? recent : [lastBp];
    const sys = bp.reduce((s, x) => s + x.value, 0) / bp.length;
    const dia = bp.reduce((s, x) => s + (x.secondary ?? 0), 0) / bp.length;
    if (lastBp.value >= 180 || (lastBp.secondary ?? 0) >= 120 || sys >= 180 || dia >= 120) add('blood-pressure', 'red');
    else if (sys >= 140 || dia >= 90) add('blood-pressure', 'yellow');
  }

  for (const t of ['alt', 'ast'] as const) {
    const x = latest(t);
    if (!x) continue;
    if (x.refHigh === null) {
      notes.add('reference-missing');
      continue;
    }
    if (x.value > 3 * x.refHigh) add(t, 'red');
    else if (x.value > x.refHigh) add(t, 'yellow');
  }

  const egfr = of('egfr');
  const egfrLatest = egfr.at(-1);
  if (egfrLatest) {
    notes.add('creatine-creatinine');
    if (egfrLatest.value < 60) add('egfr', 'red');
    else if (egfr.length > 1 && egfrLatest.value <= egfr[0].value * (1 - EGFR_DROP_FRACTION)) add('egfr-drop', 'yellow');
  }

  const a1c = latest('hba1c');
  if (a1c) {
    if (a1c.value >= 6.5) add('hba1c', 'red');
    else if (a1c.value >= 5.7) add('hba1c', 'yellow');
  }

  const ldl = latest('ldl');
  if (ldl) {
    if (ldl.refHigh === null) notes.add('reference-missing');
    else if (ldl.value > ldl.refHigh) add('ldl', 'yellow');
  }
  const hdl = latest('hdl');
  if (hdl) {
    if (hdl.refLow === null) notes.add('reference-missing');
    else if (hdl.value < hdl.refLow) add('hdl', 'yellow');
  }

  if (input.declaredUse === 'declared') {
    if (input.markers.length === 0) add('no-baseline', 'yellow');
    else if (input.nextLabDue !== null && daysBetween(input.nextLabDue, input.today) > LAB_OVERDUE_DAYS) add('lab-overdue', 'yellow');
  }

  const level: HealthLevel = flags.some((f) => f.level === 'red') ? 'red' : flags.length > 0 ? 'yellow' : 'green';
  return { level, flags, notes: [...notes] };
}

export interface HealthMarkerInput {
  type: string;
  value: number;
  secondary: number | null;
  refLow: number | null;
  refHigh: number | null;
  measuredOn: string;
}

export type HealthMarkerError = 'type' | 'value' | 'secondary' | 'reference' | 'date';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (v: string) => {
  if (!DATE_RE.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === v;
};
const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function validateHealthMarker(
  input: HealthMarkerInput,
  today: string,
): { ok: true; value: Omit<HealthMarker, 'id' | 'recordedAt'> } | { ok: false; error: HealthMarkerError } {
  if (!(HEALTH_MARKER_TYPES as readonly string[]).includes(input.type)) return { ok: false, error: 'type' };
  const type = input.type as HealthMarkerType;
  const r = MARKER_RANGES[type];
  if (!finite(input.value) || input.value < r.min || input.value > r.max) return { ok: false, error: 'value' };
  if (type === 'blood-pressure') {
    if (!finite(input.secondary) || input.secondary < DIASTOLIC.min || input.secondary > DIASTOLIC.max || input.secondary >= input.value) {
      return { ok: false, error: 'secondary' };
    }
  } else if (input.secondary !== null) return { ok: false, error: 'secondary' };
  for (const ref of [input.refLow, input.refHigh]) {
    if (ref !== null && (!finite(ref) || ref <= 0 || ref > 10_000)) return { ok: false, error: 'reference' };
  }
  if (input.refLow !== null && input.refHigh !== null && input.refLow >= input.refHigh) return { ok: false, error: 'reference' };
  if (!isDate(input.measuredOn) || input.measuredOn > today || input.measuredOn < '2000-01-01') return { ok: false, error: 'date' };
  const round = (v: number | null) => (v === null ? null : Math.round(v * 100) / 100);
  return {
    ok: true,
    value: {
      type,
      value: round(input.value)!,
      secondary: round(input.secondary),
      refLow: round(input.refLow),
      refHigh: round(input.refHigh),
      measuredOn: input.measuredOn,
    },
  };
}
