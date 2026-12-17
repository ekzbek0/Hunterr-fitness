import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';

import { HEALTH_MARKER_TYPES, MARKER_UNITS, type DeclaredUse, type HealthMarkerType } from '@/domain/coach/health';
import type { PplSubstitution } from '@/domain/coach/ppl';
import { COMMON_RISK_CARD, LAB_CHECKLIST, RISK_CARDS, type RiskCard } from '@/domain/coach/risk-cards';
import { SUPPLEMENTS, type SupplementId } from '@/domain/coach/supplements';
import { tierName } from '@/domain/coach/tier';
import type { Program, ProgramChange } from '@/domain/training/program';
import type { ScheduleConflict } from '@/domain/training/schedule';
import { weeklyMuscleVolume } from '@/domain/training/volume';
import { parseDecimal } from '@/domain/training/workout';
import { CoachService, type CoachSnapshot } from '@/services/coach-service';
import { useAvci } from '@/ui/avci-context';
import { Button, Card, Chip, Field, Screen, StorageGate, T, ToggleChip } from '@/ui/components';
import {
  AGENT_LABELS,
  DECLARED_USE_LABELS,
  FLAG_LABELS,
  LEVEL_COLORS,
  LEVEL_LABELS,
  MARKER_LABELS,
  NOTE_LABELS,
  RECOMMENDATION_LABELS,
  TIER_MISSING_LABELS,
} from '@/ui/coach/coach-labels';
import {
  describeChange,
  describeConflict,
  exerciseName,
  formatDate,
  MUSCLE_LABELS,
  prescriptionText,
  TRAINING_REJECT_LABELS,
  WEEKDAY_SHORT,
} from '@/ui/labels';
import { C, S } from '@/ui/theme';

export default function CoachScreen() {
  return (
    <StorageGate>
      <Coach />
    </StorageGate>
  );
}

type PplPreview = {
  program: Program;
  changes: ProgramChange[];
  baseVersionId: string | null;
  substitutions: PplSubstitution[];
  conflicts: ScheduleConflict[];
};

function Coach() {
  const { repo, dataVersion, refresh } = useAvci();
  const service = useMemo(() => (repo ? new CoachService(repo) : null), [repo]);
  const [snap, setSnap] = useState<CoachSnapshot | null>(null);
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
          if (r.value.tier.promoted) setMessage(`Yeni kademe: ${tierName(r.value.tier.reached)}. Nişanı Karakter ekranında.`);
        } else setError(TRAINING_REJECT_LABELS[r.reason] ?? 'Koç yüklenemedi.');
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      cancelled = true;
    };
  }, [service, dataVersion, attempt]);

  const run = useCallback(
    async <R,>(fn: (s: CoachService) => Promise<R>): Promise<R | null> => {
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
      <Screen title="Koç">
        <Card>
          <Text style={T.body}>{error}</Text>
          <Button label="Tekrar dene" onPress={() => setAttempt((a) => a + 1)} />
        </Card>
      </Screen>
    );
  }
  if (!snap) {
    return (
      <Screen title="Koç">
        <ActivityIndicator color={C.accent} accessibilityLabel="Koç yükleniyor" />
      </Screen>
    );
  }

  return (
    <Screen title="Koç">
      <Text style={T.muted}>
        Kural tabanlı ve çevrimdışı çalışır: bulut, yapay zekâ anahtarı veya ücretli servis yok. Önerileri açıklar; planını yalnız sen onaylarsan değiştirir.
      </Text>
      {message && (
        <Text style={[T.body, { color: C.warning }]} accessibilityLiveRegion="polite">
          {message}
        </Text>
      )}
      <Briefing snap={snap} />
      <TierCard snap={snap} />
      <PplCard snap={snap} busy={busy} run={run} onMessage={setMessage} />
      <SupplementCard snap={snap} busy={busy} run={run} />
      <HealthCard snap={snap} busy={busy} run={run} onMessage={setMessage} />
      <RiskCards open={snap.briefing.medical.showRiskCards} />
    </Screen>
  );
}

type Run = <R>(fn: (s: CoachService) => Promise<R>) => Promise<R | null>;

function Briefing({ snap }: { snap: CoachSnapshot }) {
  const b = snap.briefing;
  const [trace, setTrace] = useState(false);
  return (
    <Card accent={LEVEL_COLORS[b.safety.level]}>
      <Text style={T.label}>Bugünkü brifing · {formatDate(snap.today)}</Text>
      <Text style={T.h2} testID="coach-recommendation">
        {RECOMMENDATION_LABELS[b.training.recommendation]}
      </Text>
      <Text style={[T.body, { color: LEVEL_COLORS[b.safety.level] }]} testID="coach-level">
        Güvenlik sinyali: {LEVEL_LABELS[b.safety.level]}
        {b.safety.freezeLoadIncrease ? ' · yük artışı kapalı' : ''}
      </Text>
      {b.training.guidance.map((g) => (
        <Text key={g} style={T.body}>
          • {g}
        </Text>
      ))}
      {b.training.mesocycle && (
        <Text style={T.muted}>
          Mezo döngü {b.training.mesocycle.cycle}, hafta {b.training.mesocycle.week}/5{b.training.mesocycle.deload ? ' (deload)' : ''}.
        </Text>
      )}
      {b.nutrition && (
        <Text style={T.muted}>
          Beslenme hedefi: {b.nutrition.kcal} kcal · protein {b.nutrition.proteinG} g
          {b.nutrition.proteinRemainingG !== null ? ` (kalan ${b.nutrition.proteinRemainingG} g)` : ''}
        </Text>
      )}
      {b.quests.suggestedHabits.length > 0 && (
        <Text style={T.muted}>Alışkanlık önerisi (Ayarlar’dan seçebilirsin; XP aynı): {b.quests.suggestedHabits.map(habitTitle).join(', ')}</Text>
      )}
      <Button label={trace ? 'Ajan izini gizle' : 'Ajanlar ne karar verdi?'} variant="secondary" onPress={() => setTrace(!trace)} />
      {trace &&
        b.trace.map((t) => (
          <Text key={t.agent} style={T.muted}>
            {AGENT_LABELS[t.agent]}: {t.summary}
          </Text>
        ))}
    </Card>
  );
}

const HABIT_TITLES: Record<string, string> = { protein: 'Protein hedefini tuttur', creatine: 'Kreatini al', sleep7: 'En az 7 saat uyu' };
const habitTitle = (k: string) => HABIT_TITLES[k] ?? k;

function TierCard({ snap }: { snap: CoachSnapshot }) {
  const next = snap.tier.evaluation.next;
  return (
    <Card accent={C.violet}>
      <Text style={T.label}>Antrenman Kademesi</Text>
      <Text style={T.h2} testID="coach-tier">
        {tierName(snap.tier.reached)}
      </Text>
      <Text style={T.muted}>
        XP ve rütbeden ayrı bir hattır: yalnız kayıtlı performans, uyum ve güvenlikle açılır; ulaşılan kademe düşmez. Programı kendiliğinden
        değiştirmez. Eşikler ürün varsayımıdır.
        {snap.tier.reachedOn ? ` Ulaşma tarihi: ${formatDate(snap.tier.reachedOn)}.` : ''}
      </Text>
      {next && (
        <View style={{ gap: S.xs }}>
          <Text style={T.h3}>Sıradaki: {next.name}</Text>
          {next.missing.map((m) => (
            <Text key={m} style={T.body}>
              • {TIER_MISSING_LABELS[m]}
            </Text>
          ))}
          {next.standards.map((s) => (
            <Text key={s} style={T.muted}>
              ◦ {s}
            </Text>
          ))}
        </View>
      )}
    </Card>
  );
}

function PplCard({ snap, busy, run, onMessage }: { snap: CoachSnapshot; busy: boolean; run: Run; onMessage: (m: string) => void }) {
  const [preview, setPreview] = useState<PplPreview | null>(null);
  if (!snap.hasTrainingProfile) {
    return (
      <Card>
        <Text style={T.h3}>İtiş · Çekiş · Bacak planı</Text>
        <Text style={T.muted}>Önce Antrenman sekmesinde hedefini, günlerini ve ekipmanını onayla.</Text>
      </Card>
    );
  }
  const dayOk = snap.trainingDays === 3 || snap.trainingDays === 5 || snap.trainingDays === 6;
  return (
    <Card>
      <Text style={T.h3}>İtiş · Çekiş · Bacak planı (2 set, ağır)</Text>
      <Text style={T.muted}>
        Çok eklemli hareketlerde 2 × 6-8, izole hareketlerde 2 × 8-12 tekrar, hedef RIR 2. Haftada bir kez çalışan kas grubuna 3. set eklenir
        (3 gün: tüm hareketler; 5 gün: bacak günü). Yük artışı önerisi haftalık değerlendirmede, tüm setler aralığın üstüne RIR 2 ile ulaşınca
        gelir. 4 hafta yüklenme + 1 hafta deload rehberliği gösterilir; reçete kendiliğinden değişmez.
        {snap.settings.pplStartedOn ? ` Plan başlangıcı: ${formatDate(snap.settings.pplStartedOn)}.` : ''}
      </Text>
      {!dayOk && <Text style={[T.body, { color: C.warning }]}>Bu plan için 3, 5 veya 6 antrenman günü seçmelisin (şu an {snap.trainingDays}).</Text>}
      {dayOk && !preview && (
        <Button
          label="PPL planını önizle"
          disabled={busy}
          testID="ppl-preview"
          onPress={async () => {
            const r = await run((s) => s.proposePpl());
            if (!r) return;
            if (r.status === 'ok') setPreview(r.value);
            else onMessage(TRAINING_REJECT_LABELS[r.reason] ?? 'Plan oluşturulamadı.');
          }}
        />
      )}
      {preview && (
        <View style={{ gap: S.sm }}>
          {preview.program.days.map((d) => (
            <View key={d.id} style={{ gap: 2 }}>
              <Text style={T.h3}>
                {WEEKDAY_SHORT[d.weekday]} · {d.title}
              </Text>
              {d.exercises.map((e) => (
                <Text key={e.exerciseId} style={T.muted}>
                  {exerciseName(e.exerciseId)} · {prescriptionText(e)}
                </Text>
              ))}
            </View>
          ))}
          <Text style={T.label}>Haftalık doğrudan çalışma seti</Text>
          <Text style={T.muted} testID="ppl-volume">
            {weeklyMuscleVolume(preview.program)
              .map((v) => `${MUSCLE_LABELS[v.muscle]} ${v.sets} set (${v.days}×)`)
              .join(' · ')}
          </Text>
          {preview.program.days.length === 5 && (
            <Text style={T.muted}>Bu dağılımda bacak haftada yalnız bir kez çalışır; iki kez istersen 6 gün seç.</Text>
          )}
          {preview.substitutions.length > 0 && (
            <Text style={T.muted}>
              Ekipman/kısıt nedeniyle değişenler:{' '}
              {preview.substitutions.map((x) => `${exerciseName(x.wanted)} → ${x.used ? exerciseName(x.used) : 'çıkarıldı'}`).join('; ')}
            </Text>
          )}
          {preview.changes.length > 0 && (
            <Text style={T.muted}>Mevcut plana göre {preview.changes.length} değişiklik: {preview.changes.slice(0, 4).map(describeChange).join('; ')}…</Text>
          )}
          {preview.conflicts.map((c) => (
            <Text key={`${c.date}`} style={[T.body, { color: C.danger }]}>
              {describeConflict(c)}
            </Text>
          ))}
          <View style={T.row}>
            <Button
              label="Planı kabul et"
              disabled={busy || preview.conflicts.length > 0}
              testID="ppl-accept"
              onPress={async () => {
                const r = await run((s) => s.acceptPpl({ baseVersionId: preview.baseVersionId, program: preview.program }));
                if (!r) return;
                setPreview(null);
                onMessage(r.status === 'ok' ? 'PPL planı yeni program sürümü olarak kaydedildi.' : (TRAINING_REJECT_LABELS[r.reason] ?? 'Kaydedilemedi.'));
              }}
            />
            <Button label="Vazgeç" variant="secondary" onPress={() => setPreview(null)} />
          </View>
        </View>
      )}
    </Card>
  );
}

function SupplementCard({ snap, busy, run }: { snap: CoachSnapshot; busy: boolean; run: Run }) {
  const chosen = snap.settings.supplements;
  const toggle = (id: SupplementId) =>
    run((s) => s.setSupplements(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]));
  return (
    <Card>
      <Text style={T.h3}>Yasal takviyeler (stak)</Text>
      <Text style={T.muted}>
        Yalnız kanıtı olan yasal takviyeler (IOC 2018, ISSN). Önce besin: takviye sadece öğünle kapanmayan açığı kapatır. Yeni takviyeyi en
        fazla iki haftada bir ekle. 18 yaş altı, hamilelik ve emzirmede hekime danış.
      </Text>
      <View style={T.row}>
        {SUPPLEMENTS.map((s) => (
          <ToggleChip key={s.id} label={`${s.name} (${s.evidence})`} selected={chosen.includes(s.id)} onPress={() => !busy && void toggle(s.id)} />
        ))}
      </View>
      {snap.briefing.supplements.map((a) => (
        <View key={a.id} style={{ gap: 2 }}>
          <Text style={[T.body, !a.allowed && { color: C.warning }]}>
            {a.name}: {a.allowed ? a.dose : 'şimdilik önerilmiyor'}
          </Text>
          <Text style={T.muted}>
            {a.allowed ? `${a.timing}. ` : ''}
            {a.note}
          </Text>
        </View>
      ))}
    </Card>
  );
}

function HealthCard({ snap, busy, run, onMessage }: { snap: CoachSnapshot; busy: boolean; run: Run; onMessage: (m: string) => void }) {
  const [type, setType] = useState<HealthMarkerType>('blood-pressure');
  const [value, setValue] = useState('');
  const [secondary, setSecondary] = useState('');
  const [refLow, setRefLow] = useState('');
  const [refHigh, setRefHigh] = useState('');
  const [date, setDate] = useState(snap.today);
  const [labDue, setLabDue] = useState(snap.settings.nextLabDue ?? '');
  const h = snap.briefing.health;
  const num = (t: string) => {
    const v = parseDecimal(t);
    return v === null ? null : v;
  };
  return (
    <Card accent={LEVEL_COLORS[h.level]}>
      <Text style={T.h3}>Sağlık izlemi (tahlil ve tansiyon)</Text>
      <Text style={T.muted}>
        Değerleri kendi raporundan gir. Sarı: birkaç gün içinde hekim, yük artışı donar, her sette en az RIR 3. Kırmızı: aynı gün hekim veya acil,
        yapılandırılmış antrenman durur. Eşikler AVCI Koç tasarımının ürün varsayımıdır, tanı değildir. Veriler yalnız bu cihazda ve senin
        yedeğinde durur.
      </Text>
      <Text style={[T.body, { color: LEVEL_COLORS[h.level] }]}>Durum: {LEVEL_LABELS[h.level]}</Text>
      {h.flags.map((f) => (
        <Text key={f.code} style={[T.body, { color: LEVEL_COLORS[f.level] }]}>
          • {FLAG_LABELS[f.code]} ({LEVEL_LABELS[f.level]})
        </Text>
      ))}
      {h.notes.map((n) => (
        <Text key={n} style={T.muted}>
          {NOTE_LABELS[n]}
        </Text>
      ))}

      <Text style={T.label}>Hormon/PED kullanımı (isteğe bağlı)</Text>
      <View style={T.row}>
        {(['none', 'declared', 'prefer-not-to-say'] as DeclaredUse[]).map((d) => (
          <Chip
            key={d}
            label={DECLARED_USE_LABELS[d]}
            selected={snap.settings.declaredUse === d}
            onPress={() => !busy && void run((s) => s.setHealthProfile({ declaredUse: d, nextLabDue: snap.settings.nextLabDue }))}
          />
        ))}
      </View>
      <Text style={T.muted}>
        Uygulama madde, marka, doz veya kür planı önermez. Beyan yalnız risk kartlarını ve tahlil takvimini açar; taban tahlil girilene kadar
        yük artışı kapalı kalır.
      </Text>
      <View style={T.row}>
        <Field label="Sonraki kontrol (YYYY-AA-GG)" value={labDue} onChangeText={setLabDue} width={210} />
        <Button
          label="Kaydet"
          variant="secondary"
          disabled={busy}
          onPress={async () => {
            const r = await run((s) => s.setHealthProfile({ declaredUse: snap.settings.declaredUse, nextLabDue: labDue.trim() === '' ? null : labDue.trim() }));
            if (r && r.status !== 'ok') onMessage('Tarih YYYY-AA-GG biçiminde olmalı.');
          }}
        />
      </View>

      <Text style={T.label}>Yeni değer</Text>
      <View style={T.row}>
        {HEALTH_MARKER_TYPES.map((t) => (
          <Chip key={t} label={MARKER_LABELS[t]} selected={type === t} onPress={() => {
            setType(t);
            setRefLow('');
            setRefHigh('');
          }} />
        ))}
      </View>
      <View style={T.row}>
        <Field
          label={type === 'blood-pressure' ? 'Büyük (sistolik)' : `Değer (${MARKER_UNITS[type]})`}
          value={value}
          onChangeText={setValue}
          numeric
          width={150}
          testID="marker-value"
        />
        {type === 'blood-pressure' && <Field label="Küçük (diyastolik)" value={secondary} onChangeText={setSecondary} numeric width={150} />}
        {type !== 'blood-pressure' && type !== 'hematocrit' && type !== 'egfr' && type !== 'hba1c' && (
          <>
            {type === 'hdl' && <Field label="Referans alt sınır" value={refLow} onChangeText={setRefLow} numeric width={150} />}
            {type !== 'hdl' && <Field label="Referans üst sınır" value={refHigh} onChangeText={setRefHigh} numeric width={150} />}
          </>
        )}
        <Field label="Tarih" value={date} onChangeText={setDate} width={130} />
      </View>
      <Button
        label="Değeri ekle"
        disabled={busy}
        testID="marker-add"
        onPress={async () => {
          const v = num(value);
          const r = await run((s) =>
            s.addHealthMarker({
              type,
              value: v ?? Number.NaN,
              secondary: type === 'blood-pressure' ? (num(secondary) ?? Number.NaN) : null,
              refLow: type === 'hdl' ? num(refLow) : null,
              refHigh: type === 'alt' || type === 'ast' || type === 'ldl' ? num(refHigh) : null,
              measuredOn: date.trim(),
            }),
          );
          if (!r) return;
          if (r.status === 'ok') {
            setValue('');
            setSecondary('');
            setRefLow('');
            setRefHigh('');
            onMessage('Değer kaydedildi.');
          } else onMessage('Değer kaydedilemedi: sayı, tarih (bugün veya önce) ve tansiyonda iki değer gerekli.');
        }}
      />
      {snap.markers.map((m) => (
        <View key={m.id} style={[T.row, { justifyContent: 'space-between' }]}>
          <Text style={T.body}>
            {formatDate(m.measuredOn)} · {MARKER_LABELS[m.type]}: {m.value}
            {m.secondary !== null ? `/${m.secondary}` : ''} {MARKER_UNITS[m.type]}
            {m.refHigh !== null ? ` (üst ${m.refHigh})` : ''}
            {m.refLow !== null ? ` (alt ${m.refLow})` : ''}
          </Text>
          <Button label="Sil" variant="secondary" disabled={busy} a11yLabel={`${MARKER_LABELS[m.type]} değerini sil`} onPress={() => void run((s) => s.deleteHealthMarker(m.id))} />
        </View>
      ))}
    </Card>
  );
}

function RiskCards({ open }: { open: boolean }) {
  // null = follow the default (open when use is declared); a tap overrides it.
  const [choice, setChoice] = useState<boolean | null>(null);
  const show = choice ?? open;
  const setShow = (v: boolean) => setChoice(v);
  return (
    <Card accent={C.danger}>
      <Text style={T.h3}>Risk kartları ve hekime götürülecek tahliller</Text>
      <Text style={T.muted}>
        Bilgi içindir, yargılamaz. Bu uygulama steroid, SARM, hormon veya peptid için madde, marka, doz, enjeksiyon sıklığı ya da PCT
        önermez; güvenli yolu seni muayene eden hekim belirler.
      </Text>
      <Button label={show ? 'Kartları gizle' : 'Kartları göster'} variant="secondary" onPress={() => setShow(!show)} />
      {show && (
        <View style={{ gap: S.md }}>
          {[...RISK_CARDS, COMMON_RISK_CARD].map((c) => (
            <RiskCardView key={c.id} card={c} />
          ))}
          <Text style={T.h3}>Hekimine sorabileceğin tahliller</Text>
          {LAB_CHECKLIST.map((l) => (
            <Text key={l} style={T.muted}>
              • {l}
            </Text>
          ))}
        </View>
      )}
      <Text style={[T.body, { color: C.danger }]}>
        Göğüs ağrısı, nefes darlığı, bayılma, tek bacakta ani şişlik, ani şiddetli baş ağrısı veya sararma: antrenmanı bırak, hemen 112.
      </Text>
    </Card>
  );
}

function RiskCardView({ card }: { card: RiskCard }) {
  return (
    <View style={{ gap: 2 }}>
      <Text style={T.body}>{card.title}</Text>
      {card.organs.length > 0 && <Text style={T.muted}>Etkilenen: {card.organs.join(', ')}</Text>}
      {card.risks.map((r) => (
        <Text key={r} style={T.muted}>
          • {r}
        </Text>
      ))}
      {card.emergency.length > 0 && <Text style={[T.muted, { color: C.danger }]}>Acil: {card.emergency.join(', ')}</Text>}
    </View>
  );
}
