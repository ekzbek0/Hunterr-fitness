/**
 * Review-driven additions (Strong/Hevy/MyFitnessPal user feedback): plate
 * calculator, warm-up ramp suggestion, workout CSV export, calorie target
 * range. All pure; none of them changes a prescription or touches XP.
 */
import { describe, expect, it } from 'vitest';

import { kcalStatus, targetRange } from '@/domain/nutrition/targets';
import { historyCsv } from '@/domain/progress/csv';
import { BAR_WEIGHT, platesFor } from '@/domain/training/plates';
import { warmupRamp } from '@/domain/training/warmup';

describe('plate calculator', () => {
  it('splits a kg load into plates per side, heaviest first', () => {
    expect(platesFor(100, 'kg')).toEqual({ status: 'ok', bar: 20, perSide: [25, 15] });
    expect(platesFor(62.5, 'kg')).toEqual({ status: 'ok', bar: 20, perSide: [20, 1.25] });
    expect(platesFor(142.5, 'kg')).toEqual({ status: 'ok', bar: 20, perSide: [25, 25, 10, 1.25] });
  });

  it('uses the 45 lb bar and lb plates', () => {
    expect(BAR_WEIGHT.lb).toBe(45);
    expect(platesFor(225, 'lb')).toEqual({ status: 'ok', bar: 45, perSide: [45, 45] });
    expect(platesFor(135, 'lb')).toEqual({ status: 'ok', bar: 45, perSide: [45] });
  });

  it('the empty bar needs no plates', () => {
    expect(platesFor(20, 'kg')).toEqual({ status: 'ok', bar: 20, perSide: [] });
  });

  it('reports a load lighter than the bar', () => {
    expect(platesFor(15, 'kg')).toEqual({ status: 'below-bar', bar: 20 });
  });

  it('reports what is left when plates cannot make the load exactly', () => {
    expect(platesFor(61, 'kg')).toEqual({ status: 'not-exact', bar: 20, perSide: [20], remainder: 1 });
  });

  it('accepts a custom bar and rejects nonsense', () => {
    expect(platesFor(35, 'kg', 15)).toEqual({ status: 'ok', bar: 15, perSide: [10] });
    expect(() => platesFor(Number.NaN, 'kg')).toThrow(RangeError);
    expect(() => platesFor(-5, 'kg')).toThrow(RangeError);
    // A typo like 1 000 000 000 must not build millions of plates.
    expect(() => platesFor(1e9, 'kg')).toThrow(RangeError);
    expect(() => platesFor(Number.POSITIVE_INFINITY, 'kg')).toThrow(RangeError);
  });
});

describe('warm-up ramp (suggestion only)', () => {
  it('barbell: empty bar, then 40/60/80 % rounded down to 2.5 kg', () => {
    expect(warmupRamp(100, 'kg', { barbell: true })).toEqual([
      { load: 20, reps: 10 },
      { load: 40, reps: 5 },
      { load: 60, reps: 3 },
      { load: 80, reps: 2 },
    ]);
  });

  it('drops steps that equal the bar or a previous step', () => {
    expect(warmupRamp(50, 'kg', { barbell: true })).toEqual([
      { load: 20, reps: 10 },
      { load: 30, reps: 3 },
      { load: 40, reps: 2 },
    ]);
  });

  it('lb rounds down to 5 lb', () => {
    expect(warmupRamp(225, 'lb', { barbell: true })).toEqual([
      { load: 45, reps: 10 },
      { load: 90, reps: 5 },
      { load: 135, reps: 3 },
      { load: 180, reps: 2 },
    ]);
  });

  it('no barbell: no bar step, no zero loads', () => {
    expect(warmupRamp(20, 'kg', { barbell: false })).toEqual([
      { load: 7.5, reps: 5 },
      { load: 10, reps: 3 },
      { load: 15, reps: 2 },
    ]);
    expect(warmupRamp(4, 'kg', { barbell: false })).toEqual([{ load: 2.5, reps: 2 }]);
  });

  it('nothing to ramp to: empty', () => {
    expect(warmupRamp(20, 'kg', { barbell: true })).toEqual([]);
    expect(warmupRamp(0, 'kg', { barbell: false })).toEqual([]);
    expect(warmupRamp(Number.NaN, 'kg', { barbell: false })).toEqual([]);
  });
});

describe('workout CSV export', () => {
  const names: Record<string, string> = { 'bb-bench-press': 'Halter bench press', x: '=HYPERLINK("bad")' };
  const nameOf = (id: string) => names[id] ?? id;
  const set = (exerciseId: string, kind: 'work' | 'warmup', reps: number, load: number, rir: number | null, unit: 'kg' | 'lb' = 'kg') => ({
    exerciseId,
    kind,
    reps,
    load,
    unit,
    rir,
  });

  it('writes a BOM, a header and one row per set, oldest workout first', () => {
    const csv = historyCsv(
      [
        { date: '2026-11-09', title: 'İtiş, A', exercises: [{ exerciseId: 'bb-bench-press', sets: [set('bb-bench-press', 'work', 8, 62.5, 2)] }] },
        {
          date: '2026-11-02',
          title: 'İtiş',
          exercises: [{ exerciseId: 'bb-bench-press', sets: [set('bb-bench-press', 'warmup', 10, 20, null), set('bb-bench-press', 'work', 8, 60, null)] }],
        },
      ],
      nameOf,
    );
    expect(csv.startsWith('﻿')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines).toEqual([
      'tarih,antrenman,egzersiz,set_turu,tekrar,agirlik,birim,rir',
      '2026-11-02,İtiş,Halter bench press,ısınma,10,20,kg,',
      '2026-11-02,İtiş,Halter bench press,çalışma,8,60,kg,',
      '2026-11-09,"İtiş, A",Halter bench press,çalışma,8,62.5,kg,2',
      '',
    ]);
  });

  it('quotes embedded quotes and neutralises spreadsheet formulas', () => {
    const csv = historyCsv([{ date: '2026-11-02', title: '+1 "gün"', exercises: [{ exerciseId: 'x', sets: [set('x', 'work', 5, 10, null, 'lb')] }] }], nameOf);
    const row = csv.slice(1).split('\r\n')[1];
    expect(row).toBe(`2026-11-02,"'+1 ""gün""","'=HYPERLINK(""bad"")",çalışma,5,10,lb,`);
  });

  it('only a header when there is no history', () => {
    expect(historyCsv([], nameOf)).toBe('﻿tarih,antrenman,egzersiz,set_turu,tekrar,agirlik,birim,rir\r\n');
  });
});

describe('calorie target as a range, neutral wording', () => {
  it('is ±10 % rounded to 10 kcal and never below the floor', () => {
    expect(targetRange(2200)).toEqual({ low: 1980, high: 2420 });
    expect(targetRange(2050)).toEqual({ low: 1850, high: 2260 });
    expect(targetRange(1200)).toEqual({ low: 1200, high: 1320 });
  });

  it('classifies a day without judgement', () => {
    const r = targetRange(2200);
    expect(kcalStatus(0, r)).toBe('empty');
    expect(kcalStatus(1500, r)).toBe('below');
    expect(kcalStatus(1980, r)).toBe('in');
    expect(kcalStatus(2420, r)).toBe('in');
    expect(kcalStatus(2500, r)).toBe('above');
  });
});
