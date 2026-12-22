/** Statistiques d'entraînement : puissance normalisée, intensité, charge, forme, FTP, efficacité. */

export function normalizedPower(powers: number[]): number | null {
  if (powers.length < 30) return null;
  let sum = 0, acc = 0, n = 0;
  for (let i = 0; i < powers.length; i++) {
    sum += powers[i];
    if (i >= 30) sum -= powers[i - 30];
    if (i >= 29) { acc += (sum / 30) ** 4; n++; }
  }
  return Math.round((acc / n) ** 0.25);
}

export function intensity(np: number, ftp: number): number {
  return np / ftp;
}

/** Charge d'entraînement (TSS) : 100 = une heure à la FTP. */
export function trainingLoad(durationS: number, np: number | null, ftp: number): number {
  if (np == null || !(ftp > 0)) return 0;
  return Math.round((durationS / 3600) * intensity(np, ftp) ** 2 * 100);
}

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface FitnessDay { day: string; tss: number; ctl: number; atl: number; tsb: number }

/**
 * Forme (moyenne exponentielle sur 42 jours), fatigue (7 jours) et fraîcheur (forme − fatigue de la veille),
 * jour par jour entre `from` et `to`, à partir des charges quotidiennes.
 */
export function fitnessSeries(daily: Map<string, number>, from: Date, to: Date): FitnessDay[] {
  const keys = [...daily.keys()].sort();
  const first = keys.length && keys[0] < dayKey(from) ? new Date(`${keys[0]}T12:00:00`) : new Date(from);
  const d = new Date(first.getFullYear(), first.getMonth(), first.getDate());
  const end = dayKey(to), start = dayKey(from);
  let ctl = 0, atl = 0;
  const out: FitnessDay[] = [];
  for (let guard = 0; guard < 4000; guard++) {
    const k = dayKey(d);
    const tss = daily.get(k) ?? 0;
    const tsb = ctl - atl;
    ctl += (tss - ctl) / 42;
    atl += (tss - atl) / 7;
    if (k >= start) out.push({ day: k, tss, ctl, atl, tsb });
    if (k >= end) break;
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/** FTP d'après le test rampe : 75 % de la meilleure minute. */
export function ftpFromRamp(best60: number): number {
  return Math.round(0.75 * best60);
}

/** Efficacité cardio : watts (normalisés) par pulsation. */
export function aerobicEfficiency(np: number, avgHr: number | null): number | null {
  return avgHr ? np / avgHr : null;
}

/** Moyenne glissante sur les `n` dernières valeurs (fenêtre en retard, comme un compteur « 3 s »). */
export function trailingMean(values: (number | null)[], n: number): (number | null)[] {
  return values.map((v, i) => {
    if (v == null) return null;
    let sum = 0, k = 0;
    for (let j = Math.max(0, i - n + 1); j <= i; j++) { const x = values[j]; if (x != null) { sum += x; k++; } }
    return Math.round(sum / k);
  });
}
