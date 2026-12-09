/**
 * Plate calculator (information only): which plates go on each side of a
 * barbell for a total load. It never changes the logged or planned load.
 * Works in hundredths to avoid float noise (1.25 kg plates).
 */
import { SET_LIMITS, type LoadUnit } from './workout';

export const BAR_WEIGHT: Record<LoadUnit, number> = { kg: 20, lb: 45 };
export const PLATES: Record<LoadUnit, readonly number[]> = {
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
  lb: [45, 35, 25, 10, 5, 2.5],
};

export type PlateResult =
  | { status: 'ok'; bar: number; perSide: number[] }
  | { status: 'below-bar'; bar: number }
  /** Plates cannot make the load exactly; `remainder` (total, both sides) is missing. */
  | { status: 'not-exact'; bar: number; perSide: number[]; remainder: number };

const H = (v: number) => Math.round(v * 100);

export function platesFor(total: number, unit: LoadUnit, bar: number = BAR_WEIGHT[unit]): PlateResult {
  if (!Number.isFinite(total) || total < 0 || total > SET_LIMITS.loadMax || !Number.isFinite(bar) || bar < 0) throw new RangeError('load');
  if (H(total) < H(bar)) return { status: 'below-bar', bar };
  let side = (H(total) - H(bar)) / 2;
  const perSide: number[] = [];
  for (const p of PLATES[unit]) {
    while (side >= H(p)) {
      perSide.push(p);
      side -= H(p);
    }
  }
  if (side > 0) return { status: 'not-exact', bar, perSide, remainder: Math.round(side * 2) / 100 };
  return { status: 'ok', bar, perSide };
}
