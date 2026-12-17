import { describe, expect, test } from 'vitest';
import { dynamicPower, dynamicPowerSeries } from '../src/core/dynamics';
import { estimatePower, powerExact } from '../src/core/power';
import { coastTime, equivalentMass } from '../src/core/rolldown';

describe('puissance dynamique', () => {
  test('vitesse stable : la courbe Elite', () => {
    expect(dynamicPower(30, 30, 3, 1, 0, 14)).toBe(estimatePower(30, 3));
  });
  test('accélération : plus de puissance que la courbe', () => {
    // +2 km/h en 2 s à 30 km/h, 14 kg : 14 × 8,33 × 0,278 ≈ +32 W
    const p = dynamicPower(30, 28, 3, 1, 0, 14);
    expect(p - estimatePower(30, 3)).toBeGreaterThan(28);
    expect(p - estimatePower(30, 3)).toBeLessThan(36);
  });
  test('roue libre (ralentissement naturel) : ≈ 0 W', () => {
    const m = 14, v = 30;
    const decel = (powerExact(v, 1) / (v / 3.6)) / m; // m/s²
    const vPrev2 = v + decel * 2 * 3.6;
    expect(dynamicPower(v, vPrev2, 1, 1, 0, m)).toBeLessThanOrEqual(3);
  });
  test('jamais négative', () => {
    expect(dynamicPower(20, 35, 3, 1, 0, 14)).toBe(0);
  });
  test('pas de capteur de cadence = inconnu ; cadence 0 = 0 W', () => {
    expect(dynamicPower(30, 30, 3, 1, 0, 14, 0)).toBe(0);
    expect(dynamicPower(30, 30, 3, 1, 0, 14, 85)).toBe(estimatePower(30, 3));
  });
  test('accélération impossible (reprise après pause) : terme d\'inertie ignoré', () => {
    expect(dynamicPower(30, 5, 3, 1, 0, 14)).toBe(estimatePower(30, 3));
  });
  test('sans historique : la courbe seule', () => {
    expect(dynamicPower(30, null, 3, 1, 0, 14)).toBe(estimatePower(30, 3));
  });
  test('série : même résultat que pas à pas', () => {
    const speeds = [20, 22, 25, 27, 27, 26, 24];
    const s = dynamicPowerSeries(speeds.map((v) => ({ speed: v, level: 3 })), 1, 0, 14);
    expect(s[0]).toBe(dynamicPower(20, null, 3, 1, 0, 14));
    expect(s[4]).toBe(dynamicPower(27, 25, 3, 1, 0, 14));
  });
});

test('masse équivalente retrouvée à partir de la roue libre de référence', () => {
  expect(equivalentMass(coastTime(1, 14, 0), 1)).toBeCloseTo(14, 6);
});
