/** Beslenme: target estimate, manual targets, meal validation and daily totals (pure). */
import { describe, expect, it } from 'vitest';

import { dailyTotals, validateMeal, type MealLike } from '@/domain/nutrition/meals';
import { estimateTargets, validateTargets, KCAL_FLOOR } from '@/domain/nutrition/targets';

describe('target estimate (PPL plan formula; an estimate, not a prescription)', () => {
  it('bulk / maintain / cut from body weight', () => {
    expect(estimateTargets(85, 'bulk')).toEqual({ kcal: 3090, proteinG: 170, carbsG: 449, fatG: 68 });
    expect(estimateTargets(85, 'maintain')).toEqual({ kcal: 2810, proteinG: 170, carbsG: 379, fatG: 68 });
    expect(estimateTargets(85, 'cut')).toEqual({ kcal: 2240, proteinG: 187, carbsG: 238, fatG: 60 });
  });
  it('never goes below the calorie floor and refuses implausible weights', () => {
    expect(estimateTargets(40, 'cut').kcal).toBe(KCAL_FLOOR);
    expect(() => estimateTargets(10, 'bulk')).toThrow(RangeError);
    // Heavy users: the estimate stays inside what the app accepts as a target.
    for (const kg of [182, 200, 250, 300]) {
      for (const goal of ['bulk', 'maintain', 'cut'] as const) expect(validateTargets(estimateTargets(kg, goal)).ok).toBe(true);
    }
    expect(() => estimateTargets(Number.NaN, 'bulk')).toThrow(RangeError);
  });
  it('manual targets: bounded, calorie floor enforced, macros must roughly fit the calories', () => {
    expect(validateTargets({ kcal: 2500, proteinG: 160, carbsG: 300, fatG: 70 })).toMatchObject({ ok: true });
    expect(validateTargets({ kcal: 900, proteinG: 120, carbsG: 50, fatG: 30 })).toEqual({ ok: false, error: 'kcal-floor' });
    expect(validateTargets({ kcal: 2000, proteinG: 500, carbsG: 300, fatG: 70 })).toEqual({ ok: false, error: 'protein' });
    expect(validateTargets({ kcal: 2000, proteinG: 200, carbsG: 400, fatG: 120 })).toEqual({ ok: false, error: 'macro-sum' });
  });
});

describe('meals', () => {
  it('needs a name and at least one number; decimals accepted; negative/huge refused', () => {
    expect(validateMeal({ name: '  Tavuk pilav ', kcal: 650, proteinG: 45.5, carbsG: null, fatG: null })).toEqual({
      ok: true,
      value: { name: 'Tavuk pilav', kcal: 650, proteinG: 45.5, carbsG: null, fatG: null },
    });
    expect(validateMeal({ name: '', kcal: 100, proteinG: null, carbsG: null, fatG: null })).toEqual({ ok: false, error: 'name' });
    expect(validateMeal({ name: 'Su', kcal: null, proteinG: null, carbsG: null, fatG: null })).toEqual({ ok: false, error: 'empty' });
    expect(validateMeal({ name: 'x', kcal: -5, proteinG: null, carbsG: null, fatG: null })).toEqual({ ok: false, error: 'kcal' });
    expect(validateMeal({ name: 'x', kcal: null, proteinG: 400, carbsG: null, fatG: null })).toEqual({ ok: false, error: 'protein' });
    expect(validateMeal({ name: 'x'.repeat(61), kcal: 1, proteinG: null, carbsG: null, fatG: null })).toEqual({ ok: false, error: 'name' });
  });
  it('daily totals add only the given date; missing numbers count as not logged', () => {
    const meals: MealLike[] = [
      { localDate: '2026-11-09', kcal: 500, proteinG: 40, carbsG: 50, fatG: 10 },
      { localDate: '2026-11-09', kcal: null, proteinG: 30.5, carbsG: null, fatG: null },
      { localDate: '2026-11-08', kcal: 900, proteinG: 90, carbsG: 90, fatG: 30 },
    ];
    expect(dailyTotals(meals, '2026-11-09')).toEqual({ kcal: 500, proteinG: 70.5, carbsG: 50, fatG: 10, meals: 2 });
    expect(dailyTotals([], '2026-11-09')).toEqual({ kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, meals: 0 });
  });
});
