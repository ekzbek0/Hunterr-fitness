import { useState } from 'react';
import { Text, View } from 'react-native';

import { isValidReminderTime, MAX_REMINDER_TIMES } from '@/domain/reminders/plan';
import { REST_PRESETS_S } from '@/domain/training/rest';
import type { ReminderSyncResult } from '@/services/reminder-service';
import { useAvci } from '@/ui/avci-context';
import { Button, Card, Chip, Field, T, ToggleChip } from '@/ui/components';
import { C } from '@/ui/theme';

const PRESET_TIMES = ['07:00', '08:00', '12:00', '18:00', '20:00'] as const;

export function SpeechSettings() {
  const { snapshot, act } = useAvci();
  const enabled = snapshot?.settings.speechEnabled ?? true;
  return (
    <Card>
      <Text style={T.h3}>Sesli okuma</Text>
      <Text style={T.muted}>
        Yalnızca sen “Sesli oku” düğmesine bastığında görevleri ve hareket açıklamalarını Türkçe okur; “Durdur” hemen keser.
        Mikrofon kullanılmaz, uygulama seni dinlemez. Kapalıyken düğmeler gizlenir, her şey metin olarak kalır.
      </Text>
      <ToggleChip
        label={enabled ? 'Sesli okuma açık' : 'Sesli okuma kapalı'}
        selected={enabled}
        onPress={() => void act((s) => s.setSpeechEnabled(!enabled))}
      />
    </Card>
  );
}

function syncText(r: ReminderSyncResult | null): { text: string; color: string } | null {
  if (!r) return null;
  switch (r.state) {
    case 'unsupported':
      return { text: 'Bu ortamda bildirim yok.', color: C.textMuted };
    case 'off':
      return { text: 'Hatırlatıcı planlı değil.', color: C.textMuted };
    case 'permission-denied':
      return {
        text:
          'Bildirim izni verilmedi; hatırlatıcı planlanmadı. Uygulama normal çalışır. İstersen iPhone Ayarlar › AVCI › Bildirimler bölümünden izin verebilirsin.',
        color: C.warning,
      };
    case 'scheduled':
      return {
        text: `${r.count} hatırlatıcı planlandı (önümüzdeki 7 gün).${
          r.nextAt
            ? ` Sıradaki: ${new Date(r.nextAt).toLocaleString('tr-TR', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}.`
            : ''
        }`,
        color: C.success,
      };
    case 'error':
      return { text: `Hatırlatıcılar güncellenemedi: ${r.message}`, color: C.danger };
  }
}

export function ReminderSettings() {
  const { reminders, reminderSync, snapshot, refresh } = useAvci();
  const stored = snapshot?.settings.reminders ?? { enabled: false, times: [], weeklyReview: false };
  const [enabled, setEnabled] = useState(stored.enabled);
  const [times, setTimes] = useState<string[]>(stored.times);
  const [weeklyReview, setWeeklyReview] = useState(stored.weeklyReview);
  const [custom, setCustom] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ReminderSyncResult | null>(null);
  const [busy, setBusy] = useState(false);

  if (!reminders) return null;
  if (!reminders.supported) {
    return (
      <Card>
        <Text style={T.h3}>Hatırlatıcılar</Text>
        <Text style={T.body} testID="reminders-unsupported">
          Web önizlemesinde bildirim desteklenmiyor; burada hatırlatıcı planlanmaz. iPhone uygulamasında seçtiğin saatlerde
          yerel bildirim olarak çalışır (sunucu veya hesap gerekmez).
        </Text>
      </Card>
    );
  }

  const toggleTime = (t: string) => {
    setError(null);
    setTimes((cur) =>
      cur.includes(t) ? cur.filter((x) => x !== t) : cur.length >= MAX_REMINDER_TIMES ? cur : [...cur, t].sort(),
    );
  };
  const dirty = enabled !== stored.enabled || times.join() !== stored.times.join() || weeklyReview !== stored.weeklyReview;
  const status = syncText(result ?? reminderSync);

  return (
    <Card>
      <Text style={T.h3}>Hatırlatıcılar</Text>
      <Text style={T.muted}>
        Seçtiğin saatlerde günün görevini hatırlatan yerel bildirim (en fazla {MAX_REMINDER_TIMES} saat). İçerik plana göre
        güncellenir: antrenman günü, planlı toparlanma günü. Görev tamamlandıysa o günün hatırlatıcısı kalkar. Bildirimde
        antrenman gününün adı yazar ve kilit ekranında görünebilir; sağlık kaydı (kontrol, ölçüm) yazmaz.
      </Text>
      <ToggleChip label={enabled ? 'Hatırlatıcılar açık' : 'Hatırlatıcılar kapalı'} selected={enabled} onPress={() => setEnabled(!enabled)} />
      {enabled && (
        <>
          <View style={T.row} accessibilityLabel="Hatırlatma saatleri">
            {[...new Set([...PRESET_TIMES, ...times])].sort().map((t) => (
              <Chip key={t} label={t} selected={times.includes(t)} onPress={() => toggleTime(t)} />
            ))}
          </View>
          <View style={[T.row, { alignItems: 'flex-end' }]}>
            <Field label="Başka saat" a11yLabel="Hatırlatma saati" value={custom} onChangeText={setCustom} width={120} placeholder="SS:DD" />
            <Button
              label="Saati ekle"
              variant="secondary"
              onPress={() => {
                const t = custom.trim();
                if (!isValidReminderTime(t)) return setError('Saati SS:DD biçiminde gir (ör. 06:45).');
                if (!times.includes(t) && times.length >= MAX_REMINDER_TIMES) return setError(`En fazla ${MAX_REMINDER_TIMES} saat seçebilirsin.`);
                setError(null);
                setCustom('');
                if (!times.includes(t)) setTimes([...times, t].sort());
              }}
            />
          </View>
          <ToggleChip
            label={weeklyReview ? 'Pazar haftalık değerlendirme hatırlatması açık' : 'Pazar haftalık değerlendirme hatırlatması kapalı'}
            selected={weeklyReview}
            onPress={() => setWeeklyReview(!weeklyReview)}
          />
        </>
      )}
      {error && <Text style={[T.body, { color: C.danger }]}>{error}</Text>}
      <Button
        label="Hatırlatıcıları kaydet"
        disabled={busy || !dirty || (enabled && times.length === 0)}
        onPress={async () => {
          setBusy(true);
          try {
            setResult(await reminders.save({ enabled, times, weeklyReview }));
            await refresh();
          } finally {
            setBusy(false);
          }
        }}
      />
      {status && (
        <Text style={[T.body, { color: status.color }]} testID="reminder-status" accessibilityLiveRegion="polite">
          {status.text}
        </Text>
      )}
    </Card>
  );
}

/** Dinlenme: rest-end notification (native only), auto-start after a work set, default duration. */
export function RestSettings() {
  const { rest, reminders, snapshot, refresh } = useAvci();
  const stored = snapshot?.settings.rest ?? { notify: false, autoStart: false, seconds: 90 };
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  if (!rest) return null;
  const save = async (next: typeof stored) => {
    setBusy(true);
    try {
      const r = await rest.setPrefs(next);
      if (r.status === 'ok' && next.notify && r.value.permission === 'denied') {
        setNote('Bildirim izni yok: dinlenme bitişi bildirilmeyecek, sayaç yine çalışır. İzni iPhone Ayarlar › AVCI › Bildirimler bölümünden verebilirsin.');
      } else setNote(null);
      await refresh();
    } finally {
      setBusy(false);
    }
  };
  const native = reminders?.supported ?? false;
  return (
    <Card>
      <Text style={T.h3}>Dinlenme</Text>
      <Text style={T.muted}>
        Süreler senin tercihin, reçete değil. Otomatik başlatma açıksa her çalışma setinden sonra dinlenme sayacı kendiliğinden başlar (ısınma setinden sonra
        başlamaz).
      </Text>
      <ToggleChip
        label={stored.autoStart ? 'Setten sonra otomatik dinlenme açık' : 'Setten sonra otomatik dinlenme kapalı'}
        selected={stored.autoStart}
        onPress={() => !busy && void save({ ...stored, autoStart: !stored.autoStart })}
      />
      <View style={T.row} accessibilityRole="radiogroup" accessibilityLabel="Varsayılan dinlenme süresi">
        {REST_PRESETS_S.map((sec) => (
          <Chip key={sec} label={`${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`} selected={stored.seconds === sec} onPress={() => !busy && void save({ ...stored, seconds: sec })} />
        ))}
      </View>
      {native ? (
        <ToggleChip
          label={stored.notify ? 'Dinlenme bitince bildir: açık' : 'Dinlenme bitince bildir: kapalı'}
          selected={stored.notify}
          onPress={() => !busy && void save({ ...stored, notify: !stored.notify })}
        />
      ) : (
        <Text style={T.muted} testID="rest-notify-unsupported">
          Web önizlemesinde bildirim yok; dinlenme bitişi yalnız ekrandaki sayaçta görünür. iPhone uygulamasında bildirim olarak açılabilir.
        </Text>
      )}
      {note && <Text style={[T.body, { color: C.warning }]}>{note}</Text>}
    </Card>
  );
}
