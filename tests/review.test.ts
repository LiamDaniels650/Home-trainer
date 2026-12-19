import { describe, expect, test } from 'vitest';
import { bestAttempt, brokenRecords, feelingLabel, isComparable, previousComparable, routeAttempts, stravaDescription, workoutAttempts } from '../src/core/review';
import type { Session } from '../src/core/types';

let n = 0;
function mk(day: number, o: { best?: Partial<Record<'5' | '60' | '300' | '1200', number>>; dur?: number; np?: number; workout?: { id?: string; name: string }; route?: { id: string; done: number; completed?: boolean } } = {}): Session {
  const dur = o.dur ?? 3600;
  return {
    id: 's' + ++n, startedAt: `2026-12-${String(day).padStart(2, '0')}T18:00:00.000Z`, samples: [],
    summary: { durationS: dur, distanceM: 30000, avgSpeed: 30, maxSpeed: 40, avgHr: 140, maxHr: 170, avgPower: 180, maxPower: 400,
      best: { '5': null, '60': null, '300': null, '1200': null, ...o.best }, hrZonesS: [0, 0, 0, 0, 0], np: o.np },
    ...(o.workout ? { workout: { id: o.workout.id, name: o.workout.name, ftp: 200, steps: [], results: [] } } : {}),
    ...(o.route ? { route: { id: o.route.id, name: 'Col', distanceM: 20000, gainM: 500, routeDistM: o.route.done, gainDoneM: 0, completed: !!o.route.completed } } : {}),
  } as Session;
}

describe('records battus', () => {
  test('par rapport aux séances précédentes seulement', () => {
    const a = mk(1, { best: { '5': 500, '60': 300 } });
    const b = mk(5, { best: { '5': 520, '60': 290, '300': 250 } });
    const later = mk(9, { best: { '5': 900 } });
    expect(brokenRecords(b, [a, b, later])).toEqual([{ key: '5', watts: 520, previous: 500 }]);
  });
  test('première séance : aucun « record »', () => {
    const a = mk(1, { best: { '5': 500 } });
    expect(brokenRecords(a, [a])).toEqual([]);
  });
});

describe('séance comparable', () => {
  test('même séance guidée, par id ou par nom', () => {
    const s = mk(10, { workout: { id: 'preset-seuil', name: 'Seuil' } });
    expect(isComparable(s, mk(1, { workout: { id: 'preset-seuil', name: 'Autre nom' } }))).toBe(true);
    expect(isComparable(s, mk(1, { workout: { id: 'preset-vo2', name: 'Seuil' } }))).toBe(false);
    expect(isComparable(s, mk(1, { workout: { name: 'Seuil' } }))).toBe(true);
    expect(isComparable(s, mk(1))).toBe(false);
  });
  test('même route', () => {
    const s = mk(10, { route: { id: 'r1', done: 1000 } });
    expect(isComparable(s, mk(1, { route: { id: 'r1', done: 500 } }))).toBe(true);
    expect(isComparable(s, mk(1, { route: { id: 'r2', done: 500 } }))).toBe(false);
  });
  test('séance libre de durée proche (±25 %)', () => {
    const s = mk(10, { dur: 3600 });
    expect(isComparable(s, mk(1, { dur: 2800 }))).toBe(true);
    expect(isComparable(s, mk(1, { dur: 2600 }))).toBe(false);
    expect(isComparable(s, mk(1, { dur: 3600, workout: { name: 'x' } }))).toBe(false);
  });
  test('la plus récente avant la séance', () => {
    const old = mk(1), mid = mk(4), s = mk(10), after = mk(12);
    expect(previousComparable(s, [old, mid, s, after])!.id).toBe(mid.id);
    expect(previousComparable(old, [old, mid])).toBeNull();
  });
});

test('description Strava', () => {
  const s = { ...mk(3, { np: 210 }), feeling: 7, comment: '  Jambes lourdes  ' };
  expect(stravaDescription(s, 72)).toBe('Ressenti : 7/10 (difficile)\nJambes lourdes\nCharge 72, puissance normalisée 210 W. Puissance estimée, Elite Novo Force.');
  expect(stravaDescription(mk(3), 40)).toBe('Charge 40. Puissance estimée, Elite Novo Force.');
  expect(feelingLabel(1)).toBe('très facile');
  expect(feelingLabel(10)).toBe('épuisant');
});

describe('tentatives', () => {
  test('séance guidée : puissance normalisée sinon moyenne, dans l\'ordre', () => {
    const w = { id: 'preset-seuil', name: 'Seuil' };
    const list = [mk(8, { workout: w, np: 220 }), mk(2, { workout: { name: 'Seuil' } }), mk(5, { workout: { id: 'x', name: 'Seuil' } })];
    const a = workoutAttempts(w, list);
    expect(a.map((x) => x.watts)).toEqual([180, 220]);
    expect(bestAttempt(a)!.watts).toBe(220);
  });
  test('route : part parcourue, vitesse sur la route, meilleure = terminée la plus rapide', () => {
    const list = [mk(1, { route: { id: 'r1', done: 15000 } }), mk(3, { route: { id: 'r1', done: 20000, completed: true }, dur: 3600 }), mk(6, { route: { id: 'r1', done: 20000, completed: true }, dur: 3000 })];
    const a = routeAttempts('r1', list);
    expect(a.map((x) => x.done)).toEqual([0.75, 1, 1]);
    expect(a[1].routeKmh).toBe(20);
    expect(a[2].routeKmh).toBe(24);
    expect(bestAttempt(a)!.id).toBe(list[2].id);
  });
});
