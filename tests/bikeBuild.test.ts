import { describe, expect, test } from 'vitest';
import { BIKE_TYPES, DURATIONS, buildBikeWorkout, categoryOfWorkoutId, type BikeType } from '../src/core/bikeBuild';

const total = (w: { steps: { durationS: number }[] }) => w.steps.reduce((a, s) => a + s.durationS, 0);
const works = (w: { steps: { kind: string; pct: number; durationS: number; lowCadence?: boolean }[] }, pct: number) => w.steps.filter((s) => s.kind === 'work' && s.pct === pct);

describe('durée choisie', () => {
  test('la durée totale est exactement celle choisie, pour chaque type', () => {
    for (const t of Object.keys(BIKE_TYPES) as BikeType[]) {
      if (t === 'ramp') continue;
      for (const m of DURATIONS) expect(total(buildBikeWorkout(t, m)), `${t} ${m}`).toBe(m * 60);
    }
  });
  test('seuil 60 min : 2 × 20 min à 97 %, récupération 5 min', () => {
    const w = buildBikeWorkout('seuil', 60);
    expect(works(w, 97).map((s) => s.durationS)).toEqual([1200, 1200]);
    expect(w.steps.filter((s) => s.kind === 'rest').map((s) => [s.durationS, s.pct])).toEqual([[300, 55]]);
    expect(w.short).toBe(false);
    expect(w.id).toBe('coach-seuil');
    expect(w.name).toBe('Seuil 1 h');
  });
  test('seuil 120 min : au plus 3 répétitions de 20 min, le reste en endurance', () => {
    const w = buildBikeWorkout('seuil', 120);
    expect(works(w, 97).map((s) => s.durationS)).toEqual([1200, 1200, 1200]);
    expect(works(w, 65).length).toBe(1);
  });
  test('30 min de seuil : format court, intensité gardée', () => {
    const w = buildBikeWorkout('seuil', 30);
    expect(w.short).toBe(true);
    expect(works(w, 97).length).toBeGreaterThanOrEqual(1);
  });
  test('l\'intensité des efforts ne baisse jamais avec la durée', () => {
    for (const m of DURATIONS) {
      expect(works(buildBikeWorkout('vo2', m), 115).length).toBeGreaterThanOrEqual(m === 30 ? 3 : 4);
      expect(buildBikeWorkout('sweetspot', m).steps.filter((s) => s.kind === 'work' && s.pct !== 65).every((s) => s.pct === 90)).toBe(true);
    }
  });
  test('sur-sous : alternance 105 / 90 %', () => {
    const w = buildBikeWorkout('sursous', 60);
    expect(works(w, 105).length).toBe(works(w, 90).length);
    expect(works(w, 105).length).toBeGreaterThanOrEqual(4);
  });
  test('semaine allégée : une répétition de moins', () => {
    expect(works(buildBikeWorkout('seuil', 90), 97).length).toBe(3);
    expect(works(buildBikeWorkout('seuil', 90, true), 97).length).toBe(2);
  });
  test('sortie longue : blocs de 10 min à 80 %, aucun en semaine allégée', () => {
    expect(works(buildBikeWorkout('longue', 120), 80).map((s) => s.durationS)).toEqual([600, 600, 600]);
    expect(works(buildBikeWorkout('longue', 120, true), 80)).toEqual([]);
  });
  test('test de FTP : durée fixe', () => {
    expect(buildBikeWorkout('ramp', 30).id).toBe('preset-ftp-ramp');
  });
});

test('catégories, y compris les séances d\'avant le coach', () => {
  expect(categoryOfWorkoutId('coach-force')).toBe('montee');
  expect(categoryOfWorkoutId('coach-accel')).toBe('plat');
  expect(categoryOfWorkoutId('preset-seuil')).toBe('montee');
  expect(categoryOfWorkoutId('preset-ftp-ramp')).toBe('montee');
  expect(categoryOfWorkoutId('preset-sweetspot')).toBe('plat');
  expect(categoryOfWorkoutId('preset-endurance-longue')).toBe('longue');
  expect(categoryOfWorkoutId('preset-endurance')).toBe('bonus');
  expect(categoryOfWorkoutId('ma-seance')).toBeNull();
  expect(categoryOfWorkoutId(undefined)).toBeNull();
});

describe('paliers', () => {
  test('palier 1 : effort total plafonné, le reste en endurance', () => {
    const w = buildBikeWorkout('seuil', 60, false, 1);
    expect(works(w, 97).map((s) => s.durationS)).toEqual([720, 720]);
    expect(total(w)).toBe(3600);
    expect(w.stage).toBe(1);
    expect(w.cap).toBe(24);
  });
  test('palier 8 : comme sans palier', () => {
    expect(works(buildBikeWorkout('seuil', 60, false, 8), 97).map((s) => s.durationS)).toEqual([1200, 1200]);
  });
  test('total exact pour chaque type, palier et durée', () => {
    for (const t of Object.keys(BIKE_TYPES) as BikeType[]) {
      if (t === 'ramp') continue;
      for (const m of DURATIONS) for (const st of [1, 4, 8]) expect(total(buildBikeWorkout(t, m, false, st)), `${t} ${m} ${st}`).toBe(m * 60);
    }
  });
  test('force : efforts en cadence basse', () => {
    const w = buildBikeWorkout('force', 60, false, 2);
    expect(works(w, 88).length).toBeGreaterThanOrEqual(2);
    expect(works(w, 88).every((s) => s.lowCadence)).toBe(true);
    expect(w.steps.filter((s) => s.pct !== 88).some((s) => s.lowCadence)).toBe(false);
  });
});
