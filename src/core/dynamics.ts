import { powerExact } from './power';

/**
 * Puissance « dynamique » : la courbe Elite vaut à vitesse stable ; on y ajoute l'énergie qui lance le volant
 * d'inertie (accélération) ou qu'il rend (roue qui ralentit seule). Voir docs/superpowers/specs/2026-12-17-precision-stats-design.md.
 */
/** masse équivalente roue + volant quand aucun test de roue libre de référence n'existe (prudente) */
export const DEFAULT_INERTIA_KG = 10;
/** au-delà, l'accélération n'est pas physique (reprise après une pause) : on ignore le terme d'inertie */
const MAX_ACCEL = 3;

/**
 * @param v vitesse actuelle (km/h)
 * @param vPrev2 vitesse 2 secondes plus tôt (km/h), null si inconnue
 * @param cadence tr/min si un capteur de cadence est présent ; 0 = ne pédale pas ; undefined/null = inconnue
 */
export function dynamicPower(v: number, vPrev2: number | null, level: number, calib: number, offsetN: number, inertiaKg: number, cadence?: number | null): number {
  if (cadence === 0 || !(v > 0)) return 0;
  let p = calib * powerExact(v, level) + offsetN * (v / 3.6);
  if (vPrev2 != null) {
    const a = (v - vPrev2) / 3.6 / 2;
    if (Math.abs(a) <= MAX_ACCEL) p += inertiaKg * (v / 3.6) * a;
  }
  return Math.max(0, Math.round(p));
}

/**
 * Variante en direct : vitesse et accélération mesurées au même instant à partir des messages du capteur
 * (plus réactive, sans dépassement). Sans accélération connue : la courbe seule.
 */
export function dynamicPowerAt(v: number, accel: number | null, level: number, calib: number, offsetN: number, inertiaKg: number, cadence?: number | null): number {
  if (cadence === 0 || !(v > 0)) return 0;
  let p = calib * powerExact(v, level) + offsetN * (v / 3.6);
  if (accel != null && Math.abs(accel) <= MAX_ACCEL) p += inertiaKg * (v / 3.6) * accel;
  return Math.max(0, Math.round(p));
}

/** Même calcul sur une suite d'échantillons consécutifs (recalcul de l'historique). */
export function dynamicPowerSeries(items: { speed: number; level: number; cad?: number | null }[], calib: number, offsetN: number, inertiaKg: number): number[] {
  return items.map((p, i) => dynamicPower(p.speed, i >= 2 ? items[i - 2].speed : null, p.level, calib, offsetN, inertiaKg, p.cad));
}
