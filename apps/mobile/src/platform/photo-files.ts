/**
 * Native photo journal storage: each picked image is copied into the app's own
 * document directory (avci-photos/<id>.jpg). Nothing leaves the device; the
 * files are not in backups. Picking re-encodes at quality 0.7 without EXIF.
 * NOT verified on a real iPhone yet (picker permissions, file copy, EXIF/GPS).
 */
import { Directory, File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';

import type { PhotoFiles, PickedPhoto } from '@/services/photo-service';

export const CAMERA_SUPPORTED = true;

const dir = () => new Directory(Paths.document, 'avci-photos');
const fileFor = (id: string) => new File(dir(), `${id}.jpg`);

export const photoFiles: PhotoFiles = {
  async save(id, source) {
    const d = dir();
    if (!d.exists) d.create({ intermediates: true });
    const target = fileFor(id);
    if (target.exists) target.delete();
    await new File(source.uri).copy(target);
  },
  async uri(id) {
    const f = fileFor(id);
    return f.exists ? f.uri : null;
  },
  async remove(id) {
    const f = fileFor(id);
    if (f.exists) f.delete();
  },
  async prune(keep) {
    const d = dir();
    if (!d.exists) return;
    for (const entry of d.list()) {
      if (!(entry instanceof File)) continue;
      const id = entry.name.replace(/\.jpg$/, '');
      if (!keep.has(id)) entry.delete();
    }
  },
  async clear() {
    const d = dir();
    if (d.exists) d.delete();
  },
};

export type PickOutcome = { status: 'picked'; photo: PickedPhoto } | { status: 'cancelled' } | { status: 'denied' };

export async function pickPhoto(source: 'library' | 'camera'): Promise<PickOutcome> {
  const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7, exif: false, allowsMultipleSelection: false };
  if (source === 'camera') {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) return { status: 'denied' };
  }
  const r = source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (r.canceled || r.assets.length === 0) return { status: 'cancelled' };
  const a = r.assets[0];
  return { status: 'picked', photo: { uri: a.uri, mimeType: a.mimeType ?? null } };
}
