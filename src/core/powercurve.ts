import { bestAverage } from './power';
import type { Session } from './types';

/** Durées de la courbe de puissance (s), de 5 s à 1 h. */
export const CURVE_DURATIONS = [5, 10, 30, 60, 120, 300, 600, 1200, 1800, 3600];

export function curveLabel(s: number): string {
  return s < 60 ? `${s} s` : s < 3600 ? `${s / 60} min` : '1 h';
}

/** Meilleure puissance moyenne d'une séance pour chaque durée (null si la séance est trop courte). */
export function sessionCurve(powers: number[]): (number | null)[] {
  return CURVE_DURATIONS.map((d) => {
    const b = bestAverage(powers, d);
    return b == null ? null : Math.round(b);
  });
}

/** Meilleure valeur, toutes séances retenues confondues, et la séance qui la détient. */
export function bestCurve(sessions: Session[], keep: (s: Session) => boolean = () => true): { values: (number | null)[]; ids: (string | null)[] } {
  const values: (number | null)[] = CURVE_DURATIONS.map(() => null);
  const ids: (string | null)[] = CURVE_DURATIONS.map(() => null);
  for (const s of sessions) {
    if (!keep(s)) continue;
    sessionCurve(s.samples.map((p) => p.power)).forEach((v, i) => {
      if (v != null && (values[i] == null || v > values[i]!)) { values[i] = v; ids[i] = s.id; }
    });
  }
  return { values, ids };
}
