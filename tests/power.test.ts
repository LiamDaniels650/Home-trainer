import { describe, expect, test } from 'vitest';
import { bestAverage, estimatePower, powerExact } from '../src/core/power';

// Tableau Elite (support Elite) : km/h → W pour les niveaux 1 à 8
const ELITE: Record<number, number[]> = {
  10: [25, 33, 43, 55, 66, 83, 95, 110],
  20: [61, 84, 108, 142, 176, 210, 267, 300],
  30: [110, 145, 184, 240, 300, 360, 435, 499],
  40: [164, 206, 267, 342, 417, 511, 605, 690],
  50: [231, 290, 356, 449, 536, 647, 776, 890],
  60: [300, 368, 441, 548, 662, 799, 958, 1080],
};

describe('courbe officielle Elite Novo Force', () => {
  test('passe exactement par les points du tableau Elite', () => {
    for (const [v, row] of Object.entries(ELITE)) {
      row.forEach((w, i) => expect(estimatePower(Number(v), i + 1)).toBe(w));
    }
  });
  test('niveau 8 à 40 km/h = 690 W (valeur publiée par Elite)', () => { expect(estimatePower(40, 8)).toBe(690); });
  test('entre deux points : valeur intermédiaire', () => {
    const p = powerExact(35, 3);
    expect(p).toBeGreaterThan(184);
    expect(p).toBeLessThan(267);
    expect(p).toBeCloseTo(225, -1); // ≈ courbe Elite
  });
  test('croissante avec la vitesse, et avec le niveau', () => {
    for (let n = 1; n <= 8; n++) {
      let prev = -1;
      for (let v = 0; v <= 90; v += 0.5) {
        const p = powerExact(v, n);
        expect(p).toBeGreaterThanOrEqual(prev);
        prev = p;
      }
    }
    for (const v of [5, 15, 25, 35, 45, 55, 65, 75]) {
      for (let n = 1; n < 8; n++) expect(powerExact(v, n + 1)).toBeGreaterThan(powerExact(v, n));
    }
  });
  test('au-delà de 60 km/h : prolongement raisonnable', () => {
    expect(estimatePower(70, 3)).toBeGreaterThan(441);
    expect(estimatePower(70, 3)).toBeLessThan(560);
  });
  test('vitesse nulle ou négative = 0 W', () => {
    expect(estimatePower(0, 3)).toBe(0);
    expect(estimatePower(-5, 3)).toBe(0);
  });
  test('facteur de calibration', () => { expect(estimatePower(30, 3, 1.1)).toBe(202); });
  test('niveau borné à 1..8 et arrondi', () => {
    expect(estimatePower(30, 12)).toBe(estimatePower(30, 8));
    expect(estimatePower(30, 0)).toBe(estimatePower(30, 1));
    expect(estimatePower(30, 2.6)).toBe(estimatePower(30, 3));
  });
});

test('meilleure moyenne glissante', () => { expect(bestAverage([100, 200, 300, 100], 2)).toBe(250); });
test('série trop courte = null', () => { expect(bestAverage([1], 5)).toBeNull(); });
