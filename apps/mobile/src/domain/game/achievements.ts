/**
 * Başarımlar: cosmetic achievements derived from records the app already
 * keeps. They never grant XP, never change training load and are never lost
 * (no punishment, no streak debt). Pure and deterministic.
 */
export type AchievementCategory = 'records' | 'tier' | 'consistency' | 'boss';

export interface AchievementDef {
  id: string;
  name: string;
  description: string;
  category: AchievementCategory;
}

export interface AchievementInput {
  /** Personal-record events in the progress window. */
  recordCount: number;
  /** Highest training tier reached (1..6). */
  tierReached: number;
  /** Best day streak (training and recovery count the same). */
  bestStreak: number;
  /** Days completed as planned or illness recovery. */
  recoveryDays: number;
  weeklyReviews: number;
  bossWins: number;
}

interface Rule extends AchievementDef {
  unlocked: (i: AchievementInput) => boolean;
}

const RULES: readonly Rule[] = [
  { id: 'first-record', name: 'İlk Rekor', description: 'İlk kişisel rekorunu kır.', category: 'records', unlocked: (i) => i.recordCount >= 1 },
  { id: 'record-10', name: 'Rekor Avcısı', description: '10 kişisel rekor.', category: 'records', unlocked: (i) => i.recordCount >= 10 },
  { id: 'record-25', name: 'Rekor Ustası', description: '25 kişisel rekor.', category: 'records', unlocked: (i) => i.recordCount >= 25 },
  { id: 'first-recovery', name: 'Bilge Dinlenme', description: 'İlk planlı toparlanma gününü tamamla: dinlenmek de antrenmanın parçası.', category: 'consistency', unlocked: (i) => i.recoveryDays >= 1 },
  { id: 'streak-3', name: 'Üç Gün Ateşi', description: '3 gün üst üste ana görev (toparlanma da sayılır).', category: 'consistency', unlocked: (i) => i.bestStreak >= 3 },
  { id: 'streak-7', name: 'Haftanın Avcısı', description: '7 gün üst üste ana görev.', category: 'consistency', unlocked: (i) => i.bestStreak >= 7 },
  { id: 'streak-30', name: 'Ay Işığı Yemini', description: '30 gün üst üste ana görev.', category: 'consistency', unlocked: (i) => i.bestStreak >= 30 },
  { id: 'reviews-4', name: 'Dört Hafta Defteri', description: '4 haftalık değerlendirme yap.', category: 'consistency', unlocked: (i) => i.weeklyReviews >= 4 },
  { id: 'boss-1', name: 'Muhafız Yenen', description: 'Bir zirve haftasında planlı her günü tamamla.', category: 'boss', unlocked: (i) => i.bossWins >= 1 },
  { id: 'boss-3', name: 'Üç Muhafız', description: 'Üç zirve haftasını tamamla.', category: 'boss', unlocked: (i) => i.bossWins >= 3 },
  ...[2, 3, 4, 5, 6].map((t) => ({
    id: `tier-${t}`,
    name: `K${t} Nişanı`,
    description: `Antrenman kademesi K${t}’ye ulaş (performans testi + düzen + güvenlik).`,
    category: 'tier' as const,
    unlocked: (i: AchievementInput) => i.tierReached >= t,
  })),
];

export const ACHIEVEMENTS: readonly AchievementDef[] = RULES.map(({ unlocked: _u, ...d }) => d);

export interface Achievement extends AchievementDef {
  unlocked: boolean;
}

export function achievementsFor(input: AchievementInput): Achievement[] {
  return RULES.map(({ unlocked, ...d }) => ({ ...d, unlocked: unlocked(input) }));
}
