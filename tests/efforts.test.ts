import { describe, expect, test } from 'vitest';
import { effortsOf, effortsVerdict, proposedFtp } from '../src/core/efforts';
import { guided } from './helpers-session';
import type { WorkoutStep } from '../src/core/types';

const st = (min: number, kind: WorkoutStep['kind'], pct: number): WorkoutStep => ({ durationS: min * 60, kind, pct });
const steps = [st(10, 'warmup', 50), st(10, 'work', 100), st(5, 'rest', 55), st(10, 'work', 100), st(5, 'rest', 55), st(10, 'work', 100), st(5, 'cooldown', 50)];

describe('bilan des efforts', () => {
  test('tenu, juste, manqué', () => {
    const s = guided({ steps, results: [{ w: 100, s: 600 }, { w: 196, s: 600 }, { w: 110, s: 300 }, { w: 184, s: 600 }, { w: 110, s: 300 }, { w: 160, s: 600 }, { w: 100, s: 300 }], cad: 85 });
    const e = effortsOf(s);
    expect(e.map((x) => x.status)).toEqual(['tenu', 'juste', 'manque']);
    expect(e[0]).toMatchObject({ index: 1, targetW: 200, avgW: 196, pct: 98, heldPct: 100, cadence: 85 });
    expect(effortsVerdict(e)).toEqual({ held: 1, total: 3, success: false, failed: true });
  });
  test('durée tenue trop courte : manqué', () => {
    const s = guided({ steps: [st(10, 'work', 100)], results: [{ w: 210, s: 480 }] });
    expect(effortsOf(s)[0]).toMatchObject({ status: 'manque', heldPct: 80 });
  });
  test('tout tenu : réussite', () => {
    const e = effortsOf(guided({ steps }));
    expect(effortsVerdict(e)).toEqual({ held: 3, total: 3, success: true, failed: false });
  });
  test('séance sans programme ou sans résultats : rien', () => {
    const s = guided({ steps });
    expect(effortsOf({ ...s, workout: undefined })).toEqual([]);
    expect(effortsOf({ ...s, workout: { ...s.workout!, results: [] } })).toEqual([]);
    expect(effortsVerdict([])).toEqual({ held: 0, total: 0, success: false, failed: false });
  });
});

describe('FTP proposée', () => {
  test('95 % de la meilleure 20 min si au moins 3 W au-dessus', () => {
    expect(proposedFtp(guided({ steps, best20: 200 }), 180)).toBe(190);
    expect(proposedFtp(guided({ steps, best20: 200 }), 188)).toBeNull();
    expect(proposedFtp(guided({ steps, best20: 200 }), 187)).toBe(190);
    expect(proposedFtp(guided({ steps }), 180)).toBeNull();
  });
  test('jamais pour le test en rampe (il a son propre calcul)', () => {
    expect(proposedFtp(guided({ steps, best20: 250, id: 'preset-ftp-ramp' }), 180)).toBeNull();
  });
});

test('le complément d\'endurance (65 %) n\'est pas un effort', () => {
  const s = guided({ steps: [st(10, 'warmup', 55), st(12, 'work', 97), st(4, 'rest', 55), st(12, 'work', 97), st(17, 'work', 65), st(5, 'cooldown', 50)] });
  expect(effortsOf(s).map((e) => e.index)).toEqual([1, 3]);
});

test('test en rampe : pas de bilan d\'efforts (on s\'arrête quand on ne tient plus)', () => {
  expect(effortsOf(guided({ id: 'preset-ftp-ramp', steps: [st(1, 'work', 100), st(1, 'work', 110)] }))).toEqual([]);
});
