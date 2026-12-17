import { powerExact } from './power';

/**
 * Test de roue libre (étalonnage). Voir docs/superpowers/specs/2026-12-17-etalonnage-design.md.
 * En roue libre : m·dv/dt = −(F_Elite(v) + ΔF). La référence fixe m ; un test ultérieur donne ΔF.
 */
export const ROLLDOWN_FROM_KMH = 32;
export const ROLLDOWN_TO_KMH = 16;
/** écart de temps au-delà duquel on prévient l'utilisateur */
export const ROLLDOWN_WARN_RATIO = 0.3;

export interface CscEvent { revs: number; time1024: number }
export type RolldownResult = { ok: true; durationS: number } | { ok: false; reason: string };

const kmh2ms = (v: number) => v / 3.6;

/** Force de freinage nominale (N) d'après le tableau Elite. */
function forceRef(vMs: number, level: number): number {
  return powerExact(vMs * 3.6, level) / vMs;
}

export interface Window { from: number; to: number }
const DEFAULT_WINDOW: Window = { from: ROLLDOWN_FROM_KMH, to: ROLLDOWN_TO_KMH };

/** ∫ g(v) dv sur la plage de mesure (en m/s), méthode de Simpson. */
function integrate(g: (vMs: number) => number, w: Window = DEFAULT_WINDOW): number {
  const a = kmh2ms(w.to), b = kmh2ms(w.from), n = 200, h = (b - a) / n;
  let s = g(a) + g(b);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * g(a + i * h);
  return (s * h) / 3;
}

/** Durée théorique de la roue libre de 32 à 16 km/h. */
export function coastTime(level: number, massKg: number, offsetN: number, w: Window = DEFAULT_WINDOW): number {
  return integrate((v) => massKg / (forceRef(v, level) + offsetN), w);
}

/** Frottement en plus (N) aujourd'hui par rapport à la référence, à partir des deux durées mesurées. */
/** Masse équivalente (roue + volant, kg) déduite de la roue libre de référence. */
export function equivalentMass(refS: number, level: number, w: Window = DEFAULT_WINDOW): number {
  return refS / integrate((v) => 1 / forceRef(v, level), w);
}

export function frictionOffset(refS: number, todayS: number, level: number, w: Window = DEFAULT_WINDOW): number {
  const mass = equivalentMass(refS, level, w);
  let minF = Infinity;
  for (let k = w.to; k <= w.from; k += 0.5) minF = Math.min(minF, forceRef(kmh2ms(k), level));
  let lo = -0.95 * minF, hi = 50; // coastTime décroît quand le frottement augmente
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (coastTime(level, mass, mid, w) > todayS) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Watts ajoutés par un frottement de `offsetN` newtons à une vitesse donnée. */
export function offsetWatts(offsetN: number, speedKmh: number): number {
  return Math.round(offsetN * kmh2ms(speedKmh)) || 0;
}

/** Mesure la durée de 32 à 16 km/h à partir des notifications du capteur de vitesse. */
export function analyseRolldown(events: CscEvent[], circumferenceMm: number, w: Window = DEFAULT_WINDOW): RolldownResult {
  const circ = circumferenceMm / 1000;
  // temps et tours cumulés (rebouclage 16 bits / 32 bits géré), en ignorant les notifications répétées
  const pts: { t: number; v: number }[] = [];
  let tAcc = 0;
  for (let i = 1; i < events.length; i++) {
    const dT = ((events[i].time1024 - events[i - 1].time1024 + 65536) % 65536) / 1024;
    const dRev = (events[i].revs - events[i - 1].revs) >>> 0;
    if (dT === 0 || dRev === 0) { tAcc += dT; continue; }
    pts.push({ t: tAcc + dT / 2, v: ((dRev * circ) / dT) * 3.6 });
    tAcc += dT;
  }
  let peak = 0;
  pts.forEach((p, i) => { if (p.v > pts[peak].v) peak = i; });
  if (pts.length && pts[peak].v < w.from) {
    return { ok: false, reason: `Lance la roue au-dessus de ${w.from} km/h avant d'arrêter de pédaler.` };
  }
  if (pts.length < 4) return { ok: false, reason: 'Pas assez de données du capteur de vitesse. Recommence le test.' };

  const crossing = (target: number): number | null => {
    for (let i = peak; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      if (a.v >= target && b.v < target) return a.t + ((a.v - target) / (a.v - b.v)) * (b.t - a.t);
    }
    return null;
  };
  const t32 = crossing(w.from);
  const t16 = crossing(w.to);
  if (t32 == null || t16 == null) {
    return { ok: false, reason: `La roue doit ralentir jusqu'à ${w.to} km/h sans que tu pédales. Recommence le test.` };
  }
  // la vitesse ne doit plus remonter entre le lancement et la fin de la mesure
  let low = pts[peak].v;
  for (let i = peak + 1; i < pts.length && pts[i - 1].t <= t16; i++) {
    if (pts[i].v > low + 1.5) return { ok: false, reason: "Tu as repédalé pendant la mesure. Recommence en laissant la roue ralentir seule." };
    low = Math.min(low, pts[i].v);
  }
  return { ok: true, durationS: t16 - t32 };
}
