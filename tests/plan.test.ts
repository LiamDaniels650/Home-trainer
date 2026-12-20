import { describe, expect, test } from 'vitest';
import { roleDays, todayPlan, weekPlan, weekReview, type CoachInput } from '../src/core/plan';
import type { Session } from '../src/core/types';
import type { StrengthLog } from '../src/core/strength';

const at = (y: number, mo: number, d: number, h = 18) => new Date(y, mo - 1, d, h);
let n = 0;
function ride(date: Date, o: { np?: number; dur?: number; workoutId?: string; feeling?: number } = {}): Session {
  const dur = o.dur ?? 3600;
  return {
    id: 's' + ++n, startedAt: date.toISOString(), ftp: 200, samples: [], feeling: o.feeling,
    summary: { durationS: dur, distanceM: 30000, avgSpeed: 30, maxSpeed: 40, avgHr: null, maxHr: null, avgPower: 150, maxPower: 300,
      best: { '5': null, '60': null, '300': null, '1200': null }, hrZonesS: [0, 0, 0, 0, 0], np: o.np ?? 140 },
    ...(o.workoutId ? { workout: { id: o.workoutId, name: o.workoutId, ftp: 200, steps: [], results: [] } } : {}),
  } as Session;
}
const renfo = (date: Date): StrengthLog => ({ id: 'r' + ++n, sessionId: 'renfo-jambes', name: 'Jambes', level: 1, startedAt: date.toISOString(), durationS: 900, completed: true });
const base = (o: Partial<CoachInput> = {}): CoachInput => ({ days: [2, 4, 6, 0], start: at(2026, 12, 1, 8), sessions: [], outdoor: [], strength: [], ftp: 200, ...o });

describe('jours et rôles', () => {
  test('mardi, jeudi, samedi, dimanche : qualité, renfo, endurance, longue', () => {
    expect(roleDays([0, 6, 2, 4])).toEqual([[2, 'qualite'], [4, 'renfo'], [6, 'endurance'], [0, 'longue']]);
  });
  test('1 à 7 jours, doublons et valeurs invalides ignorés, vide = défaut', () => {
    expect(roleDays([3])).toEqual([[3, 'qualite']]);
    expect(roleDays([])).toEqual(roleDays([2, 4, 6, 0]));
    expect(roleDays([1, 1, 9])).toEqual([[1, 'qualite']]);
    expect(roleDays([0, 1, 2, 3, 4, 5, 6]).map((x) => x[1])).toEqual(['qualite', 'renfo', 'endurance', 'longue', 'endurance', 'renfo', 'endurance']);
  });
});

describe('semaine', () => {
  test('3 semaines de progression puis 1 allégée', () => {
    expect(weekPlan(base(), at(2026, 12, 17)).light).toBe(false); // semaine 3 (index 2)
    const w = weekPlan(base(), at(2026, 12, 22));
    expect(w.weekIndex).toBe(3);
    expect(w.light).toBe(true);
    expect(w.days.find((d) => d.role === 'qualite')!.workoutId).toBe('preset-tempo');
    expect(w.days.find((d) => d.role === 'longue')!.workoutId).toBe('preset-endurance');
    expect(w.days.find((d) => d.role === 'endurance')!.workoutId).toBe('preset-recup');
    expect(w.days.find((d) => d.role === 'renfo')!.strengthId).toBe('renfo-express');
  });
  test('statuts : fait, manqué, aujourd\'hui, à venir, repos ; sortie dehors = longue faite', () => {
    const input = base({
      sessions: [ride(at(2026, 12, 15))], // mardi : qualité
      outdoor: [{ startedAt: at(2026, 12, 19, 9).toISOString(), durationS: 7200, load: 120, intensity: 0.75 }], // samedi
    });
    const w = weekPlan(input, at(2026, 12, 19, 20));
    const st = Object.fromEntries(w.days.map((d) => [d.date, d.status]));
    expect(st).toEqual({ '2026-12-14': 'repos', '2026-12-15': 'fait', '2026-12-16': 'repos', '2026-12-17': 'manque', '2026-12-18': 'repos', '2026-12-19': 'fait', '2026-12-20': 'a-venir' });
    expect(w.days[0].role).toBe('repos');
    expect(w.days.map((d) => d.date)).toHaveLength(7);
  });
  test('le renfo se valide par une séance de renfo', () => {
    const w = weekPlan(base({ strength: [renfo(at(2026, 12, 17))] }), at(2026, 12, 18));
    expect(w.days.find((d) => d.date === '2026-12-17')!.status).toBe('fait');
  });
  test('avant le début du plan : rien de manqué', () => {
    const w = weekPlan(base({ start: at(2026, 12, 18, 8) }), at(2026, 12, 18));
    expect(w.days.filter((d) => d.status === 'manque')).toEqual([]);
  });
});

describe('séance du jour adaptée', () => {
  const tuesday = at(2026, 12, 15, 7);
  test('qualité normale : la moins récente parmi seuil, sweet spot, VO2', () => {
    const t = todayPlan(base({ sessions: [ride(at(2026, 11, 20), { workoutId: 'preset-seuil' }), ride(at(2026, 11, 25), { workoutId: 'preset-sweetspot' }), ride(at(2026, 11, 28), { workoutId: 'preset-vo2' }), ride(at(2026, 11, 10), { workoutId: 'preset-ftp-ramp' })] }), tuesday);
    expect(t.role).toBe('qualite');
    expect(t.workoutId).toBe('preset-seuil');
    expect(t.adapted).toBeUndefined();
  });
  test('trop de fatigue : repos', () => {
    const heavy = Array.from({ length: 6 }, (_, i) => ride(at(2026, 12, 9 + i), { np: 200, dur: 10800 }));
    const t = todayPlan(base({ sessions: heavy }), tuesday);
    expect(t.workoutId).toBeUndefined();
    expect(t.title).toBe('Repos');
    expect(t.adapted).toMatch(/fatigue/i);
  });
  test('effort intense hier : endurance à la place de la qualité', () => {
    const t = todayPlan(base({ outdoor: [{ startedAt: at(2026, 12, 14, 10).toISOString(), durationS: 5400, load: 110, intensity: 0.9 }] }), tuesday);
    expect(t.workoutId).toBe('preset-endurance');
    expect(t.adapted).toMatch(/intense/i);
  });
  test('dernier ressenti 9/10 ou plus : qualité allégée en tempo', () => {
    const t = todayPlan(base({ sessions: [ride(at(2026, 12, 12), { np: 120, feeling: 9 })] }), tuesday);
    expect(t.workoutId).toBe('preset-tempo');
    expect(t.adapted).toMatch(/ressenti/i);
  });
  test('test de FTP si plus de 6 semaines et frais', () => {
    expect(todayPlan(base(), tuesday).workoutId).toBe('preset-ftp-ramp');
  });
  test('jour non prévu : repos', () => {
    expect(todayPlan(base(), at(2026, 12, 16)).role).toBe('repos');
  });
});

describe('bilan de la semaine', () => {
  test('séances faites / prévues, charge', () => {
    const input = base({ sessions: [ride(at(2026, 12, 8)), ride(at(2026, 12, 12))], strength: [renfo(at(2026, 12, 10))] });
    const r = weekReview(input, at(2026, 12, 14, 9))!;
    expect(r.planned).toBe(4);
    expect(r.done).toBe(3);
    expect(r.load).toBe(2 * Math.round(0.7 ** 2 * 100) + 9);
    expect(typeof r.advice).toBe('string');
  });
  test('rien avant le début du plan', () => {
    expect(weekReview(base({ start: at(2026, 12, 15) }), at(2026, 12, 16))).toBeNull();
  });
});
