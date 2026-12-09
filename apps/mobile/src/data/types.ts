import type { DeclaredUse, HealthMarker } from '@/domain/coach/health';
import type { SupplementId } from '@/domain/coach/supplements';
import type { NutritionGoal, NutritionTargets } from '@/domain/nutrition/targets';
import type { MultiplierHalves } from '@/domain/game/economy';
import type { CoreResolution, SlotKind } from '@/domain/game/quests';
import type { IncrementKey, LoadConvention } from '@/domain/training/catalog';
import type { PrescribedExercise, Program } from '@/domain/training/program';
import type { LoadPrescription } from '@/domain/training/progression';
import type { TrainingProfileFacts } from '@/domain/training/profile';
import type { TriState } from '@/domain/training/readiness';
import type { ScheduleMove } from '@/domain/training/schedule';
import type { LoadUnit, SetKind } from '@/domain/training/workout';

export type { HealthMarker, ScheduleMove };

export interface Profile {
  id: string;
  timezone: string;
  /** Setting for future task days; each day snapshots its own value. */
  multiplierHalves: MultiplierHalves;
  habitKeys: [string, string];
  createdAt: string;
  confirmedAt: string;
}

export interface TaskDay {
  id: string;
  sequence: number;
  localDate: string;
  timezone: string;
  openedAt: string;
  closedAt: string | null;
  multiplierHalves: MultiplierHalves;
  lastSeenAt: string;
}

export interface QuestSlot {
  taskDayId: string;
  slotKey: string;
  kind: SlotKind;
  title: string;
  baseXp: number;
  status: 'open' | 'completed';
  resolution: CoreResolution | null;
  completedAt: string | null;
  version: number;
  /** Daily core only: the workout that completed it (null for recovery/self-report). */
  workoutSessionId: string | null;
}

export interface DailyCheckin {
  taskDayId: string;
  sleepHours: number | null;
  energy: number;
  fatigue: number;
  soreness: number;
  jointPain: TriState;
  illness: TriState;
  recordedAt: string;
}

export type ScopeKind = 'day' | 'week';

export interface LedgerEntry {
  id: string;
  profileId: string;
  scopeKind: ScopeKind;
  scopeId: string;
  slotKey: string;
  baseXp: number;
  multiplierHalves: MultiplierHalves;
  awardedXp: number;
  completedAt: string;
}

export interface TrainingProfile extends TrainingProfileFacts {
  profileId: string;
  /** Facts are only stored after the user confirms them. */
  confirmedAt: string;
}

/** Immutable once written; edits create a child version (audit trail). */
export interface PlanVersion {
  id: string;
  parentId: string | null;
  sequence: number;
  source: 'generated' | 'user-edit';
  /** Machine-readable change summary (JSON of ProgramChange[] or a generation note). */
  reason: string;
  createdAt: string;
  acceptedAt: string;
  program: Program;
  /** M2: set when this version applies an accepted progression proposal. */
  proposalId: string | null;
}

export type WorkoutStatus = 'in-progress' | 'finished' | 'abandoned';

export interface WorkoutSession {
  id: string;
  /** Task day on which the session was started; its daily core is the only reward it can complete. */
  taskDayId: string;
  scheduleSlotId: string | null;
  planVersionId: string;
  programDayId: string;
  title: string;
  /** Prescription snapshot at start; later plan edits do not rewrite it. */
  exercises: PrescribedExercise[];
  startedAt: string;
  finishedAt: string | null;
  status: WorkoutStatus;
  version: number;
  /** M2 rest timer: start timestamp + chosen duration; remaining time is derived from the clock. */
  restStartedAt: string | null;
  restDurationS: number | null;
  /** M3: latest clock reading seen while resting (high-water mark). */
  restLastSeenAt: string | null;
  /** M3: a backwards clock change was seen; elapsed rest time is unknown. */
  restUncertain: boolean;
}

export interface SetLog {
  id: string;
  sessionId: string;
  exerciseId: string;
  kind: SetKind;
  /** Order of entry within the session. */
  position: number;
  reps: number;
  load: number;
  unit: LoadUnit;
  loadConvention: LoadConvention;
  rir: number | null;
  loggedAt: string;
  updatedAt: string;
}

/** M2: one persisted Monday-based week. Boundaries, timezone and multiplier are captured at open. */
export interface WeeklyCycle {
  id: string;
  sequence: number;
  weekStart: string;
  weekEnd: string;
  timezone: string;
  openedAt: string;
  closedAt: string | null;
  multiplierHalves: MultiplierHalves;
}

export interface WeeklySummary {
  planned: number;
  done: number;
  missed: number;
  workSets: number;
  checkins: number;
  recoveryDays: number;
}

export interface WeeklyReview {
  weeklyCycleId: string;
  completedAt: string;
  summary: WeeklySummary;
  proposalIds: string[];
}

export type ProposalStatus = 'pending' | 'accepted' | 'declined' | 'stale';

/** Audit record of a deterministic progression proposal and the user's decision. */
export interface ProgressionProposal {
  id: string;
  weeklyCycleId: string;
  exerciseId: string;
  /** Plan version the proposal was computed against. */
  planVersionId: string;
  evidenceKey: string;
  evidenceSessionIds: string[];
  before: LoadPrescription;
  after: LoadPrescription;
  increment: { key: IncrementKey; unit: LoadUnit; value: number };
  percentHundredths: number;
  status: ProposalStatus;
  createdAt: string;
  decidedAt: string | null;
  /** Plan version created on acceptance. */
  resultPlanVersionId: string | null;
}

export interface EquipmentIncrement {
  key: IncrementKey;
  unit: LoadUnit;
  value: number;
  confirmedAt: string;
}

/** M3: optional dated body measurement. No photos, no appearance scores. */
export type MeasurementType = 'body-weight' | 'waist' | 'chest' | 'hip' | 'arm' | 'thigh' | 'neck' | 'shoulders' | 'forearm' | 'calf';
export type MeasurementUnit = 'kg' | 'lb' | 'cm' | 'in';
export interface Measurement {
  id: string;
  type: MeasurementType;
  value: number;
  unit: MeasurementUnit;
  /** Local date the user measured on (YYYY-MM-DD). */
  measuredOn: string;
  recordedAt: string;
  /** Always null for rows written now (deletion removes the row); kept for the stored shape. */
  deletedAt: string | null;
}

/** Koç (rules-only coach) preferences and its monotonic training tier. */
export interface CoachSettings {
  /** Local date the coach PPL plan was accepted (mesocycle start); null = no coach plan. */
  pplStartedOn: string | null;
  /** Optional hormone/PED use declaration; never required. Enables risk cards + lab calendar. */
  declaredUse: DeclaredUse;
  /** Next lab date the user's doctor set. */
  nextLabDue: string | null;
  /** Legal supplements the user chose to track (evidence table ids). */
  supplements: SupplementId[];
  /** Highest Antrenman Kademesi reached (1..6). Never goes down. */
  tierReached: number;
  tierReachedOn: string | null;
}

export const DEFAULT_COACH: CoachSettings = {
  pplStartedOn: null,
  declaredUse: 'none',
  nextLabDue: null,
  supplements: [],
  tierReached: 1,
  tierReachedOn: null,
};

/**
 * Fotoğraf günlüğü: metadata only. The image file lives in app storage on the
 * device (PhotoFiles); it is never part of a backup and never analysed.
 */
export type PhotoPose = 'front' | 'side' | 'back' | 'other';
export interface ProgressPhoto {
  id: string;
  takenOn: string;
  pose: PhotoPose;
  recordedAt: string;
}

/** Beslenme: free-text meal with optional macros, stored on the device only. */
export interface Meal {
  id: string;
  localDate: string;
  name: string;
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  recordedAt: string;
}

/** User-owned nutrition targets (estimate or typed). Null until the user sets them. */
export interface NutritionSettings {
  goal: NutritionGoal | null;
  targets: NutritionTargets | null;
}

export const DEFAULT_NUTRITION: NutritionSettings = { goal: null, targets: null };

/** Game presentation preferences (PRODUCT: streak presentation can be turned off). */
export interface GameSettings {
  showStreaks: boolean;
}

export const DEFAULT_GAME: GameSettings = { showStreaks: true };

/** Rest timer preferences. Durations are user choices, never a prescription. */
export interface RestSettings {
  /** Local notification when the rest ends (asks permission when turned on). */
  notify: boolean;
  /** Start the rest timer after each logged work set. */
  autoStart: boolean;
  /** One of REST_PRESETS_S. */
  seconds: number;
}

export const DEFAULT_REST: RestSettings = { notify: false, autoStart: false, seconds: 90 };

/** M3: local preferences. Reminders and speech are off until the user turns them on. */
export interface AppSettings {
  speechEnabled: boolean;
  reminders: { enabled: boolean; times: string[]; weeklyReview: boolean };
  coach: CoachSettings;
  nutrition: NutritionSettings;
  game: GameSettings;
  rest: RestSettings;
}

export const DEFAULT_SETTINGS: AppSettings = {
  speechEnabled: true,
  reminders: { enabled: false, times: [], weeklyReview: false },
  coach: DEFAULT_COACH,
  nutrition: DEFAULT_NUTRITION,
  game: DEFAULT_GAME,
  rest: DEFAULT_REST,
};

/**
 * Fills settings keys added after a record was written (older rows/documents
 * lack them) with their defaults. Always returns fresh objects: defaults are
 * never shared by reference.
 */
export function normalizeSettings(raw: Partial<AppSettings> | null | undefined): AppSettings {
  const d = structuredClone(DEFAULT_SETTINGS);
  if (!raw) return d;
  const r = structuredClone(raw);
  return {
    ...d,
    ...r,
    coach: { ...d.coach, ...(r.coach ?? {}) },
    nutrition: { ...d.nutrition, ...(r.nutrition ?? {}) },
    game: { ...d.game, ...(r.game ?? {}) },
    rest: { ...d.rest, ...(r.rest ?? {}) },
    reminders: { ...d.reminders, ...(r.reminders ?? {}) },
  };
}

/** Every persisted record, as exported/restored by the backup feature. */
export interface BackupData {
  profile: Profile | null;
  taskDays: TaskDay[];
  slots: QuestSlot[];
  checkins: DailyCheckin[];
  ledger: LedgerEntry[];
  trainingProfile: TrainingProfile | null;
  plans: PlanVersion[];
  moves: ScheduleMove[];
  sessions: WorkoutSession[];
  sets: SetLog[];
  weeklyCycles: WeeklyCycle[];
  weeklyReviews: WeeklyReview[];
  proposals: ProgressionProposal[];
  increments: EquipmentIncrement[];
  measurements: Measurement[];
  meals: Meal[];
  /** Koç: lab values / home blood pressure typed by the user. */
  healthMarkers: HealthMarker[];
  settings: AppSettings;
}

/** Primitive operations available inside one atomic transaction. */
export interface StoreTx {
  getProfile(): Promise<Profile | null>;
  putProfile(profile: Profile): Promise<void>;

  getLatestTaskDay(): Promise<TaskDay | null>;
  getTaskDay(id: string): Promise<TaskDay | null>;
  insertTaskDay(day: TaskDay): Promise<void>;
  updateTaskDay(day: TaskDay): Promise<void>;
  listTaskDays(limit: number): Promise<TaskDay[]>;

  listSlots(taskDayId: string): Promise<QuestSlot[]>;
  getSlot(taskDayId: string, slotKey: string): Promise<QuestSlot | null>;
  insertSlot(slot: QuestSlot): Promise<void>;
  updateSlot(slot: QuestSlot): Promise<void>;

  getCheckin(taskDayId: string): Promise<DailyCheckin | null>;
  putCheckin(checkin: DailyCheckin): Promise<void>;

  getTrainingProfile(): Promise<TrainingProfile | null>;
  putTrainingProfile(tp: TrainingProfile): Promise<void>;

  getLatestPlan(): Promise<PlanVersion | null>;
  getPlan(id: string): Promise<PlanVersion | null>;
  insertPlan(plan: PlanVersion): Promise<void>;
  listPlans(limit: number): Promise<PlanVersion[]>;

  listMoves(weekStart: string): Promise<ScheduleMove[]>;
  putMove(move: ScheduleMove): Promise<void>;

  getActiveSession(): Promise<WorkoutSession | null>;
  getSession(id: string): Promise<WorkoutSession | null>;
  insertSession(s: WorkoutSession): Promise<void>;
  updateSession(s: WorkoutSession): Promise<void>;
  /** Sessions whose schedule slot belongs to the given week. */
  listSessionsForWeek(weekStart: string): Promise<WorkoutSession[]>;
  /** Sets (or clears with null) the rest timer fields of a session. */
  setRestTimer(
    sessionId: string,
    rest: { startedAt: string; durationS: number; lastSeenAt: string | null; uncertain: boolean } | null,
  ): Promise<void>;
  /** Finished sessions, newest first (M3 progress view). */
  listFinishedSessions(limit: number): Promise<WorkoutSession[]>;
  /** All sets of the given sessions. */
  listSetsForSessions(sessionIds: string[]): Promise<SetLog[]>;

  listMeasurements(): Promise<Measurement[]>;
  insertMeasurement(m: Measurement): Promise<void>;
  /** Removes a measurement for good (no tombstone: the value must not linger or be exported). */
  deleteMeasurement(id: string): Promise<void>;
  listHealthMarkers(): Promise<HealthMarker[]>;
  insertHealthMarker(m: HealthMarker): Promise<void>;
  /** Hard delete, like measurements. */
  deleteHealthMarker(id: string): Promise<void>;
  /** Photo journal metadata. Not part of dumpAll/replaceAll (never in a backup). */
  listPhotos(): Promise<ProgressPhoto[]>;
  insertPhoto(p: ProgressPhoto): Promise<void>;
  deletePhoto(id: string): Promise<void>;
  deleteAllPhotos(): Promise<void>;
  listMeals(fromDate: string, toDate: string): Promise<Meal[]>;
  getMeal(id: string): Promise<Meal | null>;
  insertMeal(m: Meal): Promise<void>;
  /** Hard delete, like measurements. */
  deleteMeal(id: string): Promise<void>;
  getSettings(): Promise<AppSettings>;
  putSettings(s: AppSettings): Promise<void>;

  /** Reads every record (backup export). */
  dumpAll(): Promise<BackupData>;
  /** Replaces ALL local records with `data` inside this transaction (restore / delete all). */
  replaceAll(data: BackupData): Promise<void>;
  listRecentSessions(limit: number): Promise<WorkoutSession[]>;

  listSets(sessionId: string): Promise<SetLog[]>;
  getSet(id: string): Promise<SetLog | null>;
  insertSet(set: SetLog): Promise<void>;
  updateSet(set: SetLog): Promise<void>;
  deleteSet(id: string): Promise<void>;
  /** Most recent sets of an exercise from finished sessions, newest first. */
  listFinishedSetsForExercise(exerciseId: string, limit: number): Promise<SetLog[]>;

  getLatestWeeklyCycle(): Promise<WeeklyCycle | null>;
  getWeeklyCycle(id: string): Promise<WeeklyCycle | null>;
  insertWeeklyCycle(c: WeeklyCycle): Promise<void>;
  closeWeeklyCycle(id: string, closedAt: string): Promise<void>;
  getWeeklyReview(weeklyCycleId: string): Promise<WeeklyReview | null>;
  /** Completed reviews, newest first (Koç adherence). */
  listWeeklyReviews(limit: number): Promise<WeeklyReview[]>;
  /** Inserts unless the cycle already has a review. Never overwrites. */
  insertWeeklyReview(r: WeeklyReview): Promise<'inserted' | 'conflict'>;

  getProposal(id: string): Promise<ProgressionProposal | null>;
  listProposals(limit: number): Promise<ProgressionProposal[]>;
  /** Unique on (weeklyCycleId, exerciseId, evidenceKey); a duplicate is ignored. */
  insertProposal(p: ProgressionProposal): Promise<'inserted' | 'conflict'>;
  updateProposal(p: ProgressionProposal): Promise<void>;

  listIncrements(): Promise<EquipmentIncrement[]>;
  putIncrement(i: EquipmentIncrement): Promise<void>;

  /** Inserts unless the logical reward key exists. Never overwrites. */
  insertLedger(entry: LedgerEntry): Promise<'inserted' | 'conflict'>;
  findLedger(profileId: string, scopeKind: ScopeKind, scopeId: string, slotKey: string): Promise<LedgerEntry | null>;
  listLedger(limit: number): Promise<LedgerEntry[]>;
  totalXp(profileId: string): Promise<number>;
}

export interface AvciRepository {
  /** Human-readable storage kind, shown in settings for transparency. */
  readonly kind: string;
  /** Runs `fn` atomically: either every write commits or none does. */
  transaction<T>(fn: (tx: StoreTx) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  /**
   * After a delete: best effort to remove leftovers of deleted rows from the
   * storage file itself (SQLite free pages / WAL). Resolves false when the
   * storage cannot guarantee it (e.g. the browser's IndexedDB internals).
   */
  purgeDeleted(): Promise<boolean>;
}
