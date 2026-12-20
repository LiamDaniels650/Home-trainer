import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, test } from 'vitest';
import * as db from '../src/io/db';
import type { Draft, Session } from '../src/core/types';

beforeEach(async () => {
  await db._closeForTests();
  globalThis.indexedDB = new IDBFactory();
});

const summary = { durationS: 1, distanceM: 8, avgSpeed: 30, maxSpeed: 30, avgHr: null, maxHr: null, avgPower: 213, maxPower: 213,
  best: { '5': null, '60': null, '300': null, '1200': null }, hrZonesS: [0, 0, 0, 0, 0] };
const sess = (id: string, startedAt: string): Session => ({ id, startedAt, samples: [{ t: 1, distM: 8, speed: 30, hr: null, power: 213, level: 3 }], summary });

test('réglages par défaut', async () => {
  expect(await db.getSettings()).toEqual({ circumferenceMm: 2105, defaultLevel: 3, hrMax: 190, calib: 1, autoPause: true, ftp: 200, massKg: 80, offsetN: 0 });
});

test('réglages : sauvegarde', async () => {
  const s = await db.getSettings();
  await db.saveSettings({ ...s, hrMax: 185 });
  expect((await db.getSettings()).hrMax).toBe(185);
});

test('séances : aller-retour, tri récentes d\'abord, suppression', async () => {
  await db.saveSession(sess('a', '2026-11-01T10:00:00Z'));
  await db.saveSession(sess('b', '2026-11-02T10:00:00Z'));
  expect((await db.listSessions()).map((s) => s.id)).toEqual(['b', 'a']);
  expect(await db.getSession('a')).toEqual(sess('a', '2026-11-01T10:00:00Z'));
  await db.deleteSession('a');
  expect(await db.getSession('a')).toBeUndefined();
});

test('brouillon', async () => {
  const d: Draft = { id: 'x', startedAt: '2026-11-17T10:00:00Z', level: 3, calib: 1, hrMax: 190, autoPause: false, paused: false, samples: [] };
  expect(await db.getDraft()).toBeNull();
  await db.saveDraft(d);
  expect(await db.getDraft()).toEqual(d);
  await db.clearDraft();
  expect(await db.getDraft()).toBeNull();
});

test('export / import sans doublon, sans secrets Strava', async () => {
  const s = await db.getSettings();
  await db.saveSettings({ ...s, strava: { clientId: '123', clientSecret: 'SECRET', accessToken: 'TOK', refreshToken: 'REF', expiresAt: 1 } });
  await db.saveSession(sess('a', '2026-11-01T10:00:00Z'));
  await db.saveSession(sess('b', '2026-11-02T10:00:00Z'));
  const json = await db.exportAll();
  expect(json).not.toContain('SECRET');
  expect(json).not.toContain('TOK');
  expect(json).not.toContain('REF');

  await db._closeForTests();
  globalThis.indexedDB = new IDBFactory();
  expect(await db.importAll(json)).toEqual({ added: 2, skipped: 0 });
  expect(await db.importAll(json)).toEqual({ added: 0, skipped: 2 });
  expect(await db.listSessions()).toHaveLength(2);
});

test('import invalide refusé sans rien modifier', async () => {
  await db.saveSession(sess('a', '2026-11-01T10:00:00Z'));
  await expect(db.importAll('pas du json')).rejects.toThrow(/fichier/i);
  await expect(db.importAll(JSON.stringify({ app: 'autre' }))).rejects.toThrow(/fichier/i);
  await expect(db.importAll(JSON.stringify({ app: 'home-trainer', version: 1, sessions: [{ id: 1 }] }))).rejects.toThrow(/fichier/i);
  expect(await db.listSessions()).toHaveLength(1);
});

test('séances guidées perso : enregistrer, lister, supprimer', async () => {
  const w = { id: 'w1', name: 'Mon fractionné', steps: [{ durationS: 60, kind: 'work' as const, pct: 100 }] };
  await db.saveWorkout(w);
  expect(await db.listWorkouts()).toEqual([w]);
  await db.deleteWorkout('w1');
  expect(await db.listWorkouts()).toEqual([]);
});

test('les séances guidées perso sont dans la sauvegarde', async () => {
  await db.saveWorkout({ id: 'w1', name: 'A', steps: [{ durationS: 60, kind: 'work', pct: 100 }] });
  const json = await db.exportAll();
  await db._closeForTests();
  globalThis.indexedDB = new IDBFactory();
  await db.importAll(json);
  expect((await db.listWorkouts()).map((w) => w.id)).toEqual(['w1']);
});

test('import : le résumé est recalculé à partir des échantillons', async () => {
  const bad = { ...sess('z', '2026-11-03T10:00:00Z'), summary: {} };
  await db.importAll(JSON.stringify({ app: 'home-trainer', version: 1, sessions: [bad] }));
  const s = await db.getSession('z');
  expect(s!.summary.distanceM).toBe(8);
  expect(s!.summary.best).toEqual({ '5': null, '60': null, '300': null, '1200': null });
  expect(s!.summary.hrZonesS).toHaveLength(5);
});

test('import : échantillons invalides refusés', async () => {
  const bad = { ...sess('z', '2026-11-03T10:00:00Z'), samples: [{ t: 'x' }] };
  await expect(db.importAll(JSON.stringify({ app: 'home-trainer', version: 1, sessions: [bad] }))).rejects.toThrow(/fichier/i);
});

test('migration : une base v1 existante garde ses séances', async () => {
  const { openDB } = await import('idb');
  await db._closeForTests();
  globalThis.indexedDB = new IDBFactory();
  const v1 = await openDB('home-trainer', 1, { upgrade(d) { d.createObjectStore('sessions', { keyPath: 'id' }); d.createObjectStore('kv'); } });
  await v1.put('sessions', sess('old', '2026-10-01T10:00:00Z'));
  v1.close();
  expect((await db.listSessions()).map((s) => s.id)).toEqual(['old']);
  expect(await db.listWorkouts()).toEqual([]);
});

test('import : résultats de séance guidée recalculés', async () => {
  const g = { ...sess('g', '2026-11-03T10:00:00Z'), powerModel: 3, samples: [{ t: 1, distM: 8, speed: 30, hr: 150, power: 220, level: 3, step: 0 }],
    workout: { name: 'W', ftp: 250, steps: [{ durationS: 60, kind: 'work', pct: 90 }], results: 'abîmé' } };
  await db.importAll(JSON.stringify({ app: 'home-trainer', version: 1, sessions: [g] }));
  expect((await db.getSession('g'))!.workout!.results).toEqual([{ durationS: 1, avgPower: 220, avgHr: 150 }]);
});

const route = { id: 'r1', name: 'Col', distanceM: 1000, gainM: 50, hasElevation: true,
  points: [{ lat: 45, lon: 6, ele: 100, d: 0 }, { lat: 45.009, lon: 6, ele: 150, d: 1000 }] };

test('routes : enregistrer, lister, supprimer', async () => {
  await db.saveRoute(route);
  expect(await db.listRoutes()).toEqual([route]);
  await db.deleteRoute('r1');
  expect(await db.listRoutes()).toEqual([]);
});

test('les routes sont dans la sauvegarde', async () => {
  await db.saveRoute(route);
  const json = await db.exportAll();
  await db._closeForTests();
  globalThis.indexedDB = new IDBFactory();
  await db.importAll(json);
  expect((await db.listRoutes()).map((r) => r.id)).toEqual(['r1']);
});

test('import : route invalide refusée', async () => {
  const bad = { ...route, points: [{ lat: 'x' }] };
  await expect(db.importAll(JSON.stringify({ app: 'home-trainer', version: 1, sessions: [], routes: [bad] }))).rejects.toThrow(/fichier/i);
});

test('import : séance sur route conservée', async () => {
  const s = { ...sess('sr', '2026-11-03T10:00:00Z'),
    samples: [{ t: 1, distM: 8, speed: 30, hr: null, power: 213, level: 3, routeDistM: 5, vSpeed: 18, lat: 45, lon: 6, ele: 100 }],
    route: { id: 'r1', name: 'Col', distanceM: 1000, gainM: 50, routeDistM: 5, gainDoneM: 0, completed: false } };
  await db.importAll(JSON.stringify({ app: 'home-trainer', version: 1, sessions: [s] }));
  const back = await db.getSession('sr');
  expect(back!.route).toEqual(s.route);
  expect(back!.samples[0].lat).toBe(45);
});

test('migration : une base v2 existante garde ses séances guidées', async () => {
  const { openDB } = await import('idb');
  await db._closeForTests();
  globalThis.indexedDB = new IDBFactory();
  const v2 = await openDB('home-trainer', 2, { upgrade(d) {
    d.createObjectStore('sessions', { keyPath: 'id' }); d.createObjectStore('kv'); d.createObjectStore('workouts', { keyPath: 'id' });
  } });
  await v2.put('workouts', { id: 'w', name: 'W', steps: [] });
  v2.close();
  expect((await db.listWorkouts()).map((w) => w.id)).toEqual(['w']);
  expect(await db.listRoutes()).toEqual([]);
});

test('import : champs de route des échantillons vérifiés', async () => {
  const s = { ...sess('b1', '2026-11-03T10:00:00Z'), samples: [{ t: 1, distM: 8, speed: 30, hr: null, power: 213, level: 3, lat: 'x' }] };
  await expect(db.importAll(JSON.stringify({ app: 'home-trainer', version: 1, sessions: [s] }))).rejects.toThrow(/fichier/i);
});

test('import : route de séance de longueur nulle ignorée', async () => {
  const s = { ...sess('b2', '2026-11-03T10:00:00Z'), route: { id: 'r', name: 'R', distanceM: 0, gainM: 0, routeDistM: 0, gainDoneM: 0, completed: false } };
  await db.importAll(JSON.stringify({ app: 'home-trainer', version: 1, sessions: [s] }));
  expect((await db.getSession('b2'))!.route).toBeUndefined();
});

describe('recalcul avec la courbe Elite', () => {
  const old = (id: string): Session => ({
    id, startedAt: '2026-11-20T10:00:00Z',
    samples: [
      { t: 1, distM: 8.3, speed: 30, hr: 140, power: 213, level: 3, step: 0 },
      { t: 2, distM: 16.6, speed: 30, hr: 150, power: 213, level: 3, step: 0 },
    ],
    summary: { ...summary, avgPower: 213, maxPower: 213 },
    workout: { name: 'W', ftp: 200, steps: [{ durationS: 60, kind: 'work', pct: 100 }], results: [{ durationS: 2, avgPower: 213, avgHr: 145 }] },
  });

  test('les anciennes séances sont recalculées une seule fois', async () => {
    await db.saveSession(old('a'));
    await db.saveSession({ ...old('b'), powerModel: 3, samples: [{ t: 1, distM: 8, speed: 30, hr: null, power: 999, level: 3 }] });
    expect(await db.recomputePowerHistory()).toEqual({ sessions: 1, draft: false });
    const a = (await db.getSession('a'))!;
    expect(a.samples.map((p) => p.power)).toEqual([184, 184]);
    expect(a.summary.avgPower).toBe(184);
    expect(a.workout!.results).toEqual([{ durationS: 2, avgPower: 184, avgHr: 145 }]);
    expect(a.powerModel).toBe(3);
    expect((await db.getSession('b'))!.samples[0].power).toBe(999); // déjà à jour : inchangée
    expect(await db.recomputePowerHistory()).toEqual({ sessions: 0, draft: false });
    // une séance ancienne ajoutée ensuite (import) est gérée par l'import, pas par ce passage unique
    await db.saveSession(old('z'));
    expect(await db.recomputePowerHistory()).toEqual({ sessions: 0, draft: false });
  });

  test('la calibration des réglages est appliquée', async () => {
    await db.saveSettings({ ...(await db.getSettings()), calib: 1.1 });
    await db.saveSession(old('c'));
    await db.recomputePowerHistory();
    expect((await db.getSession('c'))!.samples[0].power).toBe(202);
  });

  test('la correction de roue libre de la séance est reprise', async () => {
    await db.saveSession({ ...old('o'), offsetN: 1 });
    await db.recomputePowerHistory();
    expect((await db.getSession('o'))!.samples[0].power).toBe(192);
  });

  test('séance non terminée recalculée aussi', async () => {
    const d: Draft = { id: 'x', startedAt: '2026-11-17T10:00:00Z', level: 3, calib: 1, hrMax: 190, autoPause: false, paused: false,
      samples: [{ t: 1, distM: 8, speed: 30, hr: null, power: 213, level: 3 }] };
    await db.saveDraft(d);
    expect(await db.recomputePowerHistory()).toEqual({ sessions: 0, draft: true });
    const back = (await db.getDraft())!;
    expect(back.samples[0].power).toBe(184);
    expect(back.powerModel).toBe(3);
  });

  test("import d'une ancienne sauvegarde : puissances recalculées", async () => {
    await db.importAll(JSON.stringify({ app: 'home-trainer', version: 1, sessions: [old('i')] }));
    const s = (await db.getSession('i'))!;
    expect(s.samples[0].power).toBe(184);
    expect(s.powerModel).toBe(3);
  });
});

describe('passage à la puissance dynamique (version 3)', () => {
  test("recalcul avec l'inertie mesurée par la roue libre de référence", async () => {
    const { coastTime } = await import('../src/core/rolldown');
    await db.saveSettings({ ...(await db.getSettings()), rolldown: { refS: coastTime(1, 14, 0), level: 1, refDate: '2026-12-01' } });
    await db.saveSession({ id: 'v2', startedAt: '2026-12-01T10:00:00Z', powerModel: 2, summary,
      samples: [26, 28, 30].map((v, i) => ({ t: i + 1, distM: (i + 1) * 8, speed: v, hr: null, power: 0, level: 3 })) });
    await db.recomputePowerHistory();
    const s = (await db.getSession('v2'))!;
    expect(s.powerModel).toBe(3);
    expect(s.inertiaKg).toBeCloseTo(14, 3);
    expect(s.samples[2].power).toBeGreaterThan(184 + 25);
  });
});

test('rappel de sauvegarde', () => {
  const st = { ...db.DEFAULT_SETTINGS };
  const now = new Date('2026-12-17T10:00:00Z');
  expect(db.backupDue(st, 4, now)).toBe(false);
  expect(db.backupDue(st, 5, now)).toBe(true);
  expect(db.backupDue({ ...st, lastBackupAt: '2026-12-01T10:00:00Z' }, 20, now)).toBe(false);
  expect(db.backupDue({ ...st, lastBackupAt: '2026-11-01T10:00:00Z' }, 20, now)).toBe(true);
});

test("sauvegarde : la date de l'export est retenue", async () => {
  let shared = '';
  await db.backupNow(async (name) => { shared = name; });
  expect(shared).toMatch(/^home-trainer-sauvegarde-/);
  expect((await db.getSettings()).lastBackupAt).toBeTruthy();
});

test('import : journal des capteurs conservé, entrées invalides retirées', async () => {
  const s = { ...sess('lg', '2026-12-03T10:00:00Z'), sensorLog: [{ at: 1, kind: 'hr', type: 'connecte' }, { at: 'x', kind: 'hr' }, null] };
  await db.importAll(JSON.stringify({ app: 'home-trainer', version: 1, sessions: [s] }));
  expect((await db.getSession('lg'))!.sensorLog).toEqual([{ at: 1, kind: 'hr', type: 'connecte' }]);
});

test('réglages : modifications rapprochées, aucune ne se perd', async () => {
  await Promise.all([
    db.updateSettings((c) => ({ goals: { ...c.goals, sessions: 3 } })),
    db.updateSettings((c) => ({ goals: { ...c.goals, hours: 3 } })),
    db.updateSettings((c) => ({ goals: { ...c.goals, load: 250 } })),
    db.updateSettings(() => ({ hrMax: 185 })),
  ]);
  const s = await db.getSettings();
  expect(s.goals).toEqual({ sessions: 3, hours: 3, load: 250 });
  expect(s.hrMax).toBe(185);
});

test('renforcement : enregistrement, liste récente d\'abord, sauvegarde et import', async () => {
  const l = (id: string, day: number) => ({ id, sessionId: 'renfo-jambes', name: 'Jambes et fessiers', level: 2 as const, startedAt: `2026-12-${day}T18:00:00.000Z`, durationS: 900, completed: true, feeling: 6 });
  await db.saveStrength(l('a', 10));
  await db.saveStrength(l('b', 12));
  expect((await db.listStrength()).map((x) => x.id)).toEqual(['b', 'a']);
  const json = await db.exportAll();
  await db._closeForTests();
  globalThis.indexedDB = new IDBFactory();
  await db.importAll(json.replace('"sessionId":"renfo-jambes","name":"Jambes et fessiers","level":2,"startedAt":"2026-12-10', '"sessionId":"renfo-jambes","name":"x","level":7,"startedAt":"2026-12-10'));
  expect((await db.listStrength()).map((x) => x.id)).toEqual(['b']);
});

test('import : le ressenti et le commentaire sont gardés', async () => {
  const s = { ...sess('r1', '2026-12-01T10:00:00.000Z'), feeling: 7, comment: 'dur' };
  await db.importAll(JSON.stringify({ app: 'home-trainer', sessions: [s] }));
  expect(await db.getSession('r1')).toMatchObject({ feeling: 7, comment: 'dur' });
});

test('mise à niveau d\'une base v4 : rien n\'est perdu', async () => {
  const { openDB } = await import('idb');
  const old = await openDB('home-trainer', 4, { upgrade(d) { d.createObjectStore('sessions', { keyPath: 'id' }); d.createObjectStore('kv'); d.createObjectStore('workouts', { keyPath: 'id' }); d.createObjectStore('routes', { keyPath: 'id' }); d.createObjectStore('outdoor', { keyPath: 'id' }); } });
  await old.put('sessions', sess('v4', '2026-11-01T10:00:00.000Z'));
  old.close();
  expect((await db.listSessions()).map((s) => s.id)).toEqual(['v4']);
  expect(await db.listStrength()).toEqual([]);
});
