/**
 * Başarımlar: cosmetic achievements derived from records the app already
 * keeps. They never grant XP, never change training load and are never lost
 * (no punishment, no streak debt). Pure and deterministic.
 */
export type AchievementCategory = 'records' | 'tier';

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
}

interface Rule extends AchievementDef {
  unlocked: (i: AchievementInput) => boolean;
}

const RULES: readonly Rule[] = [
  { id: 'first-record', name: 'İlk Rekor', description: 'İlk kişisel rekorunu kır.', category: 'records', unlocked: (i) => i.recordCount >= 1 },
  { id: 'record-10', name: 'Rekor Avcısı', description: '10 kişisel rekor.', category: 'records', unlocked: (i) => i.recordCount >= 10 },
  { id: 'record-25', name: 'Rekor Ustası', description: '25 kişisel rekor.', category: 'records', unlocked: (i) => i.recordCount >= 25 },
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
