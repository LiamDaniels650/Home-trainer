import { aerobicEfficiency, dayKey, trainingLoad } from './metrics';
import { BEST_KEYS, type BestKey, type Session, type Totals } from './types';

function startOfWeek(d: Date): Date {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (s.getDay() + 6) % 7; // lundi = 0
  s.setDate(s.getDate() - dow);
  return s;
}

/** Ce qu'il faut pour les totaux : une séance, ou une sortie dehors présentée comme telle. */
export interface Timed { startedAt: string; summary: { durationS: number; distanceM: number } }

function total(list: Timed[]): Totals {
  return list.reduce((t, s) => ({ count: t.count + 1, durationS: t.durationS + s.summary.durationS, distanceM: t.distanceM + s.summary.distanceM }),
    { count: 0, durationS: 0, distanceM: 0 });
}

export function weeklyTotals(sessions: Timed[], now: Date): { week: Totals; month: Totals } {
  const w = startOfWeek(now).getTime();
  const m = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const at = (s: Timed) => new Date(s.startedAt).getTime();
  return { week: total(sessions.filter((s) => at(s) >= w)), month: total(sessions.filter((s) => at(s) >= m)) };
}

export type Records = Record<BestKey, { watts: number; sessionId: string } | null>;

export function personalRecords(sessions: Session[]): Records {
  const r = {} as Records;
  for (const k of BEST_KEYS) {
    r[k] = null;
    for (const s of sessions) {
      const w = s.summary.best[k];
      if (w != null && (r[k] == null || w > r[k]!.watts)) r[k] = { watts: w, sessionId: s.id };
    }
  }
  return r;
}

/** Charge d'entraînement d'une séance, avec la FTP du moment (sinon la FTP actuelle). */
export function sessionLoad(s: Session, currentFtp: number): number {
  return trainingLoad(s.summary.durationS, s.summary.np ?? null, s.ftp ?? currentFtp);
}

/** Charges additionnées par jour (clé AAAA-MM-JJ, heure locale). */
export function dailyLoads(sessions: Session[], currentFtp: number): Map<string, number> {
  const m = new Map<string, number>();
  for (const s of sessions) {
    const k = dayKey(new Date(s.startedAt));
    m.set(k, (m.get(k) ?? 0) + sessionLoad(s, currentFtp));
  }
  return m;
}

export interface EfficiencyPoint { id: string; startedAt: string; ef: number }

/**
 * Efficacité cardio (puissance normalisée / FC moyenne) des 10 dernières séances d'endurance :
 * au moins 20 min, avec FC, intensité < 0,8. De la plus ancienne à la plus récente.
 */
export function efficiencyTrend(sessions: Session[], currentFtp: number): EfficiencyPoint[] {
  return sessions
    .filter((s) => {
      const np = s.summary.np;
      return s.summary.durationS >= 1200 && np != null && s.summary.avgHr != null && np / (s.ftp ?? currentFtp) < 0.8;
    })
    .map((s) => ({ id: s.id, startedAt: s.startedAt, ef: aerobicEfficiency(s.summary.np!, s.summary.avgHr)! }))
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .slice(-10);
}
