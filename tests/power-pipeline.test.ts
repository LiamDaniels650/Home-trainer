import { expect, test } from 'vitest';
import { WheelTracker } from '../src/core/csc';
import { Recorder } from '../src/core/recorder';
import { speedForPower } from '../src/core/power';
import { normalizedPower } from '../src/core/metrics';

/** Cycliste à puissance constante ; capteur à ~1 Hz avec gigue, retards groupés et paquets perdus. */
function run(opts: { pTrue: number; level: number; inertia: number; jitter: number; lateProb: number; lossProb: number; seed: number }) {
  let seed = opts.seed; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const circ = 2.105, dur = 1200;
  const vSteady = speedForPower(opts.pTrue, opts.level) / 3.6;
  // trajectoire réelle : petites variations autour de la vitesse d'équilibre (± 0,3 km/h)
  const dt = 0.01; let pos = 0, revs = 0, lastRev = 0, t = 0, wob = 0;
  const packets: { arrive: number; revs: number; time: number }[] = [];
  let nextSend = rnd();
  while (t < dur + 2) {
    wob += (rnd() - 0.5) * 0.02; wob *= 0.995;
    const v = vSteady * (1 + 0.01 * wob);
    pos += v * dt; t += dt;
    while (pos >= circ) { pos -= circ; revs++; lastRev = t; }
    if (t >= nextSend) {
      if (rnd() >= opts.lossProb) {
        const delay = rnd() < opts.lateProb ? 0.3 + rnd() * 1.5 : 0.02 + rnd() * 0.05;
        // le Bluetooth livre les messages dans l'ordre : un message retardé retarde aussi les suivants
        const prev = packets.length ? packets[packets.length - 1].arrive : 0;
        packets.push({ arrive: Math.max(prev, t + delay), revs, time: Math.round(lastRev * 1024) % 65536 });
      }
      nextSend += 1 + (rnd() - 0.5) * 2 * opts.jitter;
    }
  }
  packets.sort((a, b) => a.arrive - b.arrive);
  const tracker = new WheelTracker(2105);
  const rec = new Recorder({ startedAt: new Date(0), level: opts.level, calib: 1, hrMax: 190, autoPause: false, inertiaKg: opts.inertia });
  let k = 0;
  for (let s = 1; s <= dur; s++) {
    while (k < packets.length && packets[k].arrive <= s) { tracker.update(packets[k].revs, packets[k].time, packets[k].arrive * 1000); k++; }
    rec.tick({ distM: tracker.distanceM(), speed: tracker.speedKmh(s * 1000), hr: null, dynamics: tracker.dynamics(s * 1000) });
  }
  const p = rec.samples.slice(30).map((x) => x.power);
  const avg = p.reduce((a, b) => a + b, 0) / p.length;
  const sd = Math.sqrt(p.reduce((a, b) => a + (b - avg) ** 2, 0) / p.length);
  let best5 = 0; for (let i = 5; i <= p.length; i++) best5 = Math.max(best5, p.slice(i - 5, i).reduce((a, b) => a + b, 0) / 5);
  const zeros = p.filter((x) => x === 0).length;
  return { avg: Math.round(avg), sd: Math.round(sd), np: normalizedPower(p), best5: Math.round(best5), max: Math.max(...p), zeros };
}

const truth = 180;
for (const [label, o] of [
  ['capteur parfait', { jitter: 0, lateProb: 0, lossProb: 0 }],
  ['gigue de ± 0,1 s', { jitter: 0.1, lateProb: 0, lossProb: 0 }],
  ['messages retardés (20 %)', { jitter: 0.1, lateProb: 0.2, lossProb: 0 }],
  ['retards et pertes de messages (5 %)', { jitter: 0.1, lateProb: 0.2, lossProb: 0.05 }],
] as const) {
  test(`puissance juste malgré un capteur irrégulier : ${label}`, () => {
    const r = run({ pTrue: truth, level: 2, inertia: 10, seed: 7, ...o });
    expect(Math.abs(r.avg - truth) / truth).toBeLessThanOrEqual(0.01);
    expect(Math.abs(r.np! - truth) / truth).toBeLessThanOrEqual(0.01);
    expect(r.best5).toBeLessThanOrEqual(truth * 1.03);
    expect(r.zeros).toBe(0); // un message perdu ne fait plus tomber la puissance à 0
  });
}
