import { describe, expect, test } from 'vitest';
import { CURVE_DURATIONS, bestCurve, sessionCurve } from '../src/core/powercurve';
import { POWER_ZONE_NAMES, powerZone, powerZoneTimes } from '../src/core/zones';
import { weekProgress } from '../src/core/goals';
import { suggestWorkout } from '../src/core/coach';
import { PRESETS } from '../src/core/workout';
import type { Session } from '../src/core/types';

function mk(id: string, daysAgo: number, powers: number[], opts: { workoutId?: string; ftp?: number; now?: Date } = {}): Session {
  const now = opts.now ?? new Date(2026, 11, 17, 18);
  const d = new Date(now); d.setDate(d.getDate() - daysAgo);
  const np = powers.length >= 30 ? Math.round((powers.reduce((a, p) => a + p ** 4, 0) / powers.length) ** 0.25) : null;
  return {
    id, startedAt: d.toISOString(), ftp: opts.ftp ?? 200,
    samples: powers.map((p, i) => ({ t: i + 1, distM: i * 8, speed: 30, hr: null, power: p, level: 2 })),
    summary: { durationS: powers.length, distanceM: powers.length * 8, avgSpeed: 30, maxSpeed: 30, avgHr: null, maxHr: null, avgPower: 0, maxPower: 0,
      best: { '5': null, '60': null, '300': null, '1200': null }, hrZonesS: [0, 0, 0, 0, 0], np },
    ...(opts.workoutId ? { workout: { id: opts.workoutId, name: 'x', ftp: 200, steps: [], results: [] } } : {}),
  };
}

describe('courbe de puissance', () => {
  test('durées de 5 s à 1 h', () => {
    expect(CURVE_DURATIONS[0]).toBe(5);
    expect(CURVE_DURATIONS.at(-1)).toBe(3600);
  });
  test("meilleures moyennes d'une séance", () => {
    const p = [...Array(60).fill(300), ...Array(540).fill(150)];
    const c = sessionCurve(p);
    expect(c[CURVE_DURATIONS.indexOf(5)]).toBe(300);
    expect(c[CURVE_DURATIONS.indexOf(60)]).toBe(300);
    expect(c[CURVE_DURATIONS.indexOf(600)]).toBe(165);
    expect(c[CURVE_DURATIONS.indexOf(1200)]).toBeNull();
  });
  test('meilleure valeur toutes séances, avec la séance concernée', () => {
    const now = new Date(2026, 11, 17, 18);
    const list = [mk('a', 2, Array(120).fill(220), { now }), mk('b', 100, Array(120).fill(260), { now })];
    const all = bestCurve(list);
    const i60 = CURVE_DURATIONS.indexOf(60);
    expect(all.values[i60]).toBe(260);
    expect(all.ids[i60]).toBe('b');
    const recent = bestCurve(list, (s) => Date.parse(s.startedAt) > now.getTime() - 90 * 86400000);
    expect(recent.values[i60]).toBe(220);
  });
});

describe('zones de puissance', () => {
  test('7 zones selon la FTP', () => {
    expect(POWER_ZONE_NAMES).toHaveLength(7);
    expect(powerZone(100, 200)).toBe(0); // 50 %
    expect(powerZone(140, 200)).toBe(1); // 70 %
    expect(powerZone(170, 200)).toBe(2); // 85 %
    expect(powerZone(200, 200)).toBe(3); // 100 %
    expect(powerZone(230, 200)).toBe(4); // 115 %
    expect(powerZone(280, 200)).toBe(5); // 140 %
    expect(powerZone(320, 200)).toBe(6); // 160 %
  });
  test('temps par zone, roue libre exclue', () => {
    expect(powerZoneTimes([0, 100, 100, 200, 320], 200)).toEqual([2, 0, 0, 1, 0, 0, 1]);
  });
});

test('progression de la semaine (depuis lundi)', () => {
  const now = new Date(2026, 11, 17, 18); // jeudi
  const list = [mk('a', 1, Array(3600).fill(200), { now }), mk('b', 2, Array(1800).fill(200), { now }), mk('c', 5, Array(3600).fill(200), { now })];
  expect(weekProgress(list, now, 200)).toEqual({ count: 2, hours: 1.5, load: 150 });
});

describe('séance du jour', () => {
  const now = new Date(2026, 11, 17, 8);
  const ids = new Set(PRESETS.map((p) => p.id));
  const steady = (days: number[], p: number) => days.map((d, i) => mk('s' + i, d, Array(3600).fill(p), { now }));

  test('aucune activité : séance découverte', () => {
    const s = suggestWorkout([], 200, now);
    expect(s.workoutId).toBe('preset-decouverte');
  });
  test('séance très dure hier : récupération', () => {
    const s = suggestWorkout([mk('h', 1, Array(3600).fill(190), { now })], 200, now);
    expect(s.level).toBe('facile');
    expect(s.workoutId).toBe('preset-recup');
    expect(s.reason).toMatch(/hier/i);
  });
  test('grosse fatigue accumulée : repos', () => {
    const s = suggestWorkout(steady([1, 2, 3, 4, 5, 6, 7], 185).map((x, i) => ({ ...x, id: 'f' + i, startedAt: new Date(now.getTime() - (i + 1.6) * 86400000).toISOString() })), 200, now);
    expect(s.level).toBe('repos');
    expect(s.workoutId).toBeNull();
  });
  test('frais et pas de test de FTP depuis 6 semaines : test', () => {
    const s = suggestWorkout(steady([10, 20, 30, 40, 50], 140), 200, now);
    expect(s.workoutId).toBe('preset-ftp-ramp');
  });
  test('frais avec test récent : séance dure', () => {
    const list = [...steady([10, 20, 30], 140), mk('t', 15, Array(1200).fill(150), { workoutId: 'preset-ftp-ramp', now })];
    const s = suggestWorkout(list, 200, now);
    expect(s.level).toBe('dur');
    expect(['preset-seuil', 'preset-vo2']).toContain(s.workoutId);
  });
  test('propose toujours une séance prête à l\'emploi existante', () => {
    for (const list of [[], steady([3, 5], 150), steady([1, 2, 3], 120)]) {
      const s = suggestWorkout(list, 200, now);
      if (s.workoutId) expect(ids.has(s.workoutId)).toBe(true);
    }
  });
});

describe('sorties dehors dans la séance du jour et les objectifs', () => {
  const now = new Date(2026, 11, 17, 18);
  const hard = { startedAt: new Date(2026, 11, 17, 9).toISOString(), durationS: 7200, load: 140, intensity: 0.9 };
  test('une sortie dehors intense hier ou aujourd\'hui → récupération', () => {
    const list = [mk('a', 5, Array(1800).fill(150), { now })];
    expect(suggestWorkout(list, 200, now).workoutId).not.toBe('preset-recup');
    expect(suggestWorkout(list, 200, now, [hard]).workoutId).toBe('preset-recup');
  });
  test('sans séance mais avec des sorties dehors : pas la séance découverte', () => {
    const easy = { ...hard, startedAt: new Date(2026, 11, 10).toISOString(), intensity: 0.6, load: 60 };
    expect(suggestWorkout([], 200, now, [easy]).workoutId).not.toBe('preset-decouverte');
  });
  test('les objectifs de la semaine comptent les sorties dehors', () => {
    const list = [mk('a', 1, Array(3600).fill(200), { now })];
    const before = weekProgress(list, now, 200);
    const after = weekProgress(list, now, 200, [hard, { ...hard, startedAt: new Date(2026, 11, 1).toISOString() }]);
    expect(after.count).toBe(before.count + 1);
    expect(after.hours).toBeCloseTo(before.hours + 2, 1);
    expect(after.load).toBe(before.load + 140);
  });
});
