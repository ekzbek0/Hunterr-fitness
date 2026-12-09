/**
 * Gelişim: optional photo journal. Images stay on this device, are never in a
 * backup, never analysed or scored, and earn no XP. Side-by-side compare shows
 * the first and latest photo of one pose with their dates, nothing more.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Text, View } from 'react-native';

import type { PhotoPose } from '@/data/types';
import { comparePair, PHOTO_POSES } from '@/domain/progress/photos';
import { CAMERA_SUPPORTED, photoFiles, pickPhoto } from '@/platform/photo-files';
import { PhotoService, type PhotoView } from '@/services/photo-service';
import { useAvci } from '@/ui/avci-context';
import { Button, Card, Chip, Field, T } from '@/ui/components';
import { C, S } from '@/ui/theme';

import { longDate, shortDate } from './progress-labels';

export const POSE_LABELS: Record<PhotoPose, string> = { front: 'Ön', side: 'Yan', back: 'Arka', other: 'Diğer' };

export function PhotoJournal({ today }: { today: string }) {
  const { repo, dataVersion } = useAvci();
  const service = useMemo(() => (repo ? new PhotoService(repo, photoFiles) : null), [repo]);
  const [photos, setPhotos] = useState<PhotoView[] | null>(null);
  const [open, setOpen] = useState(false);
  const [pose, setPose] = useState<PhotoPose>('front');
  const [date, setDate] = useState(today);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [comparePose, setComparePose] = useState<PhotoPose>('front');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!service || !open) return;
    let cancelled = false;
    service
      .list()
      .then((p) => !cancelled && setPhotos(p))
      .catch(() => !cancelled && setMsg('Fotoğraflar yüklenemedi.'));
    return () => {
      cancelled = true;
    };
  }, [service, open, dataVersion, reload]);

  const add = useCallback(
    async (source: 'library' | 'camera') => {
      if (!service || busy) return;
      setBusy(true);
      setMsg(null);
      try {
        const picked = await pickPhoto(source);
        if (picked.status === 'denied') setMsg('Kamera izni verilmedi. İstersen iPhone Ayarlar › AVCI bölümünden izin verebilirsin.');
        if (picked.status !== 'picked') return;
        const r = await service.add(picked.photo, { takenOn: date.trim(), pose });
        if (r.status === 'ok') setMsg('Fotoğraf kaydedildi (yalnız bu cihazda).');
        else setMsg(r.reason === 'date' ? 'Tarih YYYY-AA-GG biçiminde, bugün veya önce olmalı.' : 'Fotoğraf kaydedilemedi (dosya çok büyük olabilir).');
      } catch {
        setMsg('Fotoğraf seçilemedi.');
      } finally {
        setBusy(false);
        setReload((n) => n + 1);
      }
    },
    [service, busy, date, pose],
  );

  const pair = photos ? comparePair(photos, comparePose) : null;
  return (
    <Card>
      <Text style={T.h3}>Fotoğraf günlüğü</Text>
      <Text style={T.muted}>
        İsteğe bağlı. Fotoğraflar yalnız bu cihazda kalır: yedeğe girmez, buluta gitmez, analiz edilmez, puanlanmaz ve XP vermez. Fotoğraftan yağ oranı
        ya da kas kütlesi tahmini yapılmaz. “Tüm verileri sil” bunları da siler.
      </Text>
      {!open ? (
        <Button label="Fotoğraf günlüğünü aç" variant="secondary" onPress={() => setOpen(true)} testID="photos-open" />
      ) : (
        <View style={{ gap: S.md }}>
          <View style={T.row} accessibilityRole="radiogroup" accessibilityLabel="Poz">
            {PHOTO_POSES.map((p) => (
              <Chip key={p} label={POSE_LABELS[p]} selected={pose === p} onPress={() => setPose(p)} />
            ))}
          </View>
          <Field label="Tarih" value={date} onChangeText={setDate} placeholder="YYYY-AA-GG" width={160} testID="photo-date" />
          <View style={T.row}>
            <Button label="Galeriden seç" disabled={busy} onPress={() => void add('library')} testID="photo-pick" />
            {CAMERA_SUPPORTED && <Button label="Kamerayla çek" variant="secondary" disabled={busy} onPress={() => void add('camera')} />}
          </View>
          {msg && (
            <Text style={[T.muted, { color: C.warning }]} accessibilityLiveRegion="polite" testID="photo-message">
              {msg}
            </Text>
          )}
          {photos && photos.length > 1 && (
            <View style={{ gap: S.sm }}>
              <Text style={T.label}>Karşılaştır</Text>
              <View style={T.row} accessibilityRole="radiogroup" accessibilityLabel="Karşılaştırılacak poz">
                {PHOTO_POSES.map((p) => (
                  <Chip key={p} label={POSE_LABELS[p]} selected={comparePose === p} onPress={() => setComparePose(p)} />
                ))}
              </View>
              {pair ? (
                <View style={[T.row, { alignItems: 'flex-start' }]} testID="photo-compare">
                  {[pair.before, pair.after].map((p) => (
                    <View key={p.id} style={{ flex: 1, minWidth: 130, gap: S.xs }}>
                      <Thumb photo={p} large />
                      <Text style={T.muted}>{longDate(p.takenOn)}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={T.muted}>Bu pozda farklı günlerden en az iki fotoğraf olunca ilk ve son fotoğraf yan yana görünür.</Text>
              )}
            </View>
          )}
          {photos && photos.length === 0 && <Text style={T.muted}>Henüz fotoğraf yok.</Text>}
          {photos?.map((p) => (
            <View key={p.id} style={[T.row, { justifyContent: 'space-between' }]} testID="photo-row">
              <Thumb photo={p} />
              <Text style={[T.body, { flex: 1, minWidth: 100 }]}>
                {shortDate(p.takenOn)} · {POSE_LABELS[p.pose]}
              </Text>
              <Button
                label="Sil"
                variant="secondary"
                disabled={busy}
                a11yLabel={`${shortDate(p.takenOn)} ${POSE_LABELS[p.pose]} fotoğrafını sil`}
                onPress={async () => {
                  if (!service) return;
                  setBusy(true);
                  try {
                    await service.remove(p.id);
                    setMsg('Fotoğraf silindi.');
                  } finally {
                    setBusy(false);
                    setReload((n) => n + 1);
                  }
                }}
              />
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

function Thumb({ photo, large }: { photo: PhotoView; large?: boolean }) {
  const size = large ? { width: '100%' as const, aspectRatio: 3 / 4 } : { width: 56, height: 72 };
  if (!photo.uri) {
    return (
      <View style={[size, { borderRadius: 8, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' }]}>
        <Text style={T.muted}>Dosya yok</Text>
      </View>
    );
  }
  return (
    <Image
      source={{ uri: photo.uri }}
      style={[size, { borderRadius: 8, backgroundColor: C.surfaceRaised }]}
      resizeMode="cover"
      accessibilityLabel={`${POSE_LABELS[photo.pose]} pozu, ${shortDate(photo.takenOn)}`}
    />
  );
}
