/**
 * Oyun kartları: this week's challenge + boss + streak (Bugün) and the tier
 * badge + achievements (Karakter). Cosmetic only: no XP, no consequences.
 */
import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { tierName } from '@/domain/coach/tier';
import { GameService, type GameSnapshot } from '@/services/game-service';
import { useAvci } from '@/ui/avci-context';
import { Card, T, ToggleChip, XpBar } from '@/ui/components';
import { C, S } from '@/ui/theme';

function useGame(): { game: GameSnapshot | null; tier: number; error: boolean } {
  const { repo, dataVersion } = useAvci();
  const service = useMemo(() => (repo ? new GameService(repo) : null), [repo]);
  const [state, setState] = useState<{ game: GameSnapshot | null; tier: number; error: boolean }>({ game: null, tier: 1, error: false });
  useEffect(() => {
    if (!service || !repo) return;
    let cancelled = false;
    Promise.all([service.load(), repo.transaction((tx) => tx.getSettings())])
      .then(([g, s]) => !cancelled && setState({ game: g.status === 'ok' ? g.value : null, tier: s.coach.tierReached, error: false }))
      .catch(() => !cancelled && setState((p) => ({ ...p, error: true })));
    return () => {
      cancelled = true;
    };
  }, [service, repo, dataVersion]);
  return state;
}

export function WeekQuestCard() {
  const { game, error } = useGame();
  if (error) {
    return (
      <Card>
        <Text style={T.muted}>Haftalık görev yüklenemedi; kayıtların etkilenmedi.</Text>
      </Card>
    );
  }
  if (!game) return null;
  const c = game.challenge;
  return (
    <Card accent={C.warning}>
      <Text style={T.h3}>Bu hafta</Text>
      {game.streak.visible && (
        <Text style={T.body} testID="streak">
          🔥 Seri: {game.streak.current} gün <Text style={T.muted}>(en iyi {game.streak.best})</Text>
        </Text>
      )}
      <View style={{ gap: S.xs }} testID="weekly-challenge">
        <Text style={T.body}>
          {c.done ? '✓ ' : ''}Meydan okuma: {c.title}
        </Text>
        <Text style={T.muted}>
          {c.progress}/{c.target}
          {c.done ? ' · tamamlandı' : ''}
        </Text>
        <XpBar fraction={c.target > 0 ? c.progress / c.target : 0} />
      </View>
      {game.boss && (
        <View style={{ gap: S.xs }} testID="boss-week">
          <Text style={T.body}>
            {game.boss.won ? '🏆 ' : '⚔️ '}Zirve haftası: {game.boss.name}
          </Text>
          <Text style={T.muted}>
            {game.boss.won
              ? 'Muhafız yenildi: planlı her günü tamamladın.'
              : `Planlı günleri tamamla (${game.boss.done}/${game.boss.target}). Toparlanma da sayılır; plan aynı, RIR 2’nin altına inme, ekstra set yok.`}
          </Text>
        </View>
      )}
      <Text style={T.muted}>Seri, meydan okuma ve muhafız yalnızca görünümdür: XP vermez, kaçırırsan borç ya da ceza yok.</Text>
    </Card>
  );
}

export function AchievementsCard() {
  const { game, tier, error } = useGame();
  if (error) {
    return (
      <Card>
        <Text style={T.muted}>Başarımlar yüklenemedi. Ekranı yeniden açmayı dene.</Text>
      </Card>
    );
  }
  if (!game) return null;
  const list = game.achievements;
  const unlocked = list.filter((a) => a.unlocked).length;
  return (
    <Card accent={C.warning}>
      <Text style={T.h3}>Antrenman kademesi</Text>
      <Text style={T.body} testID="tier-badge">
        K{tier} · {tierName(tier)}
      </Text>
      <Text style={T.muted}>Kademe XP ile değil performans testi, düzen ve güvenlik ile açılır; hiç düşmez. Ayrıntılar Koç ekranında.</Text>
      <Text style={T.h3}>
        Başarımlar ({unlocked}/{list.length})
      </Text>
      <View style={{ gap: S.sm }} accessibilityRole="list">
        {list.map((a) => (
          <View
            key={a.id}
            testID="achievement-row"
            accessible
            accessibilityLabel={`${a.name}: ${a.description} ${a.unlocked ? 'Açıldı' : 'Kilitli'}`}
            style={[T.row, { justifyContent: 'space-between' }]}>
            <Text style={[T.body, { flex: 1, minWidth: 160, opacity: a.unlocked ? 1 : 0.6 }]}>
              {a.unlocked ? '★ ' : '☆ '}
              {a.name}
              <Text style={T.muted}> · {a.description}</Text>
            </Text>
            <Text style={[T.muted, { color: a.unlocked ? C.success : C.textMuted, fontWeight: '600' }]}>{a.unlocked ? 'Açıldı' : 'Kilitli'}</Text>
          </View>
        ))}
      </View>
    </Card>
  );
}

/** Ayarlar: streak presentation on/off (PRODUCT.md). Hiding changes nothing else. */
export function StreakSettings() {
  const { snapshot, repo, refresh } = useAvci();
  const service = useMemo(() => (repo ? new GameService(repo) : null), [repo]);
  const shown = snapshot?.settings.game.showStreaks ?? true;
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <Text style={T.h3}>Seri gösterimi</Text>
      <Text style={T.muted}>
        Seri sayacı bazı kişileri motive eder, bazılarına baskı yapar. Kapatırsan seri ve seri başarımları gizlenir; XP, görevler ve kayıtlar aynı kalır.
      </Text>
      <ToggleChip
        label={shown ? 'Seri gösteriliyor' : 'Seri gizli'}
        selected={shown}
        onPress={async () => {
          if (!service || busy) return;
          setBusy(true);
          try {
            await service.setShowStreaks(!shown);
          } finally {
            setBusy(false);
            await refresh();
          }
        }}
      />
    </Card>
  );
}
