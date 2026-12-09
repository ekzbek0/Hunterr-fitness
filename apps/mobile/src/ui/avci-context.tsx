import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { openRepository } from '@/data/open-repository';
import type { AvciRepository } from '@/data/types';
import { sweepBackupTemp } from '@/platform/backup-file';
import { createReminderScheduler } from '@/platform/reminder-scheduler';
import { AvciService, type CompletionResult, type TodaySnapshot } from '@/services/avci-service';
import { ReminderService, type ReminderSyncResult } from '@/services/reminder-service';
import { RestService } from '@/services/rest-service';

interface AvciContextValue {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  snapshot: TodaySnapshot | null;
  /** Increments after every reload so other screens (Antrenman) can re-read storage. */
  dataVersion: number;
  service: AvciService | null;
  /** The open repository, for M3 services (progress, backup) that build on the same storage. */
  repo: AvciRepository | null;
  /** M3 local reminders; reconciled after every reload (open, foreground, any change). */
  reminders: ReminderService | null;
  /** Rest timer with the optional rest-end notification (same device scheduler as reminders). */
  rest: RestService | null;
  /** Result of the latest reminder reconciliation, for an honest status line. */
  reminderSync: ReminderSyncResult | null;
  refresh(): Promise<void>;
  /** Runs a mutation, then reloads the snapshot from storage (never from React state). */
  act(fn: (s: AvciService) => Promise<CompletionResult | unknown>): Promise<CompletionResult | unknown>;
  retry(): void;
}

const Ctx = createContext<AvciContextValue | null>(null);

export function AvciProvider({ children }: { children: ReactNode }) {
  const [service, setService] = useState<AvciService | null>(null);
  const [repo, setRepo] = useState<AvciRepository | null>(null);
  const [reminders, setReminders] = useState<ReminderService | null>(null);
  const [reminderSync, setReminderSync] = useState<ReminderSyncResult | null>(null);
  const remindersRef = useRef<ReminderService | null>(null);
  const restRef = useRef<RestService | null>(null);
  const [rest, setRest] = useState<RestService | null>(null);
  const [snapshot, setSnapshot] = useState<TodaySnapshot | null>(null);
  const [status, setStatus] = useState<AvciContextValue['status']>('loading');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [dataVersion, setDataVersion] = useState(0);
  const serviceRef = useRef<AvciService | null>(null);
  const openRef = useRef<Promise<AvciRepository> | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Leftover backup copies (e.g. the app was killed while the share sheet was open) are removed at start.
        sweepBackupTemp();
        // The repository is opened once and reused by "Tekrar dene". It is published
        // BEFORE the first read, so that Ayarlar can still export a backup, restore one
        // or delete everything when the stored records cannot be read.
        // One shared open: an effect that re-runs while the first open is in flight reuses it
        // (expo-sqlite hands out the same native connection per path, so two queues must not exist).
        openRef.current ??= openRepository();
        const r = await openRef.current;
        const svc = serviceRef.current ?? new AvciService(r);
        serviceRef.current = svc;
        if (!remindersRef.current) {
          const scheduler = createReminderScheduler();
          remindersRef.current = new ReminderService(r, scheduler);
          restRef.current = new RestService(r, scheduler);
        }
        const rem = remindersRef.current;
        if (cancelled) return;
        setService(svc);
        setRepo(r);
        setReminders(rem);
        setRest(restRef.current);
        const snap = await svc.loadToday();
        if (cancelled) return;
        void rem.reconcile().then((res) => !cancelled && setReminderSync(res));
        setSnapshot(snap);
        setStatus('ready');
        setError(null);
      } catch (e) {
        if (cancelled) return;
        // A failed open is retried by "Tekrar dene"; a failed first read keeps the open repository.
        if (!serviceRef.current) openRef.current = null;
        setError(e instanceof Error ? e.message : String(e));
        setStatus('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const refresh = useCallback(async () => {
    const svc = serviceRef.current;
    if (!svc) return;
    try {
      setSnapshot(await svc.loadToday());
      setDataVersion((n) => n + 1);
      setError(null);
      // A restore or delete-all done from the error screen makes the records readable again.
      setStatus((st) => (st === 'error' ? 'ready' : st));
      // Time, program, move or day changes all pass through here; reconciling is idempotent.
      const rem = remindersRef.current;
      if (rem) void rem.reconcile().then(setReminderSync);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  // Day rollover is decided on open and on every return to foreground.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const act = useCallback(
    async (fn: (s: AvciService) => Promise<CompletionResult | unknown>) => {
      const svc = serviceRef.current;
      if (!svc) throw new Error('Veri deposu hazır değil');
      try {
        return await fn(svc);
      } finally {
        await refresh();
      }
    },
    [refresh],
  );

  const value = useMemo<AvciContextValue>(
    () => ({ status, error, snapshot, dataVersion, service, repo, reminders, rest, reminderSync, refresh, act, retry: () => {
        setStatus('loading');
        setAttempt((n) => n + 1);
      } }),
    [status, error, snapshot, dataVersion, service, repo, reminders, rest, reminderSync, refresh, act],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAvci(): AvciContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAvci must be used inside AvciProvider');
  return v;
}
