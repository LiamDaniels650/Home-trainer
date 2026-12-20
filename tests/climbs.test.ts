import { describe, expect, test } from 'vitest';
import { climbWatts, findClimbs, rideTimeS, wkgLabel } from '../src/core/climbs';
import { monthlyBest } from '../src/core/powercurve';
import type { Route, Session } from '../src/core/types';

/** Route synthétique : un point tous les 100 m, altitude donnée par une fonction de la distance. */
function route(lengthM: number, ele: (d: number) => number, hasElevation = true): Route {
  const points = Array.from({ length: lengthM / 100 + 1 }, (_, i) => ({ lat: 45, lon: 5 + i * 0.001, ele: ele(i * 100), d: i * 100 }));
  return { id: 'r', name: 'R', points, distanceM: lengthM, gainM: 0, hasElevation };
}

describe('montées', () => {
  test('5 km de plat puis 5 km à 6 % : une montée de 300 m', () => {
    const c = findClimbs(route(10000, (d) => (d <= 5000 ? 200 : 200 + (d - 5000) * 0.06)));
    expect(c).toHaveLength(1);
    expect(c[0].startM).toBeGreaterThanOrEqual(4900);
    expect(c[0].endM).toBe(10000);
    expect(c[0].gainM).toBeCloseTo(300, 0);
    expect(c[0].gradePct).toBeCloseTo(6, 0);
  });
  test('petite bosse de 20 m : pas une montée', () => {
    expect(findClimbs(route(4000, (d) => (d < 2000 ? 100 + d * 0.01 : 120)))).toEqual([]);
  });
  test('un replat qui redescend de moins de 10 m ne coupe pas la montée', () => {
    const c = findClimbs(route(6000, (d) => (d < 2000 ? 100 + d * 0.05 : d < 2500 ? 200 - (d - 2000) * 0.01 : 195 + (d - 2500) * 0.05)));
    expect(c).toHaveLength(1);
  });
  test('route sans altitude : aucune montée', () => {
    expect(findClimbs(route(5000, () => 0, false))).toEqual([]);
  });
  test('temps estimé : plus long en montée qu\'à plat', () => {
    const flat = route(5000, () => 100), up = route(5000, (d) => 100 + d * 0.06);
    const tf = rideTimeS(flat, 0, 5000, 200, 80), tu = rideTimeS(up, 0, 5000, 200, 80);
    expect(tf).toBeGreaterThan(400);
    expect(tf).toBeLessThan(700);
    expect(tu).toBeGreaterThan(tf * 2);
  });
  test('puissance de montée : 100 % FTP si court, 90 % sinon', () => {
    expect(climbWatts(200, 900)).toBe(200);
    expect(climbWatts(200, 1800)).toBe(180);
  });
  test('repères W/kg', () => {
    expect(wkgLabel(2.2)).toBe('loisir');
    expect(wkgLabel(2.8)).toBe('bon niveau');
    expect(wkgLabel(3.5)).toBe('très bon');
    expect(wkgLabel(4.2)).toBe('compétition');
  });
});

describe('progression des records', () => {
  const s = (iso: string, b20: number) => ({ startedAt: iso, summary: { best: { '5': null, '60': null, '300': null, '1200': b20 } } }) as unknown as Session;
  test('meilleur de chaque mois, 12 mois jusqu\'au mois en cours', () => {
    const m = monthlyBest([s('2026-11-03T18:00:00', 170), s('2026-11-20T18:00:00', 180), s('2026-12-10T18:00:00', 175)], '1200', new Date(2026, 11, 20), 12);
    expect(m).toHaveLength(12);
    expect(m[11]).toEqual({ month: '2026-12', watts: 175 });
    expect(m[10]).toEqual({ month: '2026-11', watts: 180 });
    expect(m[0]).toEqual({ month: '2026-01', watts: null });
  });
});
