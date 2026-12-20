import { describe, expect, test } from 'vitest';
import { EXERCISES, LEVELS, STRENGTH_SESSIONS, blockAt, buildBlocks, strengthLoad, suggestLevel, totalS, type StrengthLog, type StrengthSession } from '../src/core/strength';

const two: StrengthSession = { id: 't', name: 'T', description: '', exercises: ['squat', 'fente-arriere'] };

describe('déroulé', () => {
  test('niveau 2 : 3 tours, unilatéral en deux côtés, repos intercalés sans repos final', () => {
    const b = buildBlocks(two, 2);
    const work = b.filter((x) => x.kind === 'work');
    expect(work).toHaveLength(9);
    expect(work.filter((x) => x.exId === 'fente-arriere').map((x) => x.side)).toEqual(['gauche', 'droite', 'gauche', 'droite', 'gauche', 'droite']);
    expect(b.filter((x) => x.kind === 'rest')).toHaveLength(8);
    expect(b[0].kind).toBe('work');
    expect(b.at(-1)!.kind).toBe('work');
    expect(totalS(b)).toBe(9 * 40 + 8 * 20);
    expect(b.find((x) => x.kind === 'rest')!.exId).toBe('fente-arriere'); // le repos annonce l'exercice suivant
  });
  test('mobilité : un tour, 45 s par étirement, sans repos', () => {
    const mob = STRENGTH_SESSIONS.find((s) => s.id === 'renfo-mobilite')!;
    const b = buildBlocks(mob, 3);
    expect(b.every((x) => x.kind === 'work' && x.durationS === 45 && x.round === 1)).toBe(true);
  });
  test('blockAt', () => {
    const b = buildBlocks(two, 1);
    expect(blockAt(b, 0)).toMatchObject({ index: 0, remainingS: 30 });
    expect(blockAt(b, 29.5)).toMatchObject({ index: 0 });
    expect(blockAt(b, 30)).toMatchObject({ index: 1, remainingS: 20 });
    expect(blockAt(b, totalS(b))).toBeNull();
  });
  test('niveaux de la spec', () => {
    expect(LEVELS).toEqual({ 1: { workS: 30, restS: 20, rounds: 2 }, 2: { workS: 40, restS: 20, rounds: 3 }, 3: { workS: 50, restS: 15, rounds: 3 } });
  });
});

test('catalogue : 6 séances qui ne citent que des exercices existants', () => {
  expect(STRENGTH_SESSIONS.map((s) => s.id)).toEqual(['renfo-gainage', 'renfo-jambes', 'renfo-dos', 'renfo-complet', 'renfo-express', 'renfo-mobilite']);
  const ids = new Set(EXERCISES.map((e) => e.id));
  for (const s of STRENGTH_SESSIONS) for (const e of s.exercises) expect(ids.has(e), `${s.id}: ${e}`).toBe(true);
  for (const e of EXERCISES) { expect(e.cue.length).toBeGreaterThan(5); expect(e.how.length).toBeGreaterThan(10); }
});

describe('niveau proposé', () => {
  const log = (sessionId: string, level: 1 | 2 | 3, feeling: number | undefined, day: number): StrengthLog =>
    ({ id: `${sessionId}${day}`, sessionId, name: '', level, startedAt: `2026-12-${String(day).padStart(2, '0')}T18:00:00Z`, durationS: 900, completed: true, feeling });
  test('aucun → 1', () => expect(suggestLevel('renfo-jambes', [])).toBe(1));
  test('facile → monte, dur → baisse, bornes 1 à 3, dernière fois seulement', () => {
    expect(suggestLevel('renfo-jambes', [log('renfo-jambes', 1, 5, 2)])).toBe(2);
    expect(suggestLevel('renfo-jambes', [log('renfo-jambes', 1, 9, 2)])).toBe(1);
    expect(suggestLevel('renfo-jambes', [log('renfo-jambes', 3, 3, 2)])).toBe(3);
    expect(suggestLevel('renfo-jambes', [log('renfo-jambes', 2, 7, 2)])).toBe(2);
    expect(suggestLevel('renfo-jambes', [log('renfo-jambes', 2, 3, 5), log('renfo-jambes', 2, 9, 8), log('renfo-dos', 1, 2, 9)])).toBe(1);
  });
});

test('charge', () => expect(strengthLoad(1800)).toBe(18));
