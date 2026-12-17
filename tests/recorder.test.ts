import { describe, expect, test } from 'vitest';
import { Recorder, summarize } from '../src/core/recorder';
import { hrZone } from '../src/core/zones';
import type { Sample } from '../src/core/types';

const opts = { startedAt: new Date('2026-11-17T18:00:00Z'), level: 3, calib: 1, hrMax: 190, autoPause: false };
// 30 km/h = 8.3333 m/s
const V = 30, STEP = 30 / 3.6;

function ride(r: Recorder, n: number, from = 0, hr: number | null = 140) {
  for (let i = 1; i <= n; i++) r.tick({ distM: (from + i) * STEP, speed: V, hr });
}

describe('Recorder', () => {
  test('1 échantillon par tick, puissance estimée', () => {
    const r = new Recorder(opts);
    ride(r, 10);
    expect(r.samples).toHaveLength(10);
    expect(r.samples.map((s) => s.t)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(r.samples[0].power).toBe(184); // tableau Elite, niveau 3 à 30 km/h
    expect(r.samples[9].distM).toBeCloseTo(10 * STEP, 6);
  });
  test('pause : aucun échantillon et la distance roulée pendant la pause ne compte pas', () => {
    const r = new Recorder(opts);
    ride(r, 5);
    r.pause();
    expect(r.paused).toBe(true);
    ride(r, 3, 5);
    expect(r.samples).toHaveLength(5);
    r.resume();
    ride(r, 1, 8);
    expect(r.samples).toHaveLength(6);
    expect(r.samples[5].t).toBe(6);
    expect(r.samples[5].distM).toBeCloseTo(6 * STEP, 6);
  });
  test('pause automatique quand la vitesse est nulle', () => {
    const r = new Recorder({ ...opts, autoPause: true });
    ride(r, 2);
    r.tick({ distM: 2 * STEP, speed: 0, hr: 120 });
    r.tick({ distM: 2 * STEP, speed: 0, hr: 120 });
    expect(r.samples).toHaveLength(2);
    expect(r.autoPaused).toBe(true);
    ride(r, 1, 2);
    expect(r.samples).toHaveLength(3);
    expect(r.autoPaused).toBe(false);
  });
  test('sans pause automatique, vitesse nulle = échantillon à 0', () => {
    const r = new Recorder(opts);
    r.tick({ distM: 0, speed: 0, hr: null });
    expect(r.samples).toEqual([{ t: 1, distM: 0, speed: 0, hr: null, power: 0, level: 3 }]);
  });
  test('changement de niveau', () => {
    const r = new Recorder(opts);
    ride(r, 1);
    r.setLevel(5);
    ride(r, 1, 1);
    expect(r.samples.map((s) => s.level)).toEqual([3, 5]);
    expect(r.samples[1].power).toBeGreaterThan(r.samples[0].power);
  });
  test('brouillon : sauvegarde et restauration', () => {
    const r = new Recorder(opts);
    ride(r, 4);
    r.setLevel(4);
    const back = Recorder.restore(JSON.parse(JSON.stringify(r.toDraft())));
    expect(back.samples).toEqual(r.samples);
    // nouveau capteur après rechargement : la distance repart de 0 côté capteur
    back.tick({ distM: STEP, speed: V, hr: 140 });
    expect(back.samples[4].distM).toBeCloseTo(5 * STEP, 6);
    expect(back.samples[4].level).toBe(4);
    expect(back.samples[4].t).toBe(5);
    expect(back.finish().id).toBe(r.toDraft().id);
  });
  test('finish produit une séance avec résumé', () => {
    const r = new Recorder(opts);
    ride(r, 10);
    const s = r.finish();
    expect(s.startedAt).toBe('2026-11-17T18:00:00.000Z');
    expect(s.summary.durationS).toBe(10);
    expect(s.summary.distanceM).toBeCloseTo(10 * STEP, 6);
  });
});

describe('zones et résumé', () => {
  test('zones FC', () => {
    expect(hrZone(150, 190)).toBe(2);
    expect(hrZone(100, 190)).toBe(0);
    expect(hrZone(180, 190)).toBe(4);
  });
  test('summarize', () => {
    const samples: Sample[] = [
      { t: 1, distM: 10, speed: 36, hr: 100, power: 100, level: 3 },
      { t: 2, distM: 20, speed: 36, hr: null, power: 300, level: 3 },
      { t: 3, distM: 30, speed: 40, hr: 180, power: 200, level: 3 },
    ];
    const s = summarize(samples, 190);
    expect(s.durationS).toBe(3);
    expect(s.distanceM).toBe(30);
    expect(s.avgSpeed).toBeCloseTo(36, 6);
    expect(s.maxSpeed).toBe(40);
    expect(s.avgHr).toBe(140);
    expect(s.maxHr).toBe(180);
    expect(s.avgPower).toBe(200);
    expect(s.maxPower).toBe(300);
    expect(s.best).toEqual({ '5': null, '60': null, '300': null, '1200': null });
    expect(s.hrZonesS).toEqual([1, 0, 0, 0, 1]);
  });
  test('summarize sans FC ni échantillon', () => {
    const s = summarize([], 190);
    expect(s.durationS).toBe(0);
    expect(s.avgHr).toBeNull();
    expect(s.avgSpeed).toBe(0);
  });
});

describe('corrections relecture', () => {
  test('capteur en reconnexion : pas de pause auto, le temps continue', () => {
    const r = new Recorder({ ...opts, autoPause: true });
    ride(r, 2);
    r.tick({ distM: 2 * STEP, speed: 0, hr: 140, sensorLost: true });
    r.tick({ distM: 2 * STEP, speed: 0, hr: 140, sensorLost: true });
    expect(r.autoPaused).toBe(false);
    expect(r.samples).toHaveLength(4);
    expect(r.samples[3]).toMatchObject({ t: 4, speed: 0, power: 0 });
  });
  test('FC à 0 (ceinture sans contact) = pas de donnée', () => {
    const r = new Recorder(opts);
    r.tick({ distM: STEP, speed: V, hr: 0 });
    expect(r.samples[0].hr).toBeNull();
  });
});

describe('séance guidée', () => {
  const workout = { id: 'w', name: 'Test', steps: [
    { durationS: 2, kind: 'warmup' as const, pct: 50 },
    { durationS: 3, kind: 'work' as const, pct: 100 },
  ] };
  test("chaque échantillon porte l'étape ; au-delà, roue libre sans étape", () => {
    const r = new Recorder({ ...opts, workout, ftp: 250 });
    ride(r, 7);
    expect(r.samples.map((s) => s.step)).toEqual([0, 0, 1, 1, 1, undefined, undefined]);
  });
  test('la pause ne fait pas avancer les étapes', () => {
    const r = new Recorder({ ...opts, workout, ftp: 250 });
    ride(r, 1);
    r.pause();
    ride(r, 5, 1);
    r.resume();
    ride(r, 1, 6);
    expect(r.samples.map((s) => s.step)).toEqual([0, 0]);
  });
  test('brouillon et séance finale gardent la séance guidée et les résultats', () => {
    const r = new Recorder({ ...opts, workout, ftp: 250 });
    ride(r, 3);
    const back = Recorder.restore(JSON.parse(JSON.stringify(r.toDraft())));
    expect(back.workout?.name).toBe('Test');
    ride(back, 1, 3);
    expect(back.samples[3].step).toBe(1);
    const s = back.finish();
    expect(s.workout).toMatchObject({ name: 'Test', ftp: 250, steps: workout.steps });
    expect(s.workout!.results).toEqual([
      { durationS: 2, avgPower: 184, avgHr: 140 },
      { durationS: 2, avgPower: 184, avgHr: 140 },
    ]);
  });
  test('sans séance guidée : pas de champ workout', () => {
    const r = new Recorder(opts);
    ride(r, 1);
    expect(r.finish().workout).toBeUndefined();
    expect(r.samples[0].step).toBeUndefined();
  });
});

describe('séance sur route', () => {
  // route plate de ~1112 m vers le nord, puis montée
  const pts = [
    { lat: 45, lon: 6, ele: 100, d: 0 },
    { lat: 45.01, lon: 6, ele: 100, d: 1111.95 },
  ];
  const route = { id: 'r1', name: 'Plat', points: pts, distanceM: 1111.95, gainM: 0, hasElevation: true };
  const ropts = { ...opts, route, massKg: 80 };

  test('la route avance selon la puissance, la distance roue reste intacte', () => {
    const r = new Recorder(ropts);
    ride(r, 30);
    const last = r.samples[29];
    expect(last.distM).toBeCloseTo(30 * STEP, 6); // roue
    expect(last.routeDistM).toBeGreaterThan(100);
    expect(last.routeDistM).toBeLessThan(30 * 11);
    expect(last.vSpeed).toBeGreaterThan(20);
    expect(last.lat).toBeGreaterThan(45);
    expect(last.lon).toBeCloseTo(6, 6);
    expect(last.ele).toBeCloseTo(100, 6);
    // progression régulière (inertie)
    for (let i = 1; i < 30; i++) expect(r.samples[i].routeDistM!).toBeGreaterThan(r.samples[i - 1].routeDistM!);
  });

  test('fin de route : position plafonnée, puis roue libre sans données de route', () => {
    const r = new Recorder(ropts);
    ride(r, 200);
    const withRoute = r.samples.filter((s) => s.routeDistM != null);
    expect(withRoute.at(-1)!.routeDistM).toBeCloseTo(1111.95, 2);
    expect(r.samples.at(-1)!.routeDistM).toBeUndefined();
    expect(r.routeState?.done).toBe(true);
    const s = r.finish();
    expect(s.route).toMatchObject({ id: 'r1', name: 'Plat', distanceM: 1111.95, completed: true });
    expect(s.route!.routeDistM).toBeCloseTo(1111.95, 2);
  });

  test('pause : la vitesse virtuelle repart de zéro', () => {
    const r = new Recorder(ropts);
    ride(r, 20);
    r.pause();
    ride(r, 1, 20);
    r.resume();
    ride(r, 1, 21);
    expect(r.samples[20].vSpeed!).toBeLessThan(r.samples[19].vSpeed!);
  });

  test('brouillon : la route et la position sont reprises', () => {
    const r = new Recorder(ropts);
    ride(r, 10);
    const back = Recorder.restore(JSON.parse(JSON.stringify(r.toDraft())));
    expect(back.route?.id).toBe('r1');
    expect(back.routeState!.distM).toBeCloseTo(r.routeState!.distM, 6);
    ride(back, 1, 10);
    expect(back.samples[10].routeDistM!).toBeGreaterThan(r.samples[9].routeDistM!);
  });

  test('séance sans route : aucun champ de route', () => {
    const r = new Recorder(opts);
    ride(r, 2);
    expect(r.samples[0].routeDistM).toBeUndefined();
    expect(r.finish().route).toBeUndefined();
  });

  test('dénivelé réalisé', () => {
    const climb = { id: 'c', name: 'Montée', distanceM: 1111.95, gainM: 50, hasElevation: true,
      points: [{ lat: 45, lon: 6, ele: 100, d: 0 }, { lat: 45.01, lon: 6, ele: 150, d: 1111.95 }] };
    const r = new Recorder({ ...opts, route: climb, massKg: 80 });
    ride(r, 60);
    const s = r.finish();
    const lastEle = s.samples.at(-1)!.ele!;
    expect(s.route!.gainDoneM).toBeCloseTo(lastEle - 100, 6); // depuis le départ de la route
    expect(s.route!.completed).toBe(false);
  });
});

test('les nouvelles séances et brouillons portent la version de la courbe', () => {
  const r = new Recorder(opts);
  ride(r, 1);
  expect(r.finish().powerModel).toBe(3);
  expect(r.toDraft().powerModel).toBe(3);
});

describe('correction du test de roue libre', () => {
  test('ajoutée à la puissance et gardée avec la séance et le brouillon', () => {
    const r = new Recorder({ ...opts, offsetN: 1 });
    ride(r, 2);
    expect(r.samples[0].power).toBe(192); // 184 + 1 N × 8,33 m/s
    expect(r.toDraft().offsetN).toBe(1);
    const back = Recorder.restore(JSON.parse(JSON.stringify(r.toDraft())));
    ride(back, 1, 2);
    expect(back.samples[2].power).toBe(192);
    expect(back.finish().offsetN).toBe(1);
  });
  test('sans correction : rien d\'enregistré', () => {
    const r = new Recorder(opts);
    ride(r, 1);
    expect(r.finish().offsetN).toBeUndefined();
  });
});

describe('puissance dynamique et cadence', () => {
  test("une accélération ajoute de la puissance, l'inertie utilisée est gardée", () => {
    const r = new Recorder({ ...opts, inertiaKg: 14 });
    r.tick({ distM: 7, speed: 26, hr: 140 });
    r.tick({ distM: 14, speed: 28, hr: 140 });
    r.tick({ distM: 22, speed: 30, hr: 140 });
    expect(r.samples[2].power).toBeGreaterThan(184 + 25);
    const s = r.finish();
    expect(s.inertiaKg).toBe(14);
    expect(s.powerModel).toBe(3);
  });
  test('après une pause, pas de faux pic dû à la reprise', () => {
    const r = new Recorder({ ...opts, inertiaKg: 14 });
    r.tick({ distM: 5, speed: 18, hr: null });
    r.tick({ distM: 10, speed: 18, hr: null });
    r.pause();
    r.resume();
    r.tick({ distM: 18, speed: 30, hr: null });
    expect(r.samples[2].power).toBe(184);
  });
  test('cadence enregistrée ; cadence nulle = 0 W', () => {
    const r = new Recorder(opts);
    r.tick({ distM: 8, speed: 30, hr: null, cadence: 88 });
    r.tick({ distM: 16, speed: 30, hr: null, cadence: 0 });
    expect(r.samples.map((s) => [s.cad, s.power])).toEqual([[88, 184], [0, 0]]);
    expect(r.finish().summary.avgCadence).toBe(88); // moyenne en pédalant
  });
  test('sans capteur de cadence : pas de champ', () => {
    const r = new Recorder(opts);
    ride(r, 1);
    expect('cad' in r.samples[0]).toBe(false);
    expect(r.finish().summary.avgCadence).toBeNull();
  });
  test('la FTP du moment et l\'identifiant de la séance guidée sont gardés', () => {
    const r = new Recorder({ ...opts, ftp: 230, workout: { id: 'preset-ftp-ramp', name: 'Test', steps: [{ durationS: 60, kind: 'work', pct: 100 }] } });
    ride(r, 1);
    const s = r.finish();
    expect(s.ftp).toBe(230);
    expect(s.workout!.id).toBe('preset-ftp-ramp');
  });
});

test('résumé : puissance normalisée', () => {
  const r = new Recorder(opts);
  ride(r, 40);
  expect(r.finish().summary.np).toBe(184);
});

test('journal des capteurs : gardé dans le brouillon et la séance', () => {
  const r = new Recorder(opts);
  r.addLog({ at: 0, kind: 'hr', type: 'connecte' });
  ride(r, 2);
  r.addLog({ at: 2, kind: 'hr', type: 'contact_perdu' });
  const back = Recorder.restore(JSON.parse(JSON.stringify(r.toDraft())));
  back.addLog({ at: 5, kind: 'hr', type: 'contact_ok' });
  expect(back.finish().sensorLog!.map((e) => e.type)).toEqual(['connecte', 'contact_perdu', 'contact_ok']);
});
