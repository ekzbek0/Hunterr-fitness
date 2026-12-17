/**
 * "Geçmişi CSV olarak dışa aktar": the user's own finished workouts as a
 * spreadsheet file (browser download on web, share sheet on iPhone).
 * Sets only; no measurements, health markers or photos.
 */
import { useState } from 'react';
import { Text } from 'react-native';

import { historyCsv } from '@/domain/progress/csv';
import { saveCsvFile, TEMP_LEFT_NOTICE } from '@/platform/backup-file';
import { PROGRESS_SESSION_LIMIT, type HistoryEntry } from '@/services/progress-service';
import { formatBackupError } from '@/ui/backup-errors';
import { Button, Card, T } from '@/ui/components';
import { exerciseName } from '@/ui/labels';

export function CsvExport({ history, today }: { history: HistoryEntry[]; today: string }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const sets = history.reduce((n, h) => n + h.exercises.reduce((m, e) => m + e.sets.length, 0), 0);

  const run = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const csv = historyCsv(history, exerciseName);
      const r = await saveCsvFile(`avci-antrenman-${today}.csv`, csv);
      const where = r.outcome === 'downloaded' ? 'İndirildi' : 'Paylaşım menüsü kapandı';
      setMessage(
        `${where}: ${history.length} antrenman, ${sets} set.${r.tempCopyRemoved ? '' : ` ${TEMP_LEFT_NOTICE}`}`,
      );
    } catch (e) {
      // Same display boundary as backups: raw platform errors may hold file paths.
      setMessage(`Dışa aktarılamadı. ${formatBackupError(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Text style={T.h2}>Verini al</Text>
      <Text style={T.muted}>
        Bitirdiğin antrenmanların setleri CSV dosyası olarak (Excel, Numbers, Google E-Tablolar). Ölçümler, sağlık değerleri ve fotoğraflar dahil değil.
        {history.length >= PROGRESS_SESSION_LIMIT ? ` Yalnızca son ${PROGRESS_SESSION_LIMIT} antrenman; tamamı için JSON yedeğini kullan.` : ''}
      </Text>
      <Button testID="csv-export" label="Geçmişi CSV olarak dışa aktar" disabled={busy || history.length === 0} onPress={run} />
      {history.length === 0 && <Text style={T.muted}>Dışa aktarılacak bitmiş antrenman yok.</Text>}
      {message && (
        <Text style={T.body} testID="csv-message" accessibilityLiveRegion="polite">
          {message}
        </Text>
      )}
    </Card>
  );
}
