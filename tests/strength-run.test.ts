import { describe, expect, test } from 'vitest';
import { StrengthRun, strengthPhrase } from '../src/core/strengthRun';
import { buildBlocks, type StrengthSession } from '../src/core/strength';

const s: StrengthSession = { id: 't', name: 'T', description: '', exercises: ['squat', 'planche-laterale'] };

test('phrases', () => {
  const b = buildBlocks(s, 2);
  expect(strengthPhrase(b[0])).toBe("Squat, 40 secondes. Fesses en arrière, genoux dans l'axe des pieds.");
  expect(strengthPhrase(b[1])).toBe('Repos, 20 secondes. Ensuite : gainage latéral, côté gauche.');
  expect(strengthPhrase(b[2])).toBe("Gainage latéral, côté gauche, 40 secondes. Hanches hautes, ne t'affaisse pas.");
});

describe('déroulé minuté', () => {
  const b = buildBlocks(s, 1); // 30 s d'effort, 20 s de repos
  test('annonce chaque bloc une fois, compte 3-2-1 en fin d\'effort, puis la fin', () => {
    const r = new StrengthRun(b, 0);
    const said: string[] = [];
    for (let t = 0; t <= 400_000; t += 250) said.push(...r.tick(t));
    expect(said.filter((x) => x.startsWith('Squat'))).toHaveLength(2);
    expect(said.filter((x) => x === '3')).toHaveLength(6); // 6 efforts
    expect(said.at(-1)).toBe('Séance terminée. Bravo !');
    expect(r.done(400_000)).toBe(true);
  });
  test('pause : le temps s\'arrête, pas de nouvelle annonce à la reprise', () => {
    const r = new StrengthRun(b, 0);
    r.tick(0);
    r.tick(10_000);
    r.pause(10_000);
    expect(r.elapsed(60_000)).toBe(10);
    expect(r.tick(60_000)).toEqual([]);
    r.resume(60_000);
    expect(r.elapsed(65_000)).toBe(15);
    expect(r.tick(65_000)).toEqual([]);
  });
  test('passer : va au début du bloc suivant et l\'annonce', () => {
    const r = new StrengthRun(b, 0);
    r.tick(0);
    r.skip(5_000);
    expect(r.elapsed(5_000)).toBe(30);
    expect(r.tick(5_000)[0]).toMatch(/^Repos/);
  });
});

test('temps réellement fait : ni les pauses ni les exercices passés ne comptent', () => {
  const r = new StrengthRun(buildBlocks(s, 1), 0);
  r.skip(10_000);   // 10 s faites, on saute 20 s
  r.pause(15_000);  // 15 s faites
  r.resume(60_000);
  expect(r.activeS(70_000)).toBe(25);
  expect(r.elapsed(70_000)).toBe(45); // position dans le déroulé : 30 (saut) + 5 + 10
});
