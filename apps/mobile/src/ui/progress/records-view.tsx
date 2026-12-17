/** Gelişim: personal records (derived from logged work sets) and weekly work sets. */
import { Text, View } from 'react-native';

import type { ExerciseRecord, RecordEvent, WeekSets } from '@/domain/progress/records';
import { Card, T } from '@/ui/components';
import { exerciseName } from '@/ui/labels';
import { C } from '@/ui/theme';

import { DatedBarChart } from './dated-bar-chart';
import { seriesUnitLabel, shortDate } from './progress-labels';

const n = (v: number) => v.toLocaleString('tr-TR', { maximumFractionDigits: 2 });

export function recordText(e: Pick<RecordEvent, 'kind' | 'value' | 'reps' | 'unit' | 'previous'>): string {
  if (e.kind === 'best-reps') return `${e.value} tekrar (önceki ${e.previous})`;
  if (e.kind === 'top-load') return `${n(e.value)} ${e.unit} × ${e.reps} (önceki en ağır ${n(e.previous)} ${e.unit})`;
  return `${n(e.value)} ${e.unit} × ${e.reps} (bu yükte önceki ${e.previous} tekrar)`;
}

function bestText(r: ExerciseRecord): string {
  return r.metric === 'reps' ? `${r.value} tekrar` : `${n(r.value)} ${r.unit} × ${r.reps}`;
}

export function RecordsSection({ records, recent, recentDays }: { records: ExerciseRecord[]; recent: RecordEvent[]; recentDays: number }) {
  return (
    <Card accent={C.warning}>
      <Text style={T.h3}>Kişisel rekorlar</Text>
      <Text style={T.muted}>
        Kayıtlı çalışma setlerinden hesaplanır (ısınma setleri sayılmaz, kg ve lb ayrı tutulur, 1RM tahmini yok). Rekor kovalamak için yük artışı
        yapma: artışlar yine haftalık değerlendirme önerisiyle gelir.
      </Text>
      <Text style={T.label}>Son {recentDays} gün</Text>
      {recent.length === 0 && <Text style={T.muted}>Bu dönemde yeni rekor yok. İlk antrenman her hareket için başlangıç noktasıdır.</Text>}
      {recent.map((e, i) => (
        <Text key={`${e.seriesKey}-${e.date}-${i}`} style={T.body} testID="record-event">
          🏆 {exerciseName(e.exerciseId)} · {shortDate(e.date)}: {recordText(e)}
        </Text>
      ))}
      {records.length > 0 && <Text style={T.label}>En iyiler</Text>}
      {records.map((r) => (
        <View key={r.seriesKey} style={[T.row, { justifyContent: 'space-between' }]}>
          <Text style={[T.body, { flex: 1, minWidth: 150 }]}>
            {exerciseName(r.exerciseId)}
            <Text style={T.muted}> · {seriesUnitLabel(r)}</Text>
          </Text>
          <Text style={T.body}>
            {bestText(r)} <Text style={T.muted}>({shortDate(r.date)})</Text>
          </Text>
        </View>
      ))}
    </Card>
  );
}

export function WeeklySetsSection({ weeks }: { weeks: WeekSets[] }) {
  const total = weeks.reduce((s, w) => s + w.workSets, 0);
  return (
    <Card>
      <Text style={T.h3}>Haftalık çalışma setleri</Text>
      <Text style={T.muted}>Bitirilen antrenmanlardaki çalışma setleri (Pazartesi başlayan haftalar). Daha fazla set daha iyi demek değildir; planına uy.</Text>
      {total === 0 ? (
        <Text style={T.muted}>Henüz bitirilmiş antrenman yok.</Text>
      ) : (
        <DatedBarChart
          testID="weekly-sets-chart"
          bars={weeks.map((w) => ({ date: w.weekStart, value: w.workSets, valueLabel: String(w.workSets) }))}
          a11yLabel={`Son ${weeks.length} hafta çalışma setleri: ${weeks.map((w) => `${shortDate(w.weekStart)} haftası ${w.workSets}`).join(', ')}`}
          color={C.violet}
        />
      )}
    </Card>
  );
}
