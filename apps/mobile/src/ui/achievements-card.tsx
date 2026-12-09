/** Karakter: training tier badge + cosmetic achievements (no XP, never lost). */
import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';

import { tierName } from '@/domain/coach/tier';
import type { Achievement } from '@/domain/game/achievements';
import { ProgressService } from '@/services/progress-service';
import { useAvci } from '@/ui/avci-context';
import { Card, T } from '@/ui/components';
import { C, S } from '@/ui/theme';

export function AchievementsCard() {
  const { repo, dataVersion } = useAvci();
  const service = useMemo(() => (repo ? new ProgressService(repo) : null), [repo]);
  const [state, setState] = useState<{ list: Achievement[]; tier: number } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!service || !repo) return;
    let cancelled = false;
    Promise.all([service.loadProgress(), repo.transaction((tx) => tx.getSettings())])
      .then(([p, s]) => {
        if (cancelled) return;
        setState({ list: p.achievements, tier: s.coach.tierReached });
        setError(false);
      })
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [service, repo, dataVersion]);

  if (error) {
    return (
      <Card>
        <Text style={T.muted}>Başarımlar yüklenemedi. Ekranı yeniden açmayı dene.</Text>
      </Card>
    );
  }
  if (!state) return null;
  const unlocked = state.list.filter((a) => a.unlocked).length;
  return (
    <Card accent={C.warning}>
      <Text style={T.h3}>Antrenman kademesi</Text>
      <Text style={T.body} testID="tier-badge">
        K{state.tier} · {tierName(state.tier)}
      </Text>
      <Text style={T.muted}>Kademe XP ile değil performans testi, düzen ve güvenlik ile açılır; hiç düşmez. Ayrıntılar Koç ekranında.</Text>
      <Text style={T.h3}>
        Başarımlar ({unlocked}/{state.list.length})
      </Text>
      <View style={{ gap: S.sm }} accessibilityRole="list">
        {state.list.map((a) => (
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
