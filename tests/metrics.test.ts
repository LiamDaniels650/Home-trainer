import { describe, expect, test } from 'vitest';
import { aerobicEfficiency, fitnessSeries, ftpFromRamp, intensity, normalizedPower, trainingLoad, trailingMean } from '../src/core/metrics';
import { CrankTracker } from '../src/core/csc';

describe('puissance normalisée', () => {
  test('effort constant : égale à la moyenne', () => {
    expect(normalizedPower(Array(600).fill(200))).toBe(200);
  });
  test('fractionné : plus haute que la moyenne', () => {
    const p = Array.from({ length: 1200 }, (_, i) => ((i % 120) < 60 ? 300 : 100));
    expect(normalizedPower(p)!).toBeGreaterThan(200 + 20);
  });
  test('moins de 30 s : pas de valeur', () => { expect(normalizedPower(Array(20).fill(200))).toBeNull(); });
});

describe('intensité et charge', () => {
  test('1 h à la FTP = 100', () => {
    expect(intensity(250, 250)).toBe(1);
    expect(trainingLoad(3600, 250, 250)).toBe(100);
  });
  test('30 min à 80 % = 32', () => { expect(trainingLoad(1800, 200, 250)).toBe(32); });
  test('sans puissance normalisée : 0', () => { expect(trainingLoad(1800, null, 250)).toBe(0); });
});

describe('courbe de forme', () => {
  test('charges quotidiennes → forme, fatigue, fraîcheur', () => {
    const days = new Map<string, number>();
    for (let i = 0; i < 42; i++) days.set(`2026-11-${String(1 + (i % 30)).padStart(2, '0')}`, 0);
    const daily = new Map([['2026-12-01', 100]]);
    const s = fitnessSeries(daily, new Date(2026, 11, 1), new Date(2026, 11, 3));
    expect(s.map((d) => d.day)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
    expect(s[0].ctl).toBeCloseTo(100 / 42, 1);
    expect(s[0].atl).toBeCloseTo(100 / 7, 1);
    expect(s[0].tsb).toBe(0); // fraîcheur = forme − fatigue de la veille
    expect(s[1].tsb).toBeCloseTo(s[0].ctl - s[0].atl, 6);
    expect(s[2].atl).toBeLessThan(s[1].atl);
  });
  test('entraînement régulier : la forme monte', () => {
    const daily = new Map<string, number>();
    const start = new Date(2026, 8, 1);
    for (let i = 0; i < 90; i++) if (i % 2 === 0) { const d = new Date(start); d.setDate(d.getDate() + i); daily.set(d.toISOString().slice(0, 10), 60); }
    const s = fitnessSeries(daily, start, new Date(2026, 10, 29));
    expect(s.at(-1)!.ctl).toBeGreaterThan(s[10].ctl);
  });
});

test('FTP du test rampe = 75 % de la meilleure minute', () => { expect(ftpFromRamp(320)).toBe(240); });

test('efficacité cardio', () => {
  expect(aerobicEfficiency(180, 140)).toBeCloseTo(1.29, 2);
  expect(aerobicEfficiency(180, null)).toBeNull();
});

describe('cadence', () => {
  test('tours de pédalier → tr/min', () => {
    const c = new CrankTracker();
    c.update(10, 0, 0);
    c.update(13, 2048, 2000); // 3 tours en 2 s = 90 tr/min
    expect(c.rpm(2000)).toBeCloseTo(90, 6);
  });
  test('rebouclage 16 bits', () => {
    const c = new CrankTracker();
    c.update(65534, 65000, 0);
    c.update(1, (65000 + 2048) % 65536, 2000);
    expect(c.rpm(2000)).toBeCloseTo(90, 6);
  });
  test('arrêt de pédalage : 0 après 3 s', () => {
    const c = new CrankTracker();
    c.update(10, 0, 0);
    c.update(13, 2048, 2000);
    c.update(13, 2048, 5100);
    expect(c.rpm(5100)).toBe(0);
  });
});

test('moyenne glissante : fenêtre en retard, trous conservés', () => {
  expect(trailingMean([100, 130, 160, 190], 3)).toEqual([100, 115, 130, 160]);
  expect(trailingMean([100, null, 160], 3)).toEqual([100, null, 130]);
});
