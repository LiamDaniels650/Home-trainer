import { expect, test } from 'vitest';
import { personalRecords, weeklyTotals } from '../src/core/stats';
import type { Session } from '../src/core/types';

function sess(id: string, startedAt: string, durationS: number, distanceM: number, best5: number | null): Session {
  return {
    id, startedAt, samples: [],
    summary: { durationS, distanceM, avgSpeed: 0, maxSpeed: 0, avgHr: null, maxHr: null, avgPower: 0, maxPower: 0,
      best: { '5': best5, '60': null, '300': null, '1200': null }, hrZonesS: [0, 0, 0, 0, 0] },
  };
}

test('totaux semaine (depuis lundi) et mois', () => {
  // mardi 17 novembre 2026, heure locale
  const now = new Date(2026, 10, 17, 20, 0);
  const list = [
    sess('a', new Date(2026, 10, 16, 8, 0).toISOString(), 3600, 30000, null), // lundi
    sess('b', new Date(2026, 10, 15, 8, 0).toISOString(), 1800, 15000, null), // dimanche (semaine passée)
    sess('c', new Date(2026, 9, 30, 8, 0).toISOString(), 1000, 5000, null), // octobre
  ];
  const t = weeklyTotals(list, now);
  expect(t.week).toEqual({ count: 1, durationS: 3600, distanceM: 30000 });
  expect(t.month).toEqual({ count: 2, durationS: 5400, distanceM: 45000 });
});

test('records : meilleure valeur toutes séances', () => {
  const r = personalRecords([sess('a', '2026-11-01T00:00:00Z', 1, 1, 300), sess('b', '2026-11-02T00:00:00Z', 1, 1, 450), sess('c', '2026-11-03T00:00:00Z', 1, 1, null)]);
  expect(r['5']).toEqual({ watts: 450, sessionId: 'b' });
  expect(r['60']).toBeNull();
});

import { dailyLoads, efficiencyTrend, sessionLoad } from '../src/core/stats';
import { PRESETS } from '../src/core/workout';

function withNp(id: string, startedAt: string, durationS: number, np: number | null, avgHr: number | null, ftp?: number): Session {
  const s = sess(id, startedAt, durationS, 1000, null);
  return { ...s, ftp, summary: { ...s.summary, np, avgHr } };
}

test("charge d'une séance : FTP de la séance, sinon FTP actuelle", () => {
  expect(sessionLoad(withNp('a', '2026-12-01T10:00:00Z', 3600, 250, null, 250), 200)).toBe(100);
  expect(sessionLoad(withNp('b', '2026-12-01T10:00:00Z', 3600, 200, null), 200)).toBe(100);
  expect(sessionLoad(withNp('c', '2026-12-01T10:00:00Z', 3600, null, null), 200)).toBe(0);
});

test('charges additionnées par jour', () => {
  const m = dailyLoads([
    withNp('a', new Date(2026, 11, 1, 9).toISOString(), 3600, 200, null),
    withNp('b', new Date(2026, 11, 1, 18).toISOString(), 1800, 200, null),
  ], 200);
  expect(m.get('2026-12-01')).toBe(150);
});

test("efficacité cardio : séances d'endurance seulement, de la plus ancienne à la plus récente", () => {
  const list = [
    withNp('dur', new Date(2026, 11, 3).toISOString(), 3600, 150, 130), // endurance : retenue
    withNp('court', new Date(2026, 11, 2).toISOString(), 600, 150, 130), // trop courte
    withNp('fort', new Date(2026, 11, 1).toISOString(), 3600, 190, 170), // intensité 0,95 : exclue
    withNp('sansfc', new Date(2026, 10, 30).toISOString(), 3600, 150, null),
    withNp('ancienne', new Date(2026, 10, 20).toISOString(), 3600, 140, 135),
  ];
  const t = efficiencyTrend(list, 200);
  expect(t.map((p) => p.id)).toEqual(['ancienne', 'dur']);
  expect(t[1].ef).toBeCloseTo(150 / 130, 6);
});

test('séance prête à l\'emploi : test de FTP en rampe', () => {
  const w = PRESETS.find((p) => p.id === 'preset-ftp-ramp')!;
  expect(w.name).toMatch(/FTP/);
  const ramp = w.steps.filter((s) => s.kind === 'work' && s.durationS >= 60); // les accélérations de 10 s font partie de l'échauffement
  expect(ramp.every((s) => s.durationS === 60)).toBe(true);
  expect(ramp[0].pct).toBe(50);
  expect(ramp.at(-1)!.pct).toBe(200);
  expect(ramp[1].pct - ramp[0].pct).toBe(10);
});
