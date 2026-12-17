/** Zone FC 0..4 (bornes à 60/70/80/90 % de la FC max). */
export function hrZone(hr: number, hrMax: number): number {
  const p = hr / hrMax;
  if (p < 0.6) return 0;
  if (p < 0.7) return 1;
  if (p < 0.8) return 2;
  if (p < 0.9) return 3;
  return 4;
}

export const ZONE_NAMES = ['Z1 Récup', 'Z2 Endurance', 'Z3 Tempo', 'Z4 Seuil', 'Z5 Max'];

/** Zones de puissance (7 zones classiques, en % de la FTP). */
export const POWER_ZONE_NAMES = ['Z1 Récupération', 'Z2 Endurance', 'Z3 Tempo', 'Z4 Seuil', 'Z5 VO2 max', 'Z6 Anaérobie', 'Z7 Sprint'];
const POWER_ZONE_LIMITS = [0.56, 0.76, 0.91, 1.06, 1.21, 1.51];

export function powerZone(watts: number, ftp: number): number {
  const p = watts / ftp;
  const i = POWER_ZONE_LIMITS.findIndex((l) => p < l);
  return i === -1 ? 6 : i;
}

/** Secondes passées dans chaque zone de puissance (les secondes à 0 W, roue libre, ne comptent pas). */
export function powerZoneTimes(powers: number[], ftp: number): number[] {
  const t = [0, 0, 0, 0, 0, 0, 0];
  for (const p of powers) if (p > 0) t[powerZone(p, ftp)]++;
  return t;
}
