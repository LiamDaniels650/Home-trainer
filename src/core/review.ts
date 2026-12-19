/** Résumé de fin de séance et progression : records battus, séance comparable, tentatives. */
import { BEST_KEYS, type BestKey, type Session } from './types';

export interface BrokenRecord { key: BestKey; watts: number; previous: number }

const before = (s: Session, others: Session[]) => others.filter((o) => o.id !== s.id && o.startedAt < s.startedAt);

/** Meilleures puissances de la séance qui battent celles de toutes les séances précédentes (s'il y en avait). */
export function brokenRecords(s: Session, all: Session[]): BrokenRecord[] {
  const prev = before(s, all);
  const out: BrokenRecord[] = [];
  for (const key of BEST_KEYS) {
    const w = s.summary.best[key];
    const p = Math.max(0, ...prev.map((o) => o.summary.best[key] ?? 0));
    if (w != null && p > 0 && w > p) out.push({ key, watts: w, previous: p });
  }
  return out;
}

/** Même séance guidée (même id, ou même nom pour les séances enregistrées sans id). */
export function sameWorkout(a: { id?: string; name: string }, b: Session): boolean {
  if (!b.workout || b.route) return false;
  return a.id && b.workout.id ? a.id === b.workout.id : a.name === b.workout.name;
}

/** Séances du même genre que `s` : même séance guidée, même route, sinon séance libre de durée proche (±25 %). */
export function isComparable(s: Session, o: Session): boolean {
  if (s.route) return o.route?.id === s.route.id;
  if (s.workout) return sameWorkout(s.workout, o);
  if (o.route || o.workout) return false;
  const d = s.summary.durationS, od = o.summary.durationS;
  return od >= 0.75 * d && od <= 1.25 * d;
}

/** La séance comparable la plus récente avant celle-ci, ou null. */
export function previousComparable(s: Session, all: Session[]): Session | null {
  const list = before(s, all).filter((o) => isComparable(s, o)).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return list[0] ?? null;
}

const FEELINGS = ['', 'très facile', 'très facile', 'facile', 'facile', 'modéré', 'modéré', 'difficile', 'difficile', 'très difficile', 'épuisant'];

export function feelingLabel(n: number): string {
  return FEELINGS[Math.min(10, Math.max(1, Math.round(n)))];
}

/** Description envoyée sur Strava avec la séance. */
export function stravaDescription(s: Session, load: number): string {
  const lines: string[] = [];
  if (s.feeling) lines.push(`Ressenti : ${s.feeling}/10 (${feelingLabel(s.feeling)})`);
  if (s.comment?.trim()) lines.push(s.comment.trim());
  lines.push(`Charge ${load}${s.summary.np != null ? `, puissance normalisée ${s.summary.np} W` : ''}. Puissance estimée, Elite Novo Force.`);
  return lines.join('\n');
}

export interface Attempt {
  id: string;
  startedAt: string;
  /** séance guidée : puissance normalisée, sinon moyenne (W) */
  watts: number;
  /** route : part parcourue (0–1) et vitesse moyenne sur la route (km/h) */
  done?: number;
  routeKmh?: number;
  completed?: boolean;
  feeling?: number;
}

/** Tentatives d'une séance guidée, de la plus ancienne à la plus récente. */
export function workoutAttempts(w: { id: string; name: string }, all: Session[]): Attempt[] {
  return all.filter((o) => sameWorkout(w, o))
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((o) => ({ id: o.id, startedAt: o.startedAt, watts: o.summary.np ?? o.summary.avgPower, feeling: o.feeling }));
}

/** Tentatives d'une route, de la plus ancienne à la plus récente. */
export function routeAttempts(routeId: string, all: Session[]): Attempt[] {
  return all.filter((o) => o.route?.id === routeId)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .map((o) => {
      const r = o.route!;
      const t = o.summary.durationS;
      return {
        id: o.id, startedAt: o.startedAt, watts: o.summary.avgPower, feeling: o.feeling,
        done: Math.min(1, r.routeDistM / r.distanceM), completed: r.completed,
        routeKmh: t > 0 ? Math.round((r.routeDistM / t) * 3.6 * 10) / 10 : 0,
      };
    });
}

/** Meilleure tentative : route terminée la plus rapide (sinon la plus avancée), séance guidée la plus puissante. */
export function bestAttempt(list: Attempt[]): Attempt | null {
  if (!list.length) return null;
  const score = (a: Attempt) => (a.done != null ? (a.completed ? 1000 : 0) + (a.completed ? a.routeKmh! : a.done * 100) : a.watts);
  return list.reduce((b, a) => (score(a) > score(b) ? a : b));
}
