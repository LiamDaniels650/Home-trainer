/**
 * Puissance ESTIMÉE pour l'Elite Novo Force (home trainer classique, 8 niveaux).
 *
 * Source : tableau puissance/vitesse fourni par le support Elite pour chaque niveau
 * (repris par le projet open source vpower-elite-novo-force, licence MIT). Il colle à la seule
 * valeur publiée par Elite : 690 W à 40 km/h au niveau 8.
 * Entre les points : interpolation cubique monotone (passe exactement par les points Elite).
 * Au-delà de 60 km/h : prolongement linéaire avec la pente du dernier intervalle.
 * Le facteur `calib` corrige les écarts propres à l'installation (pression du pneu, serrage du rouleau).
 */
/**
 * version du calcul, enregistrée avec chaque séance :
 * 1 = ancienne estimation, 2 = tableau Elite, 3 = tableau Elite + inertie du volant (puissance dynamique)
 */
export const POWER_MODEL = 3;

const SPEEDS = [0, 10, 20, 30, 40, 50, 60];
const ELITE_W: number[][] = [
  [0, 25, 61, 110, 164, 231, 300], // niveau 1
  [0, 33, 84, 145, 206, 290, 368],
  [0, 43, 108, 184, 267, 356, 441],
  [0, 55, 142, 240, 342, 449, 548],
  [0, 66, 176, 300, 417, 536, 662],
  [0, 83, 210, 360, 511, 647, 799],
  [0, 95, 267, 435, 605, 776, 958],
  [0, 110, 300, 499, 690, 890, 1080], // niveau 8
];

/** Tangentes de Fritsch-Carlson : interpolation sans dépassement, monotone si les données le sont. */
function tangents(y: number[], h: number): number[] {
  const n = y.length;
  const d = y.slice(1).map((v, i) => (v - y[i]) / h);
  const m = y.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2));
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return m;
}

const STEP = SPEEDS[1] - SPEEDS[0];
const TANGENTS = ELITE_W.map((row) => tangents(row, STEP));

export function clampLevel(level: number): number {
  return Math.min(8, Math.max(1, Math.round(level)));
}

/** Puissance non arrondie (W), sans calibration. */
export function powerExact(speedKmh: number, level: number): number {
  if (!(speedKmh > 0)) return 0;
  const k = clampLevel(level) - 1;
  const y = ELITE_W[k], m = TANGENTS[k];
  const last = SPEEDS.length - 1;
  if (speedKmh >= SPEEDS[last]) {
    const slope = (y[last] - y[last - 1]) / STEP;
    return y[last] + slope * (speedKmh - SPEEDS[last]);
  }
  const i = Math.floor(speedKmh / STEP);
  const t = (speedKmh - SPEEDS[i]) / STEP;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * STEP * m[i]
    + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * STEP * m[i + 1];
}

/**
 * Puissance estimée (W). `offsetN` : frottement en plus mesuré par le test de roue libre (N), qui ajoute
 * offsetN × vitesse quel que soit le niveau.
 */
export function estimatePower(speedKmh: number, level: number, calib = 1, offsetN = 0): number {
  if (!(speedKmh > 0)) return 0;
  return Math.max(0, Math.round(calib * powerExact(speedKmh, level) + offsetN * (speedKmh / 3.6)));
}

/** Vitesse roue (km/h) qui produit `watts` au niveau donné (inverse de estimatePower). */
export function speedForPower(watts: number, level: number, calib = 1, offsetN = 0): number {
  if (!(watts > 0)) return 0;
  let lo = 0, hi = 200;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (calib * powerExact(mid, level) + offsetN * (mid / 3.6) < watts) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Meilleure moyenne sur une fenêtre glissante de `windowSec` échantillons (1 Hz). */
export function bestAverage(values: number[], windowSec: number): number | null {
  if (windowSec <= 0 || values.length < windowSec) return null;
  let sum = 0;
  for (let i = 0; i < windowSec; i++) sum += values[i];
  let best = sum;
  for (let i = windowSec; i < values.length; i++) {
    sum += values[i] - values[i - windowSec];
    if (sum > best) best = sum;
  }
  return best / windowSec;
}
