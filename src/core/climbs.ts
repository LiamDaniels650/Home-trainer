/** Montées d'une route, temps estimé à une puissance donnée, repères de watts par kilo. */
import { positionAt } from './gpx';
import { steadySpeed } from './physics';
import type { Route } from './types';

export interface Climb { startM: number; endM: number; gainM: number; gradePct: number }

const STEP_M = 50;
const DROP_M = 10;
const MIN_GAIN_M = 40;
const MIN_GRADE = 3;

/** Altitudes tous les 50 m (la dernière en bout de route). */
function profile(r: Route): { d: number; e: number }[] {
  const out: { d: number; e: number }[] = [];
  for (let d = 0; d < r.distanceM; d += STEP_M) out.push({ d, e: positionAt(r, d).ele });
  out.push({ d: r.distanceM, e: positionAt(r, r.distanceM).ele });
  return out;
}

/**
 * Montées : du creux au sommet, une redescente de moins de 10 m ne coupe pas la montée ; le replat avant la montée
 * n'en fait pas partie. Gardées si ≥ 40 m de D+ et ≥ 3 % de moyenne.
 */
export function findClimbs(r: Route): Climb[] {
  if (!r.hasElevation || r.points.length < 2) return [];
  const p = profile(r);
  const out: Climb[] = [];
  let up = false, valley = p[0], peak = p[0];
  const close = () => {
    const gain = peak.e - valley.e, len = peak.d - valley.d;
    if (len > 0 && gain >= MIN_GAIN_M && (100 * gain) / len >= MIN_GRADE) out.push({ startM: valley.d, endM: peak.d, gainM: gain, gradePct: (100 * gain) / len });
  };
  for (const x of p) {
    if (up) {
      if (x.e > peak.e) peak = x;
      else if (x.e < peak.e - DROP_M) { close(); up = false; valley = x; }
    } else if (x.e <= valley.e + 0.5) valley = x; // creux ou replat : la montée commence plus loin
    else if (x.e > valley.e + 2) { up = true; peak = x; }
  }
  if (up) close();
  return out;
}

/** Temps (s) pour rouler de `fromM` à `toM` à puissance constante (vitesse d'équilibre tous les 50 m). */
export function rideTimeS(r: Route, fromM: number, toM: number, watts: number, massKg: number): number {
  let t = 0;
  for (let d = fromM; d < toM; d += STEP_M) {
    const len = Math.min(STEP_M, toM - d);
    const grade = r.hasElevation ? ((positionAt(r, d + len).ele - positionAt(r, d).ele) / len) * 100 : 0;
    t += len / Math.max(0.5, steadySpeed(watts, grade, massKg));
  }
  return t;
}

/** Puissance tenable sur une montée : la FTP si elle dure 20 min ou moins (estimée à 90 %), sinon 90 %. */
export function climbWatts(ftp: number, estS: number): number {
  return Math.round(estS <= 1200 ? ftp : 0.9 * ftp);
}

/** Repère indicatif pour le rapport poids-puissance au seuil. */
export function wkgLabel(wkg: number): string {
  return wkg < 2.5 ? 'loisir' : wkg < 3.2 ? 'bon niveau' : wkg <= 4 ? 'très bon' : 'compétition';
}
