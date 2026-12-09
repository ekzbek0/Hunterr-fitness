/**
 * Koç "Güvenlik Kapısı": combines today's check-in rule outcome
 * (training/readiness.ts) with the health-marker evaluation. Only ever makes
 * training safer: it can freeze load increases, raise the RIR floor or pause
 * structured training, never increase anything. Pure.
 */
import type { CoreSuggestion, ReasonCode } from '@/domain/training/readiness';

import type { HealthEvaluation, HealthFlagCode, HealthLevel } from './health';

export interface CoachSafety {
  level: HealthLevel;
  /** follow-plan | reduce (yellow: RIR floor, no maximal/Valsalva lifts) | recovery-offered | pause-training. */
  mode: 'follow-plan' | 'reduce' | 'recovery-offered' | 'pause-training';
  freezeLoadIncrease: boolean;
  /** Minimum reps-in-reserve for every set; null = the plan's own targets. */
  rirFloor: number | null;
  checkinMissing: boolean;
  readinessReasons: ReasonCode[];
  healthFlags: HealthFlagCode[];
}

export function coachSafety(checkin: CoreSuggestion | null, health: HealthEvaluation): CoachSafety {
  const base = {
    checkinMissing: checkin === null,
    readinessReasons: checkin?.reasons ?? [],
    healthFlags: health.flags.map((f) => f.code),
  };
  if (health.level === 'red' || checkin?.mode === 'pause-training') {
    return { ...base, level: 'red', mode: 'pause-training', freezeLoadIncrease: true, rirFloor: null };
  }
  if (health.level === 'yellow') {
    return {
      ...base,
      level: 'yellow',
      mode: checkin?.mode === 'recovery-offered' ? 'recovery-offered' : 'reduce',
      freezeLoadIncrease: true,
      rirFloor: 3,
    };
  }
  return {
    ...base,
    level: 'green',
    mode: checkin?.mode ?? 'follow-plan',
    // Rule 3: missing check-in answers never approve a load increase.
    freezeLoadIncrease: checkin === null || checkin.freezeLoadIncrease,
    rirFloor: null,
  };
}
