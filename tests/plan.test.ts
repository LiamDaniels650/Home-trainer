import { describe, expect, test } from 'vitest';
import { goalCountdown, weekPreview, recommendBike, recommendRenfo, weekDays, weekNeeds, weekPhase, weekReview, type CoachInput } from '../src/core/plan';
import { freshness } from '../src/core/coach';
import type { Session } from '../src/core/types';
import type { StrengthLog } from '../src/core/strength';

const at = (mo: number, d: number, h = 18) => new Date(2026, mo - 1, d, h);
let n = 0;
function ride(date: Date, o: { np?: number; dur?: number; workoutId?: string; feeling?: number } = {}): Session {
  return {
    id: 's' + ++n, startedAt: date.toISOString(), ftp: 200, samples: [], feeling: o.feeling,
    summary: { durationS: o.dur ?? 3600, distanceM: 30000, avgSpeed: 30, maxSpeed: 40, avgHr: null, maxHr: null, avgPower: 150, maxPower: 300,
      best: { '5': null, '60': null, '300': null, '1200': null }, hrZonesS: [0, 0, 0, 0, 0], np: o.np ?? 130 },
    ...(o.workoutId ? { workout: { id: o.workoutId, name: o.workoutId, ftp: 200, steps: [], results: [] } } : {}),
  } as Session;
}
const renfo = (date: Date, sessionId = 'renfo-jambes'): StrengthLog => ({ id: 'r' + ++n, sessionId, name: 'x', level: 1, startedAt: date.toISOString(), durationS: 900, completed: true });
const out = (date: Date, durationS: number, intensity: number) => ({ startedAt: date.toISOString(), durationS, load: 50, intensity });
const calibrated = ride(at(12, 2), { workoutId: 'preset-ftp-ramp', dur: 1200 });
const base = (o: Partial<CoachInput> = {}): CoachInput => ({ days: [2, 4, 6, 0], start: at(12, 1, 8), sessions: [calibrated], outdoor: [], strength: [], ftp: 200, away: [], ...o });
const kinds = (i: CoachInput, d: Date) => weekNeeds(i, d).map((x) => `${x.kind}${x.done ? '✓' : ''}`);

describe('contenu de la semaine', () => {
  test('semaine de progression : montée, plat, longue, renfo', () => {
    expect(kinds(base(), at(12, 15))).toEqual(['montee', 'plat', 'longue', 'renfo']);
  });
  test('semaine allégée (4e du cycle) : une séance clé et le renfo', () => {
    expect(weekNeeds(base(), at(12, 22)).map((x) => x.kind)).toHaveLength(2);
    expect(weekNeeds(base(), at(12, 22)).at(-1)!.kind).toBe('renfo');
  });
  test('chaque activité remplit au plus un besoin, de sa catégorie', () => {
    const i = base({
      sessions: [calibrated, ride(at(12, 15), { workoutId: 'coach-seuil' }), ride(at(12, 16), { workoutId: 'preset-vo2' }), ride(at(12, 17), { dur: 2400 })],
      outdoor: [out(at(12, 19, 9), 7200, 0.7)],
      strength: [renfo(at(12, 17))],
    });
    expect(kinds(i, at(12, 20))).toEqual(['montee✓', 'plat', 'longue✓', 'renfo✓']);
  });
  test('sortie dehors courte et intense = séance clé montée ; séance de 75 min ou plus = sortie longue', () => {
    const i = base({ outdoor: [out(at(12, 15, 9), 3600, 0.9)], sessions: [calibrated, ride(at(12, 17), { dur: 4800 })] });
    expect(kinds(i, at(12, 18))).toEqual(['montee✓', 'plat', 'longue✓', 'renfo']);
  });
  test('absence : moins de jours, on retire la sortie longue puis le plat', () => {
    const i = base({ away: [{ from: '2026-12-17', to: '2026-12-20' }] });
    expect(kinds(i, at(12, 15))).toEqual(['montee', 'renfo']);
  });
  test('absence toute la semaine : rien à faire, jours absents', () => {
    const i = base({ away: [{ from: '2026-12-14', to: '2026-12-20' }] });
    expect(weekNeeds(i, at(12, 16))).toEqual([]);
    expect(weekDays(i, at(12, 16)).every((d) => d.status === 'absent')).toBe(true);
    expect(recommendBike(i, at(12, 16)).away).toBe(true);
  });
  test('reprise après 7 jours ou plus d\'absence : semaine allégée', () => {
    const i = base({ away: [{ from: '2026-12-05', to: '2026-12-13' }] });
    expect(weekNeeds(i, at(12, 15)).map((x) => x.kind)).toHaveLength(2);
  });
});

describe('les 7 jours', () => {
  test('fait, manqué, aujourd\'hui, à venir, repos', () => {
    const i = base({ sessions: [calibrated, ride(at(12, 15))] });
    expect(weekDays(i, at(12, 19, 10)).map((d) => d.status)).toEqual(['repos', 'fait', 'repos', 'manque', 'repos', 'aujourdhui', 'a-venir']);
  });
});

describe('recommandation vélo', () => {
  const tue = at(12, 15, 7);
  test('calibration d\'abord : test de FTP', () => {
    const r = recommendBike(base({ sessions: [] }), tue);
    expect(r.type).toBe('ramp');
    expect(r.calibration).toBe(true);
  });
  test('séance clé : montée en premier, le type de montée le moins récent', () => {
    const i = base({ sessions: [calibrated, ride(at(12, 3), { workoutId: 'coach-seuil' }), ride(at(12, 4), { workoutId: 'coach-force' })] });
    const r = recommendBike(i, tue);
    expect(r.type).toBe('sursous');
    expect(r.options.find((o) => o.type === 'sursous')!.status).toBe('conseille');
    expect(r.options.map((o) => o.type)).toEqual(expect.arrayContaining(['sweetspot', 'longue', 'endurance', 'recup']));
  });
  test('trop de fatigue : repos', () => {
    const heavy = Array.from({ length: 6 }, (_, k) => ride(at(12, 9 + k), { np: 200, dur: 10800 }));
    const r = recommendBike(base({ sessions: [calibrated, ...heavy] }), tue);
    expect(r.type).toBeNull();
    expect(r.reason).toMatch(/fatigue/i);
  });
  test('effort intense hier : endurance, séances clé déconseillées', () => {
    const r = recommendBike(base({ outdoor: [out(at(12, 14, 10), 3600, 0.9)] }), tue);
    expect(r.type).toBe('endurance');
    expect(r.options.find((o) => o.type === 'sweetspot')).toMatchObject({ status: 'deconseille' });
  });
  test('week-end avec la sortie longue à faire : sortie longue', () => {
    const i = base({ sessions: [calibrated, ride(at(12, 15), { workoutId: 'coach-seuil' }), ride(at(12, 17), { workoutId: 'coach-sweetspot' })] });
    expect(recommendBike(i, at(12, 19, 9)).type).toBe('longue');
  });
  test('plus assez de jours : la séance la plus importante d\'abord', () => {
    expect(recommendBike(base(), at(12, 19, 9)).type).toMatch(/seuil|force|sursous|vo2/);
  });
  test('semaine complète : endurance en bonus', () => {
    const i = base({ sessions: [calibrated, ride(at(12, 15), { workoutId: 'coach-seuil' }), ride(at(12, 16), { workoutId: 'coach-sweetspot' }), ride(at(12, 17), { dur: 5400 })] });
    const r = recommendBike(i, at(12, 19, 9));
    expect(r.type).toBe('endurance');
    expect(r.reason).toMatch(/complète/);
  });
  test('jour non prévu : repos conseillé, tout reste possible', () => {
    const r = recommendBike(base(), at(12, 16, 9));
    expect(r.type).toBeNull();
    expect(r.options.every((o) => o.status !== 'conseille')).toBe(true);
    expect(r.options.length).toBeGreaterThan(3);
  });
  test('vélo déjà fait aujourd\'hui', () => {
    expect(recommendBike(base({ sessions: [calibrated, ride(at(12, 15, 6))] }), at(12, 15, 9)).doneToday).toBe(true);
  });
});

describe('recommandation renfo', () => {
  test('rotation, puis mobilité en bonus une fois fait', () => {
    const i = base({ strength: [renfo(at(12, 2), 'renfo-gainage')] });
    expect(recommendRenfo(i, at(12, 15)).sessionId).toBe('renfo-jambes');
    const done = base({ strength: [renfo(at(12, 15), 'renfo-jambes')] });
    expect(recommendRenfo(done, at(12, 17)).sessionId).toBe('renfo-mobilite');
    expect(recommendRenfo(done, at(12, 15, 20)).doneToday).toBe(true);
  });
});

test('bilan de la semaine passée', () => {
  const i = base({ sessions: [calibrated, ride(at(12, 8), { workoutId: 'coach-seuil' }), ride(at(12, 12), { dur: 5400 })], strength: [renfo(at(12, 10))] });
  const r = weekReview(i, at(12, 14, 9))!;
  expect(r.planned).toBe(4);
  expect(r.done).toBe(3);
  expect(weekReview(base({ start: at(12, 15) }), at(12, 16))).toBeNull();
});

describe('objectif daté', () => {
  const goal = (date: string) => base({ goal: { name: 'Ventoux', date } });
  test('semaine de l\'objectif : affûtage, une séance clé montée courte', () => {
    const i = goal('2026-12-18');
    expect(weekPhase(i, at(12, 15))).toBe('affutage');
    expect(kinds(i, at(12, 15))).toEqual(['montee']);
    const r = recommendBike(i, at(12, 15));
    expect(r.options.find((o) => o.status === 'conseille')?.need).toBe('montee');
    expect(r.minutes).toBe(45);
    expect(recommendRenfo(i, at(12, 15)).sessionId).toBe('renfo-mobilite');
  });
  test('le jour J', () => {
    const r = recommendBike(goal('2026-12-19'), at(12, 19, 8));
    expect(r.type).toBeNull();
    expect(r.reason).toMatch(/jour J/);
    expect(goalCountdown(goal('2026-12-19'), at(12, 19, 8))).toEqual({ name: 'Ventoux', days: 0 });
    expect(goalCountdown(goal('2027-01-12'), at(12, 15))).toEqual({ name: 'Ventoux', days: 28 });
  });
  test('cycle compté à rebours depuis l\'objectif', () => {
    expect(weekPhase(goal('2027-01-12'), at(12, 15))).toBe('allegee');
    expect(weekPhase(goal('2026-12-29'), at(12, 22))).toBe('progression');
    expect(kinds(goal('2026-12-29'), at(12, 22))).toHaveLength(4);
  });
  test('semaine après l\'objectif : récupération', () => {
    expect(weekPhase(goal('2026-12-10'), at(12, 15))).toBe('recuperation');
    expect(weekNeeds(goal('2026-12-10'), at(12, 15))).toHaveLength(2);
  });
  test('objectif passé depuis longtemps ou trop lointain : cycle normal', () => {
    expect(weekPhase(goal('2026-11-24'), at(12, 22))).toBe('allegee');
    expect(weekPhase(goal('2026-11-24'), at(12, 15))).toBe('progression');
    expect(weekPhase(goal('2027-09-01'), at(12, 22))).toBe('allegee');
    expect(goalCountdown(goal('2026-11-24'), at(12, 15))).toBeNull();
  });
});

describe('forme du matin', () => {
  const tue = at(12, 15, 9);
  test('fatigué : endurance, séances clé déconseillées, renfo en mobilité', () => {
    const i = base({ form: 'fatigue' });
    const r = recommendBike(i, tue);
    expect(r.type).toBe('endurance');
    expect(r.options.filter((o) => o.need === 'montee' || o.need === 'plat').every((o) => o.status === 'deconseille')).toBe(true);
    expect(recommendRenfo(i, tue).sessionId).toBe('renfo-mobilite');
  });
  test('fatigué et fatigue accumulée : repos', () => {
    const sessions = [calibrated, ride(at(12, 12), { np: 160, dur: 5400 }), ride(at(12, 13), { np: 160, dur: 5400 })];
    const i = base({ form: 'fatigue', sessions });
    const tsb = freshness(sessions, 200, tue);
    expect(tsb).toBeLessThan(-15);
    expect(tsb).toBeGreaterThan(-25);
    expect(recommendBike(i, tue).type).toBeNull();
  });
  test('moyen : la séance clé reste, en version courte', () => {
    const r = recommendBike(base({ form: 'moyen' }), tue);
    expect(r.type).not.toBe('endurance');
    expect(r.type).not.toBeNull();
    expect(r.shorter).toBe(true);
    expect(recommendBike(base(), tue).shorter).toBe(false);
  });
});

describe('la semaine à l\'avance', () => {
  const show = (i: CoachInput, d: Date) => weekPreview(i, d).map((p) => `${p.date.slice(8)}:${p.bike ?? '-'}${p.renfo ? '+R' : ''}`);
  test('rien de fait mardi : séances clé espacées, longue le week-end', () => {
    expect(show(base(), at(12, 15, 9))).toEqual(['15:seuil', '17:sweetspot+R', '19:longue', '20:endurance']);
  });
  test('la séance du jour est celle conseillée', () => {
    const i = base();
    for (const d of [15, 17, 19, 20]) expect(weekPreview(i, at(12, d, 9))[0].bike).toBe(recommendBike(i, at(12, d, 9)).type);
  });
  test('séance déjà faite aujourd\'hui : la semaine continue à partir de demain', () => {
    const i = base({ sessions: [calibrated, ride(at(12, 15, 8), { workoutId: 'coach-seuil', np: 176 })] });
    expect(show(i, at(12, 15, 12))[0]).toBe('17:sweetspot+R');
  });
  test('durées prévues et calibration en premier', () => {
    const p = weekPreview(base({ sessions: [] }), at(12, 15, 9));
    expect(p[0]).toMatchObject({ bike: 'ramp', minutes: 28 });
    expect(p.find((x) => x.bike === 'longue')?.minutes).toBe(90);
  });
  test('absence et jour de l\'objectif', () => {
    expect(show(base({ away: [{ from: '2026-12-17', to: '2026-12-18' }] }), at(12, 15, 9)).map((x) => x.slice(0, 2))).toEqual(['15', '19', '20']);
    const g = weekPreview(base({ goal: { name: 'Ventoux', date: '2026-12-19' } }), at(12, 15, 9));
    expect(g.find((x) => x.date === '2026-12-19')).toMatchObject({ bike: null, goal: true });
  });
});
