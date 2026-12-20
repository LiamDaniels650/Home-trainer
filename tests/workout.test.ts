import { referenceSpeed, workoutLevel } from '../src/core/workout';
import { describe, expect, test } from 'vitest';
import { estimatePower } from '../src/core/power';
import {
  PRESETS, expandRepeat, powerStatus, speedForPower, stepAt, stepResults, suggestFtp, targetWatts, totalDuration,
} from '../src/core/workout';
import type { Sample, WorkoutStep } from '../src/core/types';

const steps: WorkoutStep[] = [
  { durationS: 60, kind: 'warmup', pct: 50 },
  { durationS: 30, kind: 'work', pct: 100 },
  { durationS: 30, kind: 'rest', pct: 50 },
];

describe('stepAt', () => {
  test('début', () => { expect(stepAt(steps, 0)).toMatchObject({ index: 0, remainingS: 60, next: steps[1] }); });
  test('fin de la première étape', () => { expect(stepAt(steps, 59)).toMatchObject({ index: 0, remainingS: 1 }); });
  test('changement d\'étape', () => { expect(stepAt(steps, 60)).toMatchObject({ index: 1, remainingS: 30 }); });
  test('dernière étape : pas de suivante', () => { expect(stepAt(steps, 100)).toMatchObject({ index: 2, remainingS: 20, next: null }); });
  test('séance terminée', () => { expect(stepAt(steps, 120)).toBeNull(); });
  test('durée totale', () => { expect(totalDuration(steps)).toBe(120); });
});

describe('cibles', () => {
  test('watts depuis % FTP', () => { expect(targetWatts(88, 250)).toBe(220); });
  test('vitesse à tenir = inverse de la puissance estimée', () => {
    const v = speedForPower(184, 3, 1);
    expect(v).toBeCloseTo(30, 1); // tableau Elite : 184 W à 30 km/h au niveau 3
    expect(Math.abs(estimatePower(v, 3, 1) - 184)).toBeLessThanOrEqual(1);
  });
  test('vitesse à tenir avec calibration', () => {
    const v = speedForPower(250, 5, 1.1);
    expect(Math.abs(estimatePower(v, 5, 1.1) - 250)).toBeLessThanOrEqual(1);
  });
  test('vitesse à tenir pour 0 W = 0', () => { expect(speedForPower(0, 3, 1)).toBe(0); });
  test('vitesse à tenir au-delà du tableau (60 km/h)', () => {
    const v = speedForPower(600, 3, 1);
    expect(v).toBeGreaterThan(60);
    expect(Math.abs(estimatePower(v, 3, 1) - 600)).toBeLessThanOrEqual(1);
  });
  test('statut de puissance ±5 %', () => {
    expect(powerStatus(200, 200)).toBe('ok');
    expect(powerStatus(190, 200)).toBe('ok');
    expect(powerStatus(189, 200)).toBe('low');
    expect(powerStatus(211, 200)).toBe('high');
  });
  test('FTP suggérée = 95 % du record 20 min', () => {
    expect(suggestFtp(240)).toBe(228);
    expect(suggestFtp(null)).toBeNull();
  });
});

test('répéter un bloc effort + récup', () => {
  const r = expandRepeat({ durationS: 240, kind: 'work', pct: 110 }, { durationS: 180, kind: 'rest', pct: 55 }, 3);
  expect(r).toHaveLength(6);
  expect(r.map((s) => s.kind)).toEqual(['work', 'rest', 'work', 'rest', 'work', 'rest']);
});

test('résultats par étape', () => {
  const mk = (t: number, step: number, power: number, hr: number | null): Sample => ({ t, distM: t, speed: 30, hr, power, level: 3, step });
  const samples = [mk(1, 0, 100, 120), mk(2, 0, 120, null), mk(3, 1, 300, 160), mk(4, 1, 310, 170)];
  expect(stepResults(samples, steps)).toEqual([
    { durationS: 2, avgPower: 110, avgHr: 120 },
    { durationS: 2, avgPower: 305, avgHr: 165 },
    { durationS: 0, avgPower: null, avgHr: null },
  ]);
});

test('séances prêtes à l\'emploi valides', () => {
  expect(PRESETS.length).toBeGreaterThanOrEqual(6);
  for (const w of PRESETS) {
    expect(w.builtin).toBe(true);
    expect(w.steps.length).toBeGreaterThan(0);
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    for (const s of w.steps) { expect(s.durationS).toBeGreaterThan(0); expect(s.pct).toBeGreaterThan(0); }
  }
});

describe('manette conseillée pendant une séance guidée', () => {
  const vref = referenceSpeed(200, 3);
  test('vitesse de référence : 75 % de la FTP au niveau habituel', () => {
    expect(vref).toBeCloseTo(speedForPower(150, 3), 5);
  });
  test('cible tenable au niveau actuel : on garde le niveau', () => {
    expect(workoutLevel(160, 3, vref, false)).toBe(3);
  });
  test('cible bien plus forte : niveau plus dur, vitesse proche de la référence', () => {
    const l = workoutLevel(320, 3, vref, false);
    expect(l).toBeGreaterThan(3);
    expect(speedForPower(320, l)).toBeLessThanOrEqual(vref * 1.25);
  });
  test('cadence basse : manette plus dure qu\'en cadence normale', () => {
    expect(workoutLevel(176, 3, vref, true)).toBeGreaterThan(workoutLevel(176, 3, vref, false));
  });
  test('toujours entre 1 et 8', () => {
    expect(workoutLevel(2000, 3, vref, true)).toBeLessThanOrEqual(8);
    expect(workoutLevel(20, 8, vref, false)).toBeGreaterThanOrEqual(1);
  });
});

describe('test en rampe', () => {
  const ramp = PRESETS.find((p) => p.id === 'preset-ftp-ramp')!;
  test('échauffement progressif et 2 accélérations de 10 s avant la rampe', () => {
    const firstRamp = ramp.steps.findIndex((s) => s.durationS === 60 && s.pct === 50 && s.kind === 'work');
    const before = ramp.steps.slice(0, firstRamp);
    expect(before.reduce((a, s) => a + s.durationS, 0)).toBe(12 * 60);
    expect(before.filter((s) => s.durationS === 10 && s.pct === 120)).toHaveLength(2);
    expect(before.filter((s) => s.kind === 'warmup').map((s) => s.pct)).toEqual([45, 55, 65, 75]);
    expect(ramp.steps.slice(firstRamp, firstRamp + 16).map((s) => s.pct)).toEqual([50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200]);
  });
  test('la rampe va jusqu\'à 200 % : on s\'arrête avant la fin, même en ayant progressé', () => {
    expect(Math.max(...ramp.steps.map((s) => s.pct))).toBe(200);
  });
});
