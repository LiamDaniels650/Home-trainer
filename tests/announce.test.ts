import { describe, expect, test } from 'vitest';
import { Announcer, durationWords, routePhrase, stepPhrase, summaryPhrase } from '../src/core/announce';
import type { WorkoutStep } from '../src/core/types';

describe('phrases', () => {
  test('durées en toutes lettres', () => {
    expect(durationWords(180)).toBe('3 minutes');
    expect(durationWords(60)).toBe('1 minute');
    expect(durationWords(90)).toBe('1 minute 30');
    expect(durationWords(45)).toBe('45 secondes');
  });
  test('étape de séance guidée', () => {
    expect(stepPhrase({ durationS: 180, kind: 'work', pct: 120 }, 200, 36.8)).toBe('Effort, 3 minutes, 240 watts. Vise 36,8 kilomètres-heure.');
    expect(stepPhrase({ durationS: 300, kind: 'rest', pct: 50 }, 200, 0)).toBe('Récupération, 5 minutes, 100 watts.');
  });
  test('conseil de route', () => {
    expect(routePhrase(6.2, 5)).toBe('Pente de 6 pour cent. Passe au niveau 5.');
    expect(routePhrase(-4.4, 2)).toBe('Descente de 4 pour cent. Passe au niveau 2.');
    expect(routePhrase(0.4, 3)).toBe('Plat. Passe au niveau 3.');
  });
  test('point régulier', () => {
    expect(summaryPhrase(1200, 10240, 185, 142)).toBe('20 minutes. 10,2 kilomètres. Puissance moyenne 185 watts. Cardio 142.');
    expect(summaryPhrase(3900, 30000, 170, null)).toBe('1 heure 5 minutes. 30 kilomètres. Puissance moyenne 170 watts.');
  });
});

const steps: WorkoutStep[] = [
  { durationS: 60, kind: 'warmup', pct: 50 },
  { durationS: 30, kind: 'work', pct: 100 },
];
const base = { ftp: 200, speedForTarget: () => 30, distM: 0, avgPower: 150, hr: null as number | null, hrContactLost: false, speedLost: false };

describe('quand parler', () => {
  test("séance guidée : première étape, annonce 10 s avant, changement d'étape, fin", () => {
    const a = new Announcer({ intervalMin: 0 });
    const said = (t: number) => a.tick({ ...base, elapsedS: t, steps, routeAdvice: null });
    expect(said(0)[0]).toMatch(/^Échauffement, 1 minute, 100 watts/);
    expect(said(1)).toEqual([]);
    expect(said(50)).toEqual(['Dans 10 secondes : effort.']);
    expect(said(51)).toEqual([]);
    expect(said(60)[0]).toMatch(/^Effort, 30 secondes, 200 watts/);
    expect(said(90)).toEqual(['Séance terminée. Bravo !']);
    expect(said(91)).toEqual([]);
  });
  test('route : nouveau conseil seulement', () => {
    const a = new Announcer({ intervalMin: 0 });
    const r = (t: number, level: number, grade: number) => a.tick({ ...base, elapsedS: t, steps: null, routeAdvice: { level, grade, done: false } });
    expect(r(0, 3, 0)).toEqual([]); // niveau de départ : déjà confirmé par l'utilisateur
    expect(r(1, 3, 0.5)).toEqual([]);
    expect(r(2, 5, 6)).toEqual(['Pente de 6 pour cent. Passe au niveau 5.']);
    expect(r(3, 5, 6)).toEqual([]);
    expect(a.tick({ ...base, elapsedS: 4, steps: null, routeAdvice: { level: 5, grade: 6, done: true } })).toEqual(['Route terminée. Bravo !']);
  });
  test('point régulier selon le réglage, pas en même temps qu\'une autre annonce', () => {
    const a = new Announcer({ intervalMin: 10 });
    const t = (s: number) => a.tick({ ...base, elapsedS: s, distM: 5000, steps: null, routeAdvice: null });
    expect(t(599)).toEqual([]);
    expect(t(600)[0]).toMatch(/^10 minutes\. 5 kilomètres/);
    expect(t(601)).toEqual([]);
    expect(t(1200)[0]).toMatch(/^20 minutes/);
  });
  test('capteurs : annoncé une fois par incident', () => {
    const a = new Announcer({ intervalMin: 0 });
    const t = (s: number, hrContactLost: boolean, speedLost: boolean) => a.tick({ ...base, elapsedS: s, steps: null, routeAdvice: null, hrContactLost, speedLost });
    expect(t(1, true, false)).toEqual(['Contact de la ceinture perdu.']);
    expect(t(2, true, false)).toEqual([]);
    expect(t(3, false, true)).toEqual(['Capteur de vitesse déconnecté.']);
    expect(t(4, false, false)).toEqual(['Capteur de vitesse reconnecté.']);
    expect(t(5, true, false)).toEqual(['Contact de la ceinture perdu.']);
  });
});

describe('manette et cadence dans les annonces', () => {
  test('changer de niveau : dit le niveau', () => {
    expect(stepPhrase({ durationS: 600, kind: 'work', pct: 97 }, 200, 28, 5)).toBe('Effort, 10 minutes, 194 watts. Passe au niveau 5. Vise 28 kilomètres-heure.');
  });
  test('effort en cadence basse', () => {
    expect(stepPhrase({ durationS: 600, kind: 'work', pct: 88, lowCadence: true }, 200, 0)).toBe('Effort, 10 minutes, 176 watts. Cadence basse, 60 à 70.');
  });
  test('l\'annonceur utilise le niveau conseillé', () => {
    const a = new Announcer({ intervalMin: 0 });
    const out = a.tick({ ...base, elapsedS: 60, steps, routeAdvice: null, level: 3, levelFor: (st) => (st.kind === 'work' ? 6 : null), speedForTarget: (_w, lvl) => (lvl === 6 ? 25 : 30) });
    expect(out[0]).toBe('Effort, 30 secondes, 200 watts. Passe au niveau 6. Vise 25 kilomètres-heure.');
  });
});
