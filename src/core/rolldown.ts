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

/** plage utilisée pour l'ajustement de la courbe de ralentissement (plus large que 32 → 16 : plus de points) */
export const FIT_FROM_KMH = 34;
export const FIT_TO_KMH = 10;

interface Interval { t0: number; t1: number; v: number }

/** Vitesses moyennes (m/s) entre notifications successives, avec leurs bornes de temps (s, déroulées). */
function intervals(events: CscEvent[], circ: number): Interval[] {
  const out: Interval[] = [];
  let tAcc = 0;
  for (let i = 1; i < events.length; i++) {
    const dT = ((events[i].time1024 - events[i - 1].time1024 + 65536) % 65536) / 1024;
    const dRev = (events[i].revs - events[i - 1].revs) >>> 0;
    if (dT === 0 || dRev === 0) { tAcc += dT; continue; }
    out.push({ t0: tAcc, t1: tAcc + dT, v: (dRev * circ) / dT });
    tAcc += dT;
  }
  return out;
}

/** Distances parcourues (m) depuis ts[0], aux instants ts, en roue libre (m·dv/dt = −(F_Elite + ΔF)). */
function coastDistances(v0: number, ts: number[], level: number, massKg: number, offsetN: number): number[] {
  const acc = (v: number) => (v > 0.3 ? -(forceRef(v, level) + offsetN) / massKg : 0);
  const out: number[] = [];
  const dt = 0.01;
  let v = v0, s = 0, t = ts[0];
  for (const target of ts) {
    while (t + dt <= target) {
      const vm = Math.max(0, v + (acc(v) * dt) / 2);
      s += vm * dt;
      v = Math.max(0, v + acc(vm) * dt);
      t += dt;
    }
    out.push(s + v * (target - t));
  }
  return out;
}

function golden(f: (x: number) => number, a: number, b: number, iterations: number): number {
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a), d = a + g * (b - a), fc = f(c), fd = f(d);
  for (let i = 0; i < iterations; i++) {
    if (fc < fd) { b = d; d = c; fd = fc; c = b - g * (b - a); fc = f(c); } else { a = c; c = d; fc = fd; d = a + g * (b - a); fd = f(d); }
  }
  return (a + b) / 2;
}

/**
 * Ajuste le modèle de roue libre sur tous les points entre 34 et 10 km/h (moindres carrés sur les vitesses moyennes).
 * Sans masse connue (référence) : trouve la masse équivalente, frottement nul. Avec la masse de la référence : trouve ΔF.
 * Renvoie la durée 32 → 16 km/h équivalente (même unité que l'ancienne mesure, donc compatible avec les références).
 */
export function fitCoast(pts: Interval[], level: number, massKg: number | null): { durationS: number; param: number } | null {
  const lo = kmh2ms(FIT_TO_KMH), hi = kmh2ms(FIT_FROM_KMH);
  const sel = pts.filter((p) => p.v <= hi && p.v >= lo);
  if (sel.length < 4) return null;
  const ts = [sel[0].t0, ...sel.map((p) => p.t1)];
  const sse = (v0: number, par: number) => {
    const d = coastDistances(v0, ts, level, massKg ?? par, massKg == null ? 0 : par);
    let e = 0;
    sel.forEach((p, i) => { e += ((d[i + 1] - d[i]) / (p.t1 - p.t0) - p.v) ** 2 * (p.t1 - p.t0); });
    return e;
  };
  const bestV0 = (par: number) => golden((v0) => sse(v0, par), sel[0].v * 0.95, sel[0].v * 1.15, 24);
  const minF = Math.min(...[16, 20, 25, 30].map((k) => forceRef(kmh2ms(k), level)));
  const par = massKg == null
    ? golden((m) => sse(bestV0(m), m), 1, 80, 30)
    : golden((n) => sse(bestV0(n), n), -0.9 * minF, 40, 30);
  return { durationS: massKg == null ? coastTime(level, par, 0) : coastTime(level, massKg, par), param: par };
}

/**
 * Mesure la roue libre à partir des notifications du capteur de vitesse.
 * Avec `fit` (niveau, et masse de la référence si elle existe) : durée 32 → 16 km/h tirée de l'ajustement de toute la courbe ;
 * sinon (ou si l'ajustement manque de points) : temps entre les passages à 32 et 16 km/h.
 */
export function analyseRolldown(events: CscEvent[], circumferenceMm: number, w: Window = DEFAULT_WINDOW, fit?: { level: number; massKg: number | null }): RolldownResult {
  const all = intervals(events, circumferenceMm / 1000);
  const pts = all.map((p) => ({ t: (p.t0 + p.t1) / 2, v: p.v * 3.6 }));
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
  const tEnd = fit ? Math.max(t16, crossing(FIT_TO_KMH) ?? t16) : t16;
  let low = pts[peak].v;
  for (let i = peak + 1; i < pts.length && pts[i - 1].t <= tEnd; i++) {
    if (pts[i].v > low + 1.5) return { ok: false, reason: "Tu as repédalé pendant la mesure. Recommence en laissant la roue ralentir seule." };
    low = Math.min(low, pts[i].v);
  }
  if (fit) {
    const f = fitCoast(all.slice(peak), fit.level, fit.massKg);
    if (f && Number.isFinite(f.durationS) && f.durationS > 0) return { ok: true, durationS: f.durationS };
  }
  return { ok: true, durationS: t16 - t32 };
}

/** Durées de plusieurs essais combinées : médiane à partir de 3 (un essai raté pèse peu), sinon moyenne. */
export function combineRuns(runs: number[]): number | null {
  if (!runs.length) return null;
  if (runs.length < 3) return runs.reduce((a, b) => a + b, 0) / runs.length;
  const s = [...runs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
