/**
 * Fotoğraf günlüğü service. Metadata goes through the repository; image files
 * through PhotoFiles (app storage on the device / IndexedDB on web). Photos are
 * never part of a backup, never analysed and never earn XP. The record is
 * written before the file is kept, and a file without a record is swept on the
 * next list, so a failure never leaves a hidden photo behind.
 */
import { newId } from '@/data/ids';
import type { AvciRepository, PhotoPose, ProgressPhoto } from '@/data/types';
import { isValidTimeZone, localDateIn } from '@/domain/game/task-day';
import { validatePhotoMeta } from '@/domain/progress/photos';
import { systemClock, type Clock } from '@/services/avci-service';

export interface PickedPhoto {
  uri: string;
  /** Web only: the image as base64 (no data: prefix). */
  base64?: string | null;
  mimeType?: string | null;
}

/** Device storage for image files, keyed by photo id. */
export interface PhotoFiles {
  save(id: string, source: PickedPhoto): Promise<void>;
  /** A uri the Image component can show, or null when the file is missing. */
  uri(id: string): Promise<string | null>;
  remove(id: string): Promise<void>;
  /** Removes every stored file whose id is not in `keep`. */
  prune(keep: ReadonlySet<string>): Promise<void>;
  clear(): Promise<void>;
}

export type PhotoResult<T> = { status: 'ok'; value: T } | { status: 'rejected'; reason: string };

export interface PhotoView extends ProgressPhoto {
  uri: string | null;
}

export class PhotoService {
  constructor(
    private readonly repo: AvciRepository,
    private readonly files: PhotoFiles,
    private readonly clock: Clock = systemClock,
  ) {}

  today(): string {
    const tz = this.clock.timeZone();
    return localDateIn(this.clock.now(), isValidTimeZone(tz) ? tz : 'UTC');
  }

  async list(): Promise<PhotoView[]> {
    const photos = await this.repo.transaction((tx) => tx.listPhotos());
    await this.files.prune(new Set(photos.map((p) => p.id))).catch(() => undefined);
    return Promise.all(photos.map(async (p) => ({ ...p, uri: await this.files.uri(p.id).catch(() => null) })));
  }

  async add(source: PickedPhoto, meta: { takenOn: string; pose: PhotoPose | string }): Promise<PhotoResult<ProgressPhoto>> {
    const v = validatePhotoMeta(meta, this.today());
    if (!v.ok) return { status: 'rejected', reason: v.error };
    const photo: ProgressPhoto = { id: newId(), ...v.value, recordedAt: this.clock.now().toISOString() };
    await this.repo.transaction((tx) => tx.insertPhoto(photo));
    try {
      await this.files.save(photo.id, source);
    } catch {
      await this.repo.transaction((tx) => tx.deletePhoto(photo.id));
      await this.files.remove(photo.id).catch(() => undefined);
      return { status: 'rejected', reason: 'file' };
    }
    return { status: 'ok', value: photo };
  }

  async remove(id: string): Promise<PhotoResult<null>> {
    const exists = (await this.repo.transaction((tx) => tx.listPhotos())).some((p) => p.id === id);
    if (!exists) return { status: 'rejected', reason: 'not-found' };
    await this.repo.transaction((tx) => tx.deletePhoto(id));
    // A failed file delete is swept on the next list (no record points to it).
    await this.files.remove(id).catch(() => undefined);
    return { status: 'ok', value: null };
  }
}
