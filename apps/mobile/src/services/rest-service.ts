/**
 * Dinlenme: wraps the rest-timer calls of AvciService with the optional
 * rest-end notification and the optional auto-start after a logged work set.
 * The timer itself never depends on notifications: a denied permission or an
 * unsupported platform only means no banner. Durations are user choices.
 */
import type { AvciRepository, RestSettings, SetLog, WorkoutSession } from '@/data/types';
import { restNotification, restNotificationId } from '@/domain/reminders/rest';
import { REST_PRESETS_S } from '@/domain/training/rest';
import type { SetInput } from '@/domain/training/workout';
import type { ReminderPermission, ReminderScheduler } from '@/platform/reminder-types';
import { AvciService, systemClock, type Clock, type FinishResult, type TrainingResult } from '@/services/avci-service';

export type RestNotificationState = 'scheduled' | 'off' | 'unsupported' | 'denied' | 'error';

export class RestService {
  private readonly avci: AvciService;

  constructor(
    private readonly repo: AvciRepository,
    private readonly scheduler: ReminderScheduler,
    private readonly clock: Clock = systemClock,
  ) {
    this.avci = new AvciService(repo, clock);
  }

  async prefs(): Promise<RestSettings> {
    return (await this.repo.transaction((tx) => tx.getSettings())).rest;
  }

  /** Saves the preferences; turning notifications on asks for permission once (when undetermined). */
  async setPrefs(input: RestSettings): Promise<TrainingResult<RestSettings & { permission: ReminderPermission }>> {
    if (typeof input.notify !== 'boolean' || typeof input.autoStart !== 'boolean' || !(REST_PRESETS_S as readonly number[]).includes(input.seconds)) {
      return { status: 'rejected', reason: 'invalid' };
    }
    const rest: RestSettings = { notify: input.notify, autoStart: input.autoStart, seconds: input.seconds };
    await this.repo.transaction(async (tx) => {
      const s = await tx.getSettings();
      await tx.putSettings({ ...s, rest });
    });
    let permission: ReminderPermission = 'unsupported';
    if (this.scheduler.supported) {
      try {
        permission = await this.scheduler.permission();
        if (rest.notify && permission === 'undetermined') permission = await this.scheduler.requestPermission();
      } catch {
        permission = 'undetermined';
      }
    }
    return { status: 'ok', value: { ...rest, permission } };
  }

  async startRest(sessionId: string, seconds: number): Promise<TrainingResult<{ session: WorkoutSession; notification: RestNotificationState }>> {
    const r = await this.avci.startRest(sessionId, seconds);
    if (r.status !== 'ok') return r;
    return { status: 'ok', value: { session: r.value, notification: await this.sync(r.value) } };
  }

  async clearRest(sessionId: string): Promise<TrainingResult<null>> {
    const r = await this.avci.clearRest(sessionId);
    await this.cancel(sessionId);
    return r;
  }

  /** Logs a set; with auto-start on, a work set starts the rest timer with the chosen duration. */
  async logSet(
    sessionId: string,
    input: SetInput,
  ): Promise<TrainingResult<{ set: SetLog; rest: { session: WorkoutSession; notification: RestNotificationState } | null }>> {
    const r = await this.avci.logSet(sessionId, input);
    if (r.status !== 'ok') return r;
    const prefs = await this.prefs();
    if (!prefs.autoStart || r.value.kind !== 'work') return { status: 'ok', value: { set: r.value, rest: null } };
    const started = await this.startRest(sessionId, prefs.seconds);
    return { status: 'ok', value: { set: r.value, rest: started.status === 'ok' ? started.value : null } };
  }

  async finishWorkout(sessionId: string): Promise<TrainingResult<FinishResult>> {
    const r = await this.avci.finishWorkout(sessionId);
    if (r.status === 'ok') await this.cancel(sessionId);
    return r;
  }

  async abandonWorkout(sessionId: string): Promise<TrainingResult<WorkoutSession>> {
    const r = await this.avci.abandonWorkout(sessionId);
    if (r.status === 'ok') await this.cancel(sessionId);
    return r;
  }

  /** Keeps the device's pending rest notification equal to the session's timer. */
  async sync(session: WorkoutSession): Promise<RestNotificationState> {
    if (!this.scheduler.supported) return 'unsupported';
    try {
      await this.cancel(session.id);
      if (!(await this.prefs()).notify) return 'off';
      if ((await this.scheduler.permission()) !== 'granted') return 'denied';
      const n = restNotification(session, this.clock.now());
      if (!n) return 'off';
      await this.scheduler.schedule(n);
      return 'scheduled';
    } catch {
      return 'error';
    }
  }

  private async cancel(sessionId: string): Promise<void> {
    if (!this.scheduler.supported) return;
    await this.scheduler.cancel(restNotificationId(sessionId)).catch(() => undefined);
  }
}
