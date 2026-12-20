/** Bilan de chaque effort d'une séance guidée, et FTP proposée d'après la séance. */
import type { Session } from './types';
import { targetWatts } from './workout';

export type EffortStatus = 'tenu' | 'juste' | 'manque';
export interface Effort {
  /** index de l'étape dans la séance */
  index: number;
  targetW: number;
  avgW: number | null;
  /** moyenne en % de la cible */
  pct: number | null;
  /** durée tenue en % de la durée de l'étape */
  heldPct: number;
  cadence: number | null;
  status: EffortStatus;
}

/** Étapes d'effort de la séance avec leur résultat ; vide si la séance n'a pas de résultats. */
export function effortsOf(s: Session): Effort[] {
  const w = s.workout;
  if (!w || !w.results?.length || w.id === 'preset-ftp-ramp') return [];
  const out: Effort[] = [];
  w.steps.forEach((step, i) => {
    if (step.kind !== 'work' || step.pct <= 75) return; // le complément d'endurance n'est pas un effort
    const r = w.results[i];
    const targetW = targetWatts(step.pct, w.ftp);
    const avgW = r?.avgPower ?? null;
    const pct = avgW != null && targetW > 0 ? Math.round((100 * avgW) / targetW) : null;
    const heldPct = step.durationS > 0 ? Math.min(100, Math.round((100 * (r?.durationS ?? 0)) / step.durationS)) : 0;
    const cads = s.samples.filter((x) => x.step === i && x.cad != null).map((x) => x.cad!);
    const cadence = cads.length ? Math.round(cads.reduce((a, b) => a + b, 0) / cads.length) : null;
    const status: EffortStatus = pct == null || pct < 90 || heldPct < 90 ? 'manque' : pct < 95 ? 'juste' : 'tenu';
    out.push({ index: i, targetW, avgW, pct, heldPct, cadence, status });
  });
  return out;
}

export function effortsVerdict(e: Effort[]): { held: number; total: number; success: boolean; failed: boolean } {
  const held = e.filter((x) => x.status === 'tenu').length;
  return { held, total: e.length, success: e.length > 0 && held === e.length, failed: e.some((x) => x.status === 'manque') };
}

/** Nouvelle FTP proposée : 95 % de la meilleure puissance sur 20 min, si elle dépasse la FTP actuelle d'au moins 3 W. */
export function proposedFtp(s: Session, currentFtp: number): number | null {
  if (s.workout?.id === 'preset-ftp-ramp') return null;
  const best = s.summary.best['1200'];
  if (best == null) return null;
  const ftp = Math.round(0.95 * best);
  return ftp >= currentFtp + 3 ? ftp : null;
}
