/**
 * Haftalık meydan okuma: one adherence-based goal per Monday week, chosen
 * deterministically. Never an exercise quota (TRAINING_RULES: no forced daily
 * challenge), never extra XP; completing it is cosmetic. Recovery counts.
 */
import { weekStartOf } from '@/domain/training/schedule';

export type ChallengeId = 'core-days' | 'checkins' | 'sleep' | 'warmups' | 'weekly-review' | 'protein';

export interface ChallengeDef {
  id: ChallengeId;
  title: string;
  /** Fixed target; 'warmups' uses the week's finished sessions instead. */
  target: number;
}

export const CHALLENGES: readonly ChallengeDef[] = [
  { id: 'core-days', title: 'Bu hafta 5 gün ana görevi tamamla (antrenman ya da planlı toparlanma, ikisi de sayılır).', target: 5 },
  { id: 'checkins', title: 'Bu hafta 5 gün günlük kontrolü yap.', target: 5 },
  { id: 'sleep', title: 'Bu hafta 3 gece en az 7 saat uyku kaydet.', target: 3 },
  { id: 'warmups', title: 'Bu haftaki her antrenmanda en az bir ısınma seti kaydet.', target: 1 },
  { id: 'weekly-review', title: 'Haftalık değerlendirmeni yap.', target: 1 },
  { id: 'protein', title: 'Bu hafta 3 gün protein hedefine ulaş.', target: 3 },
];

export interface ChallengeWeekInput {
  coreDays: number;
  checkinDays: number;
  sleep7Days: number;
  /** Finished workouts this week. */
  sessions: number;
  sessionsWithWarmup: number;
  weeklyReviewDone: boolean;
  proteinDays: number;
  hasNutritionTargets: boolean;
}

function daysSinceEpoch(date: string): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);
}

export function challengeForWeek(anyDateInWeek: string, hasNutritionTargets: boolean): ChallengeDef {
  const list = CHALLENGES.filter((c) => c.id !== 'protein' || hasNutritionTargets);
  const weekIndex = Math.floor(daysSinceEpoch(weekStartOf(anyDateInWeek)) / 7);
  return list[((weekIndex % list.length) + list.length) % list.length];
}

export function challengeProgress(c: ChallengeDef, w: ChallengeWeekInput): { progress: number; target: number; done: boolean } {
  if (c.id === 'warmups') {
    const target = Math.max(1, w.sessions);
    const progress = w.sessions === 0 ? 0 : Math.min(w.sessionsWithWarmup, target);
    return { progress, target, done: w.sessions > 0 && w.sessionsWithWarmup >= w.sessions };
  }
  const raw =
    c.id === 'core-days'
      ? w.coreDays
      : c.id === 'checkins'
        ? w.checkinDays
        : c.id === 'sleep'
          ? w.sleep7Days
          : c.id === 'weekly-review'
            ? Number(w.weeklyReviewDone)
            : w.proteinDays;
  const progress = Math.min(raw, c.target);
  return { progress, target: c.target, done: progress >= c.target };
}
