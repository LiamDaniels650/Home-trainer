import { describe, expect, test } from 'vitest';
import { estimatePower, powerExact } from '../src/core/power';
import { analyseRolldown, coastTime, frictionOffset, offsetWatts, type CscEvent } from '../src/core/rolldown';

const CIRC = 2105;

/** Simule une roue libre physique et produit les notifications CSC (≈ 1 par seconde) d'un vrai capteur. */
function simulate(opts: { level: number; massKg: number; offsetN?: number; startKmh?: number; t0?: number; repedalAt?: number; every?: number }): CscEvent[] {
  const { level, massKg, offsetN = 0, startKmh = 37, t0 = 0, repedalAt, every = 1 } = opts;
  const dt = 0.001, circ = CIRC / 1000;
  let v = startKmh / 3.6, pos = 0, t = 0, revs = 0, nextNotif = 0;
  let lastRevTime = 0;
  const out: CscEvent[] = [];
  while (v > 4 / 3.6 && t < 90) {
    if (t >= nextNotif) {
      out.push({ revs: revs >>> 0, time1024: Math.round(t0 + lastRevTime * 1024) % 65536 });
      nextNotif += every;
    }
    const F = powerExact(v * 3.6, level) / v + offsetN;
    // coup de pédale d'une seconde en pleine mesure (sans dépasser la vitesse de lancement)
    v += (repedalAt != null && t > repedalAt && t < repedalAt + 1 ? +1.5 : -F / massKg) * dt;
    pos += v * dt;
    t += dt;
    while (pos >= circ) { pos -= circ; revs++; lastRevTime = t; }
  }
  return out;
}

describe('analyse de la roue libre', () => {
  test('mesure le temps de 32 à 16 km/h comme la physique', () => {
    const ev = simulate({ level: 1, massKg: 14 });
    const r = analyseRolldown(ev, CIRC);
    expect(r.ok).toBe(true);
    const expected = coastTime(1, 14, 0);
    expect(r.ok && Math.abs(r.durationS - expected) / expected).toBeLessThan(0.03);
  });
  test('rebouclage du temps du capteur géré', () => {
    const a = analyseRolldown(simulate({ level: 1, massKg: 14 }), CIRC);
    const b = analyseRolldown(simulate({ level: 1, massKg: 14, t0: 65000 }), CIRC);
    expect(a.ok && b.ok && Math.abs(a.durationS - b.durationS)).toBeLessThan(0.05);
  });
  test('vitesse de départ trop basse : refus', () => {
    const r = analyseRolldown(simulate({ level: 1, massKg: 14, startKmh: 28 }), CIRC);
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.reason).toMatch(/32 km\/h/);
  });
  test('reprise du pédalage pendant la mesure : refus', () => {
    const r = analyseRolldown(simulate({ level: 1, massKg: 14, repedalAt: 3 }), CIRC);
    expect(r).toMatchObject({ ok: false });
    expect(!r.ok && r.reason).toMatch(/pédal/);
  });
  test('trop peu de données : refus', () => {
    expect(analyseRolldown([{ revs: 0, time1024: 0 }, { revs: 5, time1024: 1024 }], CIRC)).toMatchObject({ ok: false });
  });
});

describe('correction du frottement', () => {
  test('même temps que la référence : aucune correction', () => {
    const ref = coastTime(1, 14, 0);
    expect(frictionOffset(ref, ref, 1)).toBeCloseTo(0, 6);
  });
  test('rouleau plus serré (+1 N) : retrouvé à partir des temps', () => {
    const ref = coastTime(1, 14, 0);
    const today = coastTime(1, 14, 1);
    expect(today).toBeLessThan(ref);
    expect(frictionOffset(ref, today, 1)).toBeCloseTo(1, 2);
  });
  test('rouleau moins serré : correction négative', () => {
    const ref = coastTime(1, 14, 0);
    expect(frictionOffset(ref, coastTime(1, 14, -0.8), 1)).toBeCloseTo(-0.8, 2);
  });
  test('de bout en bout avec un capteur simulé', () => {
    const ref = analyseRolldown(simulate({ level: 1, massKg: 14 }), CIRC);
    const today = analyseRolldown(simulate({ level: 1, massKg: 14, offsetN: 1.5 }), CIRC);
    expect(ref.ok && today.ok).toBe(true);
    if (ref.ok && today.ok) expect(frictionOffset(ref.durationS, today.durationS, 1)).toBeCloseTo(1.5, 0);
  });
  test('watts ajoutés à une vitesse donnée', () => {
    expect(offsetWatts(1, 30)).toBe(8); // 1 N × 8,33 m/s
    expect(offsetWatts(-0.6, 36)).toBe(-6);
  });
});

describe('puissance avec correction', () => {
  test('frottement ajouté à la puissance Elite', () => {
    expect(estimatePower(30, 3, 1, 1)).toBe(192); // 184 + 8,3
  });
  test('jamais négative', () => {
    expect(estimatePower(5, 1, 1, -20)).toBe(0);
  });
  test('roue arrêtée : 0 W même avec correction', () => {
    expect(estimatePower(0, 3, 1, 2)).toBe(0);
  });
});
