// @vitest-environment jsdom
import { describe, expect, test } from 'vitest';
import { adviseLevel, gradeAt, parseGpx, positionAt, remainingGain, suggestLevel } from '../src/core/gpx';

// ~111,2 m par 0,001° de latitude
const trk = (pts: [number, number, number?][], name = 'Col test') => `<?xml version="1.0"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${name}</name><trkseg>
${pts.map(([la, lo, e]) => `<trkpt lat="${la}" lon="${lo}">${e != null ? `<ele>${e}</ele>` : ''}</trkpt>`).join('\n')}
</trkseg></trk></gpx>`;

describe('parseGpx', () => {
  test('trace : distance, dénivelé, nom', () => {
    const r = parseGpx(trk([[45, 6, 100], [45.001, 6, 110], [45.002, 6, 105], [45.003, 6, 120]]));
    expect(r.name).toBe('Col test');
    expect(r.points).toHaveLength(4);
    expect(r.distanceM).toBeCloseTo(333.6, 0);
    expect(r.gainM).toBeCloseTo(25, 5);
    expect(r.hasElevation).toBe(true);
    expect(r.points[3].d).toBeCloseTo(r.distanceM, 6);
  });
  test('itinéraire (rtept) accepté', () => {
    const xml = `<gpx><rte><name>R</name><rtept lat="45" lon="6"><ele>1</ele></rtept><rtept lat="45.01" lon="6"><ele>2</ele></rtept></rte></gpx>`;
    expect(parseGpx(xml).points).toHaveLength(2);
  });
  test('points à moins de 5 m fusionnés', () => {
    const r = parseGpx(trk([[45, 6, 100], [45.00001, 6, 100], [45.001, 6, 100]]));
    expect(r.points).toHaveLength(2);
  });
  test('sans altitude : route plate', () => {
    const r = parseGpx(trk([[45, 6], [45.001, 6]]));
    expect(r.hasElevation).toBe(false);
    expect(r.gainM).toBe(0);
    expect(r.points.every((p) => p.ele === 0)).toBe(true);
  });
  test('nom par défaut si absent', () => {
    expect(parseGpx(`<gpx><trk><trkseg><trkpt lat="45" lon="6"/><trkpt lat="45.01" lon="6"/></trkseg></trk></gpx>`, 'mon-fichier').name).toBe('mon-fichier');
  });
  test('au plus 5000 points', () => {
    const pts: [number, number, number][] = Array.from({ length: 12000 }, (_, i) => [45 + i * 0.0001, 6, 100]);
    const r = parseGpx(trk(pts));
    expect(r.points.length).toBeLessThanOrEqual(5000);
    expect(r.distanceM).toBeCloseTo(11999 * 11.12, -2);
  });
  test('fichier invalide ou trop court refusé', () => {
    expect(() => parseGpx('pas du xml')).toThrow(/GPX/);
    expect(() => parseGpx(trk([[45, 6, 1]]))).toThrow(/points/);
    expect(() => parseGpx(trk([[200, 6, 1], [45, 6, 1]]))).toThrow(/points/);
  });
});

describe('position et pente', () => {
  const r = parseGpx(trk([[45, 6, 100], [45.001, 6, 110], [45.002, 6, 110], [45.003, 6, 100]]));
  const seg = r.points[1].d;
  test('interpolation de la position', () => {
    const p = positionAt(r, seg / 2);
    expect(p.lat).toBeCloseTo(45.0005, 6);
    expect(p.ele).toBeCloseTo(105, 6);
  });
  test('bornes', () => {
    expect(positionAt(r, -10).ele).toBe(100);
    expect(positionAt(r, 1e9).ele).toBe(100);
  });
  test('pente sur les 100 m à venir', () => {
    expect(gradeAt(r, 0)).toBeCloseTo(9, 0); // 10 m sur 111 m
    expect(gradeAt(r, seg + 1)).toBeCloseTo(0, 1);
    expect(gradeAt(r, 2 * seg + 1)).toBeCloseTo(-9, 0);
  });
  test('pente en bout de route : dernier tronçon', () => {
    expect(gradeAt(r, r.distanceM)).toBeCloseTo(-9, 0);
  });
  test('dénivelé positif restant', () => {
    expect(remainingGain(r, 0)).toBeCloseTo(10, 6);
    expect(remainingGain(r, seg / 2)).toBeCloseTo(5, 6);
    expect(remainingGain(r, seg)).toBe(0);
  });
});

test('niveau conseillé', () => {
  expect(suggestLevel(0, 3)).toBe(3);
  expect(suggestLevel(1.9, 3)).toBe(3);
  expect(suggestLevel(2, 3)).toBe(4);
  expect(suggestLevel(6.5, 3)).toBe(6);
  expect(suggestLevel(15, 3)).toBe(8);
  expect(suggestLevel(-1.9, 3)).toBe(3);
  expect(suggestLevel(-2.5, 3)).toBe(2);
  expect(suggestLevel(-8, 1)).toBe(1);
});

describe('corrections relecture', () => {
  test("altitude GPS bruitée : pas de faux pics de pente ni de D+ gonflé", () => {
    // 2 km plat à 100 m, bruit de ±4 m tous les 10 m
    const pts: [number, number, number][] = Array.from({ length: 201 }, (_, i) => [45 + (i * 10) / 111195, 6, 100 + (i % 2 ? 4 : -4)]);
    const r = parseGpx(trk(pts));
    expect(r.gainM).toBeLessThan(5);
    let maxAbs = 0;
    for (let d = 0; d < r.distanceM; d += 10) maxAbs = Math.max(maxAbs, Math.abs(gradeAt(r, d)));
    expect(maxAbs).toBeLessThan(2);
  });
  test('une vraie montée reste une montée', () => {
    const pts: [number, number, number][] = Array.from({ length: 201 }, (_, i) => [45 + (i * 10) / 111195, 6, 100 + i * 0.7 + (i % 2 ? 2 : -2)]);
    const r = parseGpx(trk(pts));
    expect(r.gainM).toBeGreaterThan(125);
    expect(r.gainM).toBeLessThan(150);
    expect(gradeAt(r, 1000)).toBeCloseTo(7, 0);
  });
  test('lat/lon absents ou altitude vide : point ignoré, pas de (0,0) ni de chute à 0 m', () => {
    const xml = `<gpx><trk><trkseg>
      <trkpt lat="45" lon="6"><ele>100</ele></trkpt>
      <trkpt lon="6"><ele>100</ele></trkpt>
      <trkpt lat="45.001" lon="6"><ele></ele></trkpt>
      <trkpt lat="45.002" lon="6"><ele>100</ele></trkpt>
    </trkseg></trk></gpx>`;
    const r = parseGpx(xml);
    expect(r.distanceM).toBeLessThan(300);
    expect(r.points.every((p) => p.ele === 100)).toBe(true);
  });
  test('nom : celui de la trace, pas celui d\'un point de passage', () => {
    const xml = `<gpx><metadata></metadata><wpt lat="45" lon="6"><name>Boulangerie</name></wpt>
      <trk><name>Tour du lac</name><trkseg><trkpt lat="45" lon="6"/><trkpt lat="45.01" lon="6"/></trkseg></trk></gpx>`;
    expect(parseGpx(xml).name).toBe('Tour du lac');
  });
  test('nom des métadonnées en priorité', () => {
    const xml = `<gpx><metadata><name>Sortie du dimanche</name></metadata>
      <trk><name>Trace 1</name><trkseg><trkpt lat="45" lon="6"/><trkpt lat="45.01" lon="6"/></trkseg></trk></gpx>`;
    expect(parseGpx(xml).name).toBe('Sortie du dimanche');
  });
});

describe('conseil de niveau stable', () => {
  test('pente qui oscille autour du seuil : il faut 1 % de marge pour changer', () => {
    expect(adviseLevel(2.6, 3, 3, 60)).toBe(3);
    expect(adviseLevel(3.1, 3, 3, 60)).toBe(4);
    expect(adviseLevel(1.4, 3, 4, 60)).toBe(4);
    expect(adviseLevel(0.9, 3, 4, 60)).toBe(3);
    expect(adviseLevel(-2.6, 3, 3, 60)).toBe(3);
    expect(adviseLevel(-3.1, 3, 3, 60)).toBe(2);
  });
  test('au moins 45 s entre deux conseils', () => {
    expect(adviseLevel(3.5, 3, 3, 44)).toBe(3);
    expect(adviseLevel(3.5, 3, 3, 45)).toBe(4);
    expect(adviseLevel(5.5, 3, 3, 10)).toBe(3); // 2 niveaux d'écart : on attend
  });
  test('grand changement de pente : effet immédiat', () => {
    expect(adviseLevel(9, 3, 3, 2)).toBe(7);
    expect(adviseLevel(-5, 3, 6, 2)).toBe(2);
  });
  test('sans conseil précédent : niveau direct', () => {
    expect(adviseLevel(2.2, 3, null, 0)).toBe(4);
  });
  test('route vallonnée : pas plus d\'un changement toutes les 45 s', () => {
    let prev: number | null = null, held = 0, changes = 0;
    for (let t = 0; t < 600; t++) {
      const g = 2.5 + 1.5 * Math.sin(t / 3); // pente qui oscille entre 1 et 4 %
      const a = adviseLevel(g, 3, prev, held);
      if (prev != null && a !== prev) { changes++; held = 0; } else held++;
      prev = a;
    }
    expect(changes).toBeLessThanOrEqual(600 / 45);
  });
});

describe('dénivelé d\'un fichier propre', () => {
  test('petites bosses régulières (sans bruit) : le D+ est presque entièrement compté', () => {
    // 5 km, bosses de 5 m (± 2,5 m) tous les 300 m, points tous les 20 m : environ 16 bosses × 5 m = 83 m
    const pts: [number, number, number][] = Array.from({ length: 251 }, (_, i) => [45 + (i * 20) / 111195, 6, 100 + 2.5 * Math.sin((2 * Math.PI * i * 20) / 300)]);
    const r = parseGpx(trk(pts));
    let truth = 0;
    for (let i = 1; i < pts.length; i++) truth += Math.max(0, pts[i][2] - pts[i - 1][2]);
    expect(r.gainM).toBeGreaterThan(truth * 0.85);
    expect(r.gainM).toBeLessThanOrEqual(truth + 0.5);
  });
});

describe('plusieurs traces dans un fichier', () => {
  const two = `<gpx><trk><name>Aller</name><trkseg><trkpt lat="45" lon="6"><ele>100</ele></trkpt><trkpt lat="45.01" lon="6"><ele>100</ele></trkpt></trkseg></trk>
    <trk><name>Retour</name><trkseg><trkpt lat="46" lon="7"><ele>100</ele></trkpt><trkpt lat="46.01" lon="7"><ele>100</ele></trkpt></trkseg></trk></gpx>`;
  test('seule la première trace est importée, sans ligne droite vers la suivante', () => {
    const r = parseGpx(two);
    expect(r.name).toBe('Aller');
    expect(r.distanceM).toBeCloseTo(1112, -1);
    expect(r.warning).toMatch(/2 traces/);
  });
  test('plusieurs segments d\'une même trace : gardés ensemble', () => {
    const segs = `<gpx><trk><name>T</name><trkseg><trkpt lat="45" lon="6"/><trkpt lat="45.01" lon="6"/></trkseg>
      <trkseg><trkpt lat="45.01" lon="6"/><trkpt lat="45.02" lon="6"/></trkseg></trk></gpx>`;
    const r = parseGpx(segs);
    expect(r.distanceM).toBeCloseTo(2224, -1);
    expect(r.warning).toBeUndefined();
  });
});
