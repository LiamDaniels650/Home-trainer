import { expect, test } from 'vitest';
import { WheelTracker } from '../src/core/csc';
import { Recorder } from '../src/core/recorder';
import { powerExact } from '../src/core/power';

/** Cycliste qui passe de 150 à 300 W à t = 30 s (physique du volant : m dv/dt = P/v − F). Capteur à 1 Hz. */
function trace(m: number) {
  const level = 2, dt = 0.001, circ = 2.105;
  let v = 25 / 3.6, pos = 0, revs = 0, lastRev = 0, t = 0;
  // vitesse d'équilibre à 150 W
  for (let i = 0; i < 200000; i++) { const F = powerExact(v * 3.6, level) / v; v += ((150 / v - F) / m) * dt; }
  const packets: { at: number; revs: number; time: number }[] = [];
  let next = 0.37;
  while (t < 60) {
    const p = t < 30 ? 150 : 300;
    const F = powerExact(v * 3.6, level) / v;
    v += ((p / v - F) / m) * dt;
    pos += v * dt; t += dt;
    while (pos >= circ) { pos -= circ; revs++; lastRev = t; }
    if (t >= next) { packets.push({ at: t + 0.03, revs, time: Math.round(lastRev * 1024) % 65536 }); next += 1; }
  }
  const tr = new WheelTracker(2105);
  const rec = new Recorder({ startedAt: new Date(0), level, calib: 1, hrMax: 190, autoPause: false, inertiaKg: m });
  let k = 0;
  for (let s = 1; s <= 60; s++) {
    while (k < packets.length && packets[k].at <= s) { tr.update(packets[k].revs, packets[k].time, packets[k].at * 1000); k++; }
    rec.tick({ distM: tr.distanceM(), speed: tr.speedKmh(s * 1000), hr: null, dynamics: tr.dynamics(s * 1000) });
  }
  return rec.samples.map((x) => x.power);
}

test('passage brusque de 150 à 300 W : affiché en 3 s, sans dépassement, stable ensuite', () => {
  const p = trace(14);
  expect(p[32]).toBeGreaterThanOrEqual(270); // 3e seconde après le changement
  expect(Math.max(...p.slice(30, 45))).toBeLessThanOrEqual(315); // pas plus de 5 % de dépassement
  const steady = p.slice(40, 60), avg = steady.reduce((a, b) => a + b, 0) / steady.length;
  expect(Math.abs(avg - 300)).toBeLessThanOrEqual(3);
  expect(Math.sqrt(steady.reduce((a, b) => a + (b - avg) ** 2, 0) / steady.length)).toBeLessThan(3);
});
