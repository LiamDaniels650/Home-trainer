import { describe, expect, test } from 'vitest';
import { buildBikeWorkout } from '../src/core/bikeBuild';
import { stageCap, stageOf } from '../src/core/progression';
import { guided } from './helpers-session';

const seuil = (day: number, o: { pct?: number; feeling?: number; stopAfter?: number } = {}) => {
  const w = buildBikeWorkout('seuil', 60, false, 1);
  const results = w.steps.map((st, i) => ({
    w: Math.round(((st.kind === 'work' && st.pct === 97 ? (o.pct ?? 100) : 100) / 100) * (st.pct / 100) * 200),
    s: o.stopAfter != null && i > o.stopAfter ? 0 : st.durationS,
  }));
  return guided({ day, id: 'coach-seuil', steps: w.steps, results, feeling: o.feeling });
};

describe('paliers', () => {
  test('plafond d\'effort par palier', () => {
    expect(stageCap('seuil', 1)).toBe(24);
    expect(stageCap('seuil', 3)).toBe(30);
    expect(stageCap('vo2', 1)).toBe(12);
  });
  test('départ au palier 1, +1 par séance réussie', () => {
    expect(stageOf('seuil', [])).toBe(1);
    expect(stageOf('seuil', [seuil(1), seuil(5)])).toBe(3);
    expect(stageOf('seuil', [seuil(1, { feeling: 6 })])).toBe(2);
  });
  test('ressenti 9 ou effort manqué : un palier de moins', () => {
    expect(stageOf('seuil', [seuil(1), seuil(3), seuil(5, { feeling: 9 })])).toBe(2);
    expect(stageOf('seuil', [seuil(1), seuil(3), seuil(5, { pct: 85 })])).toBe(2);
    expect(stageOf('seuil', [seuil(1, { feeling: 10 })])).toBe(1);
  });
  test('effort juste ou ressenti 8 : palier inchangé', () => {
    expect(stageOf('seuil', [seuil(1), seuil(3, { pct: 92 })])).toBe(2);
    expect(stageOf('seuil', [seuil(1), seuil(3, { feeling: 8 })])).toBe(2);
  });
  test('séance arrêtée avant le dernier effort : inchangé', () => {
    expect(stageOf('seuil', [seuil(1), seuil(3, { stopAfter: 1 })])).toBe(2);
  });
  test('ordre chronologique, et seulement les séances de ce type', () => {
    const other = { ...seuil(2), workout: { ...seuil(2).workout!, id: 'coach-vo2' } };
    expect(stageOf('seuil', [seuil(5, { feeling: 9 }), seuil(1), other])).toBe(1);
  });
});
