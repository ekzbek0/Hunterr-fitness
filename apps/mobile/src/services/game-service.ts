/**
 * Oyun katmanı: streak, weekly challenge, boss week and cosmetic achievements,
 * all derived from records the app already keeps. Read-only except the
 * streak-visibility preference. Never writes XP, never changes a plan.
 */
import type { AvciRepository, GameSettings, StoreTx } from '@/data/types';
import { achievementsFor, type Achievement } from '@/domain/game/achievements';
import { bossForWeek, bossVictory, BOSS_MESOCYCLE_WEEK } from '@/domain/game/boss';
import { challengeForWeek, challengeProgress, type ChallengeId, type ChallengeWeekInput } from '@/domain/game/challenges';
import { SLOT_KEYS } from '@/domain/game/quests';
import { dayStreak } from '@/domain/game/streaks';
import { mesocycleWeek } from '@/domain/coach/mesocycle';
import { dailyTotals } from '@/domain/nutrition/meals';
import { recordEvents } from '@/domain/progress/records';
import { addDays, buildWeek, weekStartOf } from '@/domain/training/schedule';
import { AvciService, systemClock, type Clock } from '@/services/avci-service';
import { ProgressService } from '@/services/progress-service';

/** Task days considered for streaks and recovery counts. */
export const GAME_DAY_LIMIT = 400;

export interface GameSnapshot {
  today: string;
  streak: { current: number; best: number; visible: boolean };
  challenge: { id: ChallengeId; title: string; weekStart: string; progress: number; target: number; done: boolean };
  /** This week's boss, when the coach PPL plan is in its week 4. */
  boss: { name: string; weekStart: string; cycle: number; done: number; target: number; won: boolean } | null;
  bossWins: number;
  /** Cosmetic; streak achievements are left out while streaks are hidden. */
  achievements: Achievement[];
}

export type GameResult<T> = { status: 'ok'; value: T } | { status: 'rejected'; reason: string };

export class GameService {
  private readonly avci: AvciService;
  private readonly progress: ProgressService;

  constructor(
    private readonly repo: AvciRepository,
    private readonly clock: Clock = systemClock,
  ) {
    this.avci = new AvciService(repo, clock);
    this.progress = new ProgressService(repo, clock);
  }

  async load(): Promise<GameResult<GameSnapshot>> {
    const snap = await this.avci.loadToday();
    if (!snap.profile || !snap.today) return { status: 'rejected', reason: 'no-profile' };
    const today = snap.today.localDate;
    const progress = await this.progress.loadProgress();
    const recordCount = recordEvents(progress.series).length;
    const finishedDates = new Set(progress.history.map((h) => h.date));
    return this.repo.transaction(async (tx) => {
      const settings = await tx.getSettings();
      const days = await tx.listTaskDays(GAME_DAY_LIMIT);
      const coreByDate = new Map<string, string | null>();
      for (const d of days) {
        const core = await tx.getSlot(d.id, SLOT_KEYS.core);
        coreByDate.set(d.localDate, core?.status === 'completed' ? core.resolution : null);
      }
      const completed = new Set([...coreByDate].filter(([, r]) => r !== null).map(([date]) => date));
      const streak = dayStreak([...completed].map((localDate) => ({ localDate, positive: true })), today);
      const recoveryDays = [...coreByDate.values()].filter((r) => r === 'recovery' || r === 'illness-recovery').length;

      const weekStart = weekStartOf(today);
      const challenge = challengeForWeek(today, settings.nutrition.targets !== null);
      const input = await this.weekInput(tx, weekStart, today, days, completed, settings.nutrition.targets?.proteinG ?? null);
      const cp = challengeProgress(challenge, input);

      const plan = await tx.getLatestPlan();
      const start = settings.coach.pplStartedOn;
      const plannedDates = async (ws: string) =>
        plan ? buildWeek(plan.program, ws, await tx.listMoves(ws), await tx.listSessionsForWeek(ws), today).map((p) => p.date) : [];
      // A finished workout on a planned day also counts (its core may sit on another task day).
      const done = new Set([...completed, ...finishedDates]);
      const current = bossForWeek(start, today);
      const boss = current ? { ...current, ...bossVictory(await plannedDates(current.weekStart), done) } : null;
      let bossWins = 0;
      if (start) {
        for (let ws = weekStartOf(start); ws < weekStart; ws = addDays(ws, 7)) {
          if (mesocycleWeek(start, ws)?.week !== BOSS_MESOCYCLE_WEEK) continue;
          if (bossVictory(await plannedDates(ws), done).won) bossWins += 1;
        }
      }
      const reviews = (await tx.listWeeklyReviews(1000)).length;
      const visible = settings.game.showStreaks;
      const achievements = achievementsFor({
        recordCount,
        tierReached: settings.coach.tierReached,
        bestStreak: streak.best,
        recoveryDays,
        weeklyReviews: reviews,
        bossWins: bossWins + (boss?.won ? 1 : 0),
      }).filter((a) => visible || !a.id.startsWith('streak-'));
      return {
        status: 'ok',
        value: {
          today,
          streak: { ...streak, visible },
          challenge: { id: challenge.id, title: challenge.title, weekStart, ...cp },
          boss,
          bossWins: bossWins + (boss?.won ? 1 : 0),
          achievements,
        },
      };
    });
  }

  async setShowStreaks(show: boolean): Promise<GameResult<GameSettings>> {
    if (typeof show !== 'boolean') return { status: 'rejected', reason: 'invalid' };
    return this.repo.transaction(async (tx) => {
      const s = await tx.getSettings();
      const game = { ...s.game, showStreaks: show };
      await tx.putSettings({ ...s, game });
      return { status: 'ok', value: game };
    });
  }

  private async weekInput(
    tx: StoreTx,
    weekStart: string,
    today: string,
    days: { id: string; localDate: string }[],
    completed: Set<string>,
    proteinTarget: number | null,
  ): Promise<ChallengeWeekInput> {
    const weekEnd = addDays(weekStart, 6);
    const inWeek = days.filter((d) => d.localDate >= weekStart && d.localDate <= weekEnd && d.localDate <= today);
    let checkinDays = 0;
    let sleep7Days = 0;
    for (const d of inWeek) {
      const c = await tx.getCheckin(d.id);
      if (!c) continue;
      checkinDays += 1;
      if (c.sleepHours !== null && c.sleepHours >= 7) sleep7Days += 1;
    }
    const sessions = (await tx.listSessionsForWeek(weekStart)).filter((s) => s.status === 'finished');
    let sessionsWithWarmup = 0;
    for (const s of sessions) if ((await tx.listSets(s.id)).some((x) => x.kind === 'warmup')) sessionsWithWarmup += 1;
    const cycle = await tx.getLatestWeeklyCycle();
    const weeklyReviewDone = cycle !== null && cycle.weekStart === weekStart && (await tx.getWeeklyReview(cycle.id)) !== null;
    let proteinDays = 0;
    if (proteinTarget !== null) {
      const meals = await tx.listMeals(weekStart, weekEnd);
      for (const d of inWeek) if (dailyTotals(meals, d.localDate).proteinG >= proteinTarget) proteinDays += 1;
    }
    return {
      coreDays: inWeek.filter((d) => completed.has(d.localDate)).length,
      checkinDays,
      sleep7Days,
      sessions: sessions.length,
      sessionsWithWarmup,
      weeklyReviewDone,
      proteinDays,
      hasNutritionTargets: proteinTarget !== null,
    };
  }
}
