import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import type { Meal } from '@/data/types';
import type { MealError } from '@/domain/nutrition/meals';
import { estimateTargets, kcalStatus, targetRange, type NutritionGoal, type NutritionTargets, type TargetError } from '@/domain/nutrition/targets';
import { parseDecimal } from '@/domain/training/workout';
import { NutritionService, RECENT_MEAL_DAYS, type NutritionSnapshot } from '@/services/nutrition-service';
import { useAvci } from '@/ui/avci-context';
import { Button, Card, Chip, Field, Screen, StorageGate, T, XpBar } from '@/ui/components';
import { C } from '@/ui/theme';

export default function NutritionScreen() {
  return (
    <StorageGate>
      <Nutrition />
    </StorageGate>
  );
}

const GOAL_LABELS: Record<NutritionGoal, string> = { bulk: 'Kas kazanımı', maintain: 'Koruma', cut: 'Yağ kaybı' };

const TARGET_ERRORS: Record<TargetError | 'goal', string> = {
  'kcal-floor': 'Günlük hedef 1200 kcal’nin altına inemez. Daha düşük bir hedef için bir diyetisyen veya hekimle konuş.',
  kcal: 'Kalori 1200–6000 arasında tam sayı olmalı.',
  protein: 'Protein 0–400 g arasında tam sayı olmalı.',
  carbs: 'Karbonhidrat 0–1000 g arasında tam sayı olmalı.',
  fat: 'Yağ 0–400 g arasında tam sayı olmalı.',
  'macro-sum': 'Makrolar kaloriyle uyuşmuyor (protein×4 + karbonhidrat×4 + yağ×9, en fazla %15 fark).',
  goal: 'Bir hedef seç.',
};

const MEAL_ERRORS: Record<MealError, string> = {
  name: 'Öğüne 1–60 karakterlik bir ad ver.',
  empty: 'En az bir değer gir (kalori veya makro).',
  kcal: 'Kalori 0–5000 arasında olmalı.',
  protein: 'Protein 0–300 g arasında olmalı.',
  carbs: 'Karbonhidrat 0–1000 g arasında olmalı.',
  fat: 'Yağ 0–400 g arasında olmalı.',
};

const fmt = (v: number) => v.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
const macroLine = (m: Pick<Meal, 'kcal' | 'proteinG' | 'carbsG' | 'fatG'>) =>
  [
    m.kcal !== null ? `${fmt(m.kcal)} kcal` : null,
    m.proteinG !== null ? `P ${fmt(m.proteinG)} g` : null,
    m.carbsG !== null ? `K ${fmt(m.carbsG)} g` : null,
    m.fatG !== null ? `Y ${fmt(m.fatG)} g` : null,
  ]
    .filter(Boolean)
    .join(' · ');

function Nutrition() {
  const { repo, dataVersion, refresh } = useAvci();
  const service = useMemo(() => (repo ? new NutritionService(repo) : null), [repo]);
  const [snap, setSnap] = useState<NutritionSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!service) return;
    let cancelled = false;
    service
      .load()
      .then((r) => {
        if (cancelled) return;
        if (r.status === 'ok') {
          setSnap(r.value);
          setError(null);
        } else setError('Önce Bugün ekranında profilini oluştur.');
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, [service, dataVersion, attempt]);

  const run = useCallback(
    async <R,>(fn: (s: NutritionService) => Promise<R>): Promise<R | null> => {
      if (!service || busyRef.current) return null;
      busyRef.current = true;
      setBusy(true);
      setMessage(null);
      try {
        return await fn(service);
      } catch (e) {
        setMessage(`İşlem kaydedilemedi: ${e instanceof Error ? e.message : String(e)}`);
        return null;
      } finally {
        busyRef.current = false;
        setBusy(false);
        await refresh();
      }
    },
    [service, refresh],
  );

  if (error) {
    return (
      <Screen title="Beslenme">
        <Card>
          <Text style={T.body}>{error}</Text>
          <Button label="Tekrar dene" onPress={() => setAttempt((a) => a + 1)} />
        </Card>
      </Screen>
    );
  }
  if (!snap) {
    return (
      <Screen title="Beslenme">
        <ActivityIndicator color={C.accent} accessibilityLabel="Beslenme yükleniyor" />
      </Screen>
    );
  }

  const mealDone = (r: { status: 'ok'; value: { habitCompleted: boolean } } | { status: 'rejected'; reason: string } | null, okText: string) => {
    if (!r) return false;
    if (r.status === 'rejected') {
      setMessage(MEAL_ERRORS[r.reason as MealError] ?? 'Öğün kaydedilemedi.');
      return false;
    }
    setMessage(r.value.habitCompleted ? `${okText} Protein hedefi tuttu: alışkanlık tamamlandı (+XP).` : okText);
    return true;
  };

  return (
    <Screen title="Beslenme">
      <Text style={T.muted}>
        Öğünlerini kendin yazarsın; veriler yalnız bu cihazda kalır. Kalori açığı veya kısıtlama XP kazandırmaz. Sadece “Protein hedefini tuttur”
        alışkanlığını seçtiysen, günün proteini hedefe ulaşınca o alışkanlık tamamlanır.
      </Text>
      {message && (
        <Text style={[T.body, { color: C.warning }]} accessibilityLiveRegion="polite" testID="nutrition-message">
          {message}
        </Text>
      )}
      <TodayCard snap={snap} />
      <MealForm
        busy={busy}
        onSave={async (input) => mealDone(await run((s) => s.addMeal(input)), 'Öğün kaydedildi.')}
      />
      {snap.recent.length > 0 && (
        <Card>
          <Text style={T.h3}>Tekrar ekle</Text>
          <Text style={T.muted}>Son {RECENT_MEAL_DAYS} günde yazdığın öğünlerden birini bugüne tek dokunuşla ekle.</Text>
          <View style={T.row}>
            {snap.recent.map((m) => (
              <Button
                key={m.id}
                label={`+ ${m.name}`}
                variant="secondary"
                disabled={busy}
                a11yLabel={`${m.name} öğününü bugüne tekrar ekle`}
                onPress={async () => void mealDone(await run((s) => s.repeatMeal(m.id)), `${m.name} eklendi.`)}
              />
            ))}
          </View>
        </Card>
      )}
      <Card>
        <Text style={T.h3}>Bugünkü öğünler</Text>
        {snap.meals.length === 0 && <Text style={T.muted}>Henüz öğün yok.</Text>}
        {snap.meals.map((m) => (
          <View key={m.id} style={[T.row, { justifyContent: 'space-between' }]}>
            <View style={{ flex: 1, minWidth: 160 }}>
              <Text style={T.body}>{m.name}</Text>
              <Text style={T.muted}>{macroLine(m)}</Text>
            </View>
            <Button
              label="Sil"
              variant="secondary"
              disabled={busy}
              a11yLabel={`${m.name} öğününü sil`}
              onPress={() => run((s) => s.deleteMeal(m.id))}
            />
          </View>
        ))}
      </Card>
      <TargetsCard snap={snap} busy={busy} onSave={async (goal, t) => {
        const r = await run((s) => s.setTargets(goal, t));
        if (r && r.status === 'rejected') setMessage(TARGET_ERRORS[r.reason as TargetError] ?? 'Hedef kaydedilemedi.');
        else if (r) setMessage('Hedefler kaydedildi.');
      }} onClear={() => run((s) => s.clearTargets())} />
    </Screen>
  );
}

function Progress({ label, value, target, unit }: { label: string; value: number; target: number; unit: string }) {
  return (
    <View style={{ gap: 4 }} accessibilityLabel={`${label}: ${fmt(value)} / ${fmt(target)} ${unit}`}>
      <Text style={T.body}>
        {label}: {fmt(value)} / {fmt(target)} {unit}
      </Text>
      <XpBar fraction={target > 0 ? value / target : 0} />
    </View>
  );
}

const KCAL_STATUS_TEXT = {
  empty: 'Henüz öğün yok.',
  below: 'Şimdilik aralığın altında; gün bitmedi.',
  in: 'Aralıktasın.',
  above: 'Bugün aralığın üstünde. Sorun değil: tek gün değil, haftalık ortalama önemli.',
} as const;

/** Calorie target as a range, neutral wording, never a warning colour. */
function KcalRangeNote({ total, kcal }: { total: number; kcal: number }) {
  const r = targetRange(kcal);
  return (
    <Text style={T.muted} testID="kcal-range">
      Hedef aralığı {fmt(r.low)}–{fmt(r.high)} kcal. {KCAL_STATUS_TEXT[kcalStatus(total, r)]}
    </Text>
  );
}

function TodayCard({ snap }: { snap: NutritionSnapshot }) {
  const t = snap.targets;
  return (
    <Card accent={C.success}>
      <Text style={T.h3}>Bugün</Text>
      {!t && (
        <Text style={T.muted} testID="nutrition-no-targets">
          Henüz hedef yok. Aşağıdan bir hedef belirle; öğünleri hedefsiz de yazabilirsin.
        </Text>
      )}
      {t ? (
        <>
          <Progress label="Protein" value={snap.totals.proteinG} target={t.proteinG} unit="g" />
          <Progress label="Kalori" value={snap.totals.kcal} target={t.kcal} unit="kcal" />
          <KcalRangeNote total={snap.totals.kcal} kcal={t.kcal} />
          <Text style={T.muted}>
            Karbonhidrat {fmt(snap.totals.carbsG)} / {t.carbsG} g · Yağ {fmt(snap.totals.fatG)} / {t.fatG} g
          </Text>
        </>
      ) : (
        <Text style={T.body}>{macroLine({ kcal: snap.totals.kcal, proteinG: snap.totals.proteinG, carbsG: snap.totals.carbsG, fatG: snap.totals.fatG })}</Text>
      )}
      {snap.proteinHabit ? (
        <Text style={[T.muted, snap.proteinHabit.completed && { color: C.success }]} testID="protein-habit">
          {snap.proteinHabit.completed ? '✓ Protein alışkanlığı bugün tamamlandı.' : 'Protein hedefine ulaşınca bugünkü protein alışkanlığın kendiliğinden tamamlanır.'}
        </Text>
      ) : (
        <Text style={T.muted}>Protein alışkanlığını XP’ye bağlamak istersen Ayarlar’dan “Protein hedefini tuttur” alışkanlığını seç (ertesi günden geçerli).</Text>
      )}
    </Card>
  );
}

function num(text: string): number | null | 'bad' {
  const v = parseDecimal(text);
  if (v === null) return null;
  return Number.isNaN(v) ? 'bad' : v;
}

function MealForm({ busy, onSave }: { busy: boolean; onSave: (m: { name: string; kcal: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null }) => Promise<boolean> }) {
  const [name, setName] = useState('');
  const [kcal, setKcal] = useState('');
  const [p, setP] = useState('');
  const [c, setC] = useState('');
  const [f, setF] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const save = async () => {
    const vals = [num(kcal), num(p), num(c), num(f)];
    if (vals.includes('bad')) {
      setErr('Sayıları 12 veya 12,5 biçiminde yaz.');
      return;
    }
    setErr(null);
    const [k, pp, cc, ff] = vals as (number | null)[];
    if (await onSave({ name, kcal: k, proteinG: pp, carbsG: cc, fatG: ff })) {
      setName('');
      setKcal('');
      setP('');
      setC('');
      setF('');
    }
  };
  return (
    <Card>
      <Text style={T.h3}>Öğün ekle</Text>
      <Field label="Ad" value={name} onChangeText={setName} placeholder="ör. Tavuk pilav" testID="meal-name" />
      <View style={T.row}>
        <Field label="Kalori" value={kcal} onChangeText={setKcal} numeric width={90} testID="meal-kcal" a11yLabel="Kalori (kcal)" />
        <Field label="Protein g" value={p} onChangeText={setP} numeric width={90} testID="meal-protein" />
        <Field label="Karb. g" value={c} onChangeText={setC} numeric width={90} testID="meal-carbs" a11yLabel="Karbonhidrat g" />
        <Field label="Yağ g" value={f} onChangeText={setF} numeric width={90} testID="meal-fat" />
      </View>
      {err && <Text style={[T.muted, { color: C.danger }]}>{err}</Text>}
      <Button label="Öğünü kaydet" disabled={busy} onPress={save} testID="meal-add" />
    </Card>
  );
}

function TargetsCard({
  snap,
  busy,
  onSave,
  onClear,
}: {
  snap: NutritionSnapshot;
  busy: boolean;
  onSave: (goal: NutritionGoal, t: NutritionTargets) => Promise<void>;
  onClear: () => void;
}) {
  const [goal, setGoal] = useState<NutritionGoal>(snap.goal ?? 'maintain');
  const init = snap.targets;
  const [kcal, setKcal] = useState(init ? String(init.kcal) : '');
  const [p, setP] = useState(init ? String(init.proteinG) : '');
  const [c, setC] = useState(init ? String(init.carbsG) : '');
  const [f, setF] = useState(init ? String(init.fatG) : '');
  const [err, setErr] = useState<string | null>(null);
  const fill = (t: NutritionTargets) => {
    setKcal(String(t.kcal));
    setP(String(t.proteinG));
    setC(String(t.carbsG));
    setF(String(t.fatG));
  };
  const save = () => {
    const vals = [kcal, p, c, f].map((x) => (/^\d+$/.test(x.trim()) ? Number(x.trim()) : Number.NaN));
    if (vals.some(Number.isNaN)) {
      setErr('Hedefleri tam sayı olarak yaz.');
      return;
    }
    setErr(null);
    void onSave(goal, { kcal: vals[0], proteinG: vals[1], carbsG: vals[2], fatG: vals[3] });
  };
  return (
    <Card>
      <Text style={T.h3}>Günlük hedefler</Text>
      <Text style={T.muted}>
        Tahmin bir başlangıç noktasıdır, reçete değildir: koruma ≈ kilo × 33 kcal, kas kazanımı ×1,1, yağ kaybı ×0,8; protein 2,0 g/kg (yağ kaybında
        2,2). Günlük hedef 1200 kcal’nin altına inmez. Sağlık sorunun, gebeliğin veya yeme bozukluğu geçmişin varsa hedefleri bir uzmanla belirle.
      </Text>
      <View style={T.row} accessibilityRole="radiogroup">
        {(Object.keys(GOAL_LABELS) as NutritionGoal[]).map((g) => (
          <Chip key={g} label={GOAL_LABELS[g]} selected={goal === g} onPress={() => setGoal(g)} />
        ))}
      </View>
      {snap.estimate ? (
        <Button
          label={`Tahmini doldur (${fmt(snap.estimate.weightKg)} kg)`}
          variant="secondary"
          testID="targets-estimate"
          onPress={() => fill(estimateTargets(snap.estimate!.weightKg, goal))}
        />
      ) : (
        <Text style={T.muted}>Tahmin için Gelişim ekranına kg cinsinden bir vücut ağırlığı ölçümü ekle (lb otomatik çevrilmez).</Text>
      )}
      <View style={T.row}>
        <Field label="Kalori" value={kcal} onChangeText={setKcal} numeric width={90} testID="target-kcal" a11yLabel="Hedef kalori (kcal)" />
        <Field label="Protein g" value={p} onChangeText={setP} numeric width={90} testID="target-protein" a11yLabel="Hedef protein g" />
        <Field label="Karb. g" value={c} onChangeText={setC} numeric width={90} testID="target-carbs" a11yLabel="Hedef karbonhidrat g" />
        <Field label="Yağ g" value={f} onChangeText={setF} numeric width={90} testID="target-fat" a11yLabel="Hedef yağ g" />
      </View>
      {err && <Text style={[T.muted, { color: C.danger }]}>{err}</Text>}
      <View style={T.row}>
        <Button label="Hedefleri kaydet" disabled={busy} onPress={save} testID="targets-save" />
        {snap.targets && <Button label="Hedefleri kaldır" variant="secondary" disabled={busy} onPress={onClear} />}
      </View>
    </Card>
  );
}
