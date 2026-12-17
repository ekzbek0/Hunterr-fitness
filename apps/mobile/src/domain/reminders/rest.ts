/**
 * Dinlenme bitti bildirimi (pure). One pending notification per workout
 * session, id `avcirest-<sessionId>`: outside REMINDER_ID_PREFIX so daily
 * reminder reconciliation never touches it. The text is generic (no workout,
 * load or health detail on the lock screen). Never scheduled for an uncertain
 * timer (clock moved backwards) or a timer that is already over.
 */
import type { ScheduledReminder } from '@/platform/reminder-types';

export const REST_ID_PREFIX = 'avcirest-';

export interface RestSessionLike {
  id: string;
  status: string;
  restStartedAt: string | null;
  restDurationS: number | null;
  restUncertain: boolean;
}

export const restNotificationId = (sessionId: string) => `${REST_ID_PREFIX}${sessionId}`;

export function restNotification(s: RestSessionLike, now: Date): ScheduledReminder | null {
  if (s.status !== 'in-progress' || !s.restStartedAt || s.restDurationS === null || s.restUncertain) return null;
  const end = Date.parse(s.restStartedAt) + s.restDurationS * 1000;
  if (!Number.isFinite(end) || end <= now.getTime()) return null;
  return {
    id: restNotificationId(s.id),
    fireAt: new Date(end).toISOString(),
    title: 'AVCI · Dinlenme bitti',
    body: 'Sıradaki sete hazır olduğunda devam et.',
  };
}
