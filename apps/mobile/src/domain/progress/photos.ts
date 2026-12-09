/**
 * Fotoğraf günlüğü (pure). Only a date and a pose are stored with each photo;
 * nothing is measured, scored or estimated from an image (PRODUCT.md).
 */
import type { PhotoPose, ProgressPhoto } from '@/data/types';

import { EARLIEST_MEASUREMENT_DATE, isCalendarDate } from './measurements';

export const PHOTO_POSES: readonly PhotoPose[] = ['front', 'side', 'back', 'other'];

export function validatePhotoMeta(
  input: { takenOn: string; pose: string },
  today: string,
): { ok: true; value: { takenOn: string; pose: PhotoPose } } | { ok: false; error: 'pose' | 'date' } {
  if (!(PHOTO_POSES as readonly string[]).includes(input.pose)) return { ok: false, error: 'pose' };
  const d = (input.takenOn ?? '').trim();
  if (!isCalendarDate(d) || d > today || d < EARLIEST_MEASUREMENT_DATE) return { ok: false, error: 'date' };
  return { ok: true, value: { takenOn: d, pose: input.pose as PhotoPose } };
}

/** Earliest and latest photo of one pose (different dates), for a side-by-side view. */
export function comparePair<T extends Pick<ProgressPhoto, 'takenOn' | 'pose' | 'recordedAt'>>(
  photos: readonly T[],
  pose: PhotoPose,
): { before: T; after: T } | null {
  const same = photos
    .filter((p) => p.pose === pose)
    .sort((a, b) => a.takenOn.localeCompare(b.takenOn) || a.recordedAt.localeCompare(b.recordedAt));
  if (same.length < 2) return null;
  const before = same[0];
  const after = same[same.length - 1];
  return before.takenOn === after.takenOn ? null : { before, after };
}
