/** Coach : plan de la semaine (cycle 3 + 1), séance du jour adaptée, bilan de la semaine passée. */
import { freshness, hadHardEffort, lastDone } from './coach';
import { dayKey, fitnessSeries } from './metrics';
import { extraDaily, strengthExtras, type ExtraLoad } from './outdoor';
import { dailyLoads, sessionLoad } from './stats';
import { STRENGTH_SESSIONS, type StrengthLog } from './strength';
import { PRESETS } from './workout';
import type { Session } from './types';

export type Role = 'qualite' | 'renfo' | 'endurance' | 'longue';
export type DayStatus = 'fait' | 'manque' | 'aujourdhui' | 'a-venir' | 'repos';

export interface DayPlan {
  /** AAAA-MM-JJ (heure locale) */
  date: string;
  role: Role | 'repos';
  title: string;
  workoutId?: string;
  strengthId?: string;
  status: DayStatus;
}

export interface CoachInput {
  /** jours d'entraînement, 0 = dimanche … 6 = samedi */
  days: number[];
  start: Date;
  sessions: Session[];
  /** sorties dehors (charge estimée) */
  outdoor: ExtraLoad[];
  strength: StrengthLog[];
  ftp: number;
}

export const DEFAULT_DAYS = [2, 4, 6, 0];
export const ROLE_LABELS: Record<Role | 'repos', string> = { qualite: 'Qualité', renfo: 'Renforcement', endurance: 'Endurance', longue: 'Sortie longue', repos: 'Repos' };
const BASE_ROLES: Role[] = ['qualite', 'renfo', 'endurance', 'longue'];
const EXTRA_ROLES: Role[] = ['endurance', 'renfo', 'endurance'];
const DAY = 86400000;
const QUALITY = ['preset-seuil', 'preset-sweetspot', 'preset-vo2'];
const RENFO_ROTATION = ['renfo-gainage', 'renfo-jambes', 'renfo-dos', 'renfo-complet'];

/** Jours triés du lundi au dimanche avec leur rôle ; 1 à 7 jours, défaut mardi/jeudi/samedi/dimanche. */
export function roleDays(days: number[]): [number, Role][] {
  let list = [...new Set(days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))];
  if (!list.length) list = DEFAULT_DAYS;
  list.sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));
  return list.map((d, i) => [d, i < 4 ? BASE_ROLES[i] : EXTRA_ROLES[i - 4]]);
}

const mondayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const title = (id: string) => PRESETS.find((p) => p.id === id)?.name ?? STRENGTH_SESSIONS.find((s) => s.id === id)?.name ?? id;

/** Numéro de semaine depuis le début du plan (0 = la semaine d'activation). */
function weekIndex(start: Date, now: Date): number {
  return Math.max(0, Math.round((mondayOf(now).getTime() - mondayOf(start).getTime()) / (7 * DAY)));
}

const extrasOf = (i: CoachInput): ExtraLoad[] => [...i.outdoor, ...strengthExtras(i.strength)];

function qualityWorkout(i: CoachInput, now: Date, light: boolean): string {
  if (light) return 'preset-tempo';
  if (now.getTime() - lastDone(i.sessions, 'preset-ftp-ramp') > 42 * DAY && freshness(i.sessions, i.ftp, now, extrasOf(i)) >= -5) return 'preset-ftp-ramp';
  return [...QUALITY].sort((a, b) => lastDone(i.sessions, a) - lastDone(i.sessions, b))[0];
}

function renfoSession(i: CoachInput, light: boolean): string {
  if (light) return 'renfo-express';
  const last = (id: string) => Math.max(0, ...i.strength.filter((l) => l.sessionId === id).map((l) => Date.parse(l.startedAt)));
  return [...RENFO_ROTATION].sort((a, b) => last(a) - last(b))[0];
}

function assignment(role: Role, i: CoachInput, now: Date, light: boolean): Pick<DayPlan, 'title' | 'workoutId' | 'strengthId'> {
  if (role === 'renfo') { const id = renfoSession(i, light); return { title: title(id), strengthId: id }; }
  const id = role === 'qualite' ? qualityWorkout(i, now, light)
    : role === 'endurance' ? (light ? 'preset-recup' : 'preset-endurance')
      : (light ? 'preset-endurance' : 'preset-endurance-longue');
  return { title: title(id), workoutId: id };
}

function doneOn(i: CoachInput, key: string, role: Role | 'repos'): boolean {
  const on = (iso: string) => dayKey(new Date(iso)) === key;
  if (role === 'renfo') return i.strength.some((l) => on(l.startedAt));
  const bike = i.sessions.some((s) => on(s.startedAt)) || i.outdoor.some((o) => on(o.startedAt));
  return role === 'repos' ? bike || i.strength.some((l) => on(l.startedAt)) : bike;
}

/** Les 7 jours (lundi → dimanche) de la semaine de `now`, avec rôle, séance prévue et statut. */
export function weekPlan(i: CoachInput, now: Date): { weekIndex: number; light: boolean; days: DayPlan[] } {
  const wi = weekIndex(i.start, now);
  const light = wi % 4 === 3;
  const roles = new Map(roleDays(i.days));
  const today = dayKey(now), startKey = dayKey(i.start);
  const monday = mondayOf(now);
  const days = Array.from({ length: 7 }, (_, k): DayPlan => {
    const d = addDays(monday, k);
    const key = dayKey(d);
    const planned = key >= startKey ? roles.get(d.getDay()) : undefined;
    if (!planned) {
      const extra = doneOn(i, key, 'repos');
      return { date: key, role: 'repos', title: extra ? 'Séance en plus' : 'Repos', status: extra ? 'fait' : 'repos' };
    }
    const a = assignment(planned, i, now, light);
    const status: DayStatus = doneOn(i, key, planned) ? 'fait' : key < today ? 'manque' : key === today ? 'aujourdhui' : 'a-venir';
    return { date: key, role: planned, ...a, status };
  });
  return { weekIndex: wi, light, days };
}

/** Dernier ressenti noté dans les 7 derniers jours (séances vélo et renfo). */
function lastFeeling(i: CoachInput, now: Date): number | null {
  const t = now.getTime();
  const list = [...i.sessions, ...i.strength]
    .filter((x) => x.feeling != null && Date.parse(x.startedAt) <= t && t - Date.parse(x.startedAt) < 7 * DAY)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return list[0]?.feeling ?? null;
}

/** Séance d'aujourd'hui, adaptée à la fatigue, aux efforts récents et au ressenti ; `adapted` explique le changement. */
export function todayPlan(i: CoachInput, now: Date): DayPlan & { adapted?: string } {
  const day = weekPlan(i, now).days.find((d) => d.date === dayKey(now))!;
  if (day.role === 'repos' || day.status === 'fait') return day;
  const extras = extrasOf(i);
  const tsb = freshness(i.sessions, i.ftp, now, extras);
  if (tsb < -25) {
    return { ...day, title: 'Repos', workoutId: undefined, strengthId: undefined, adapted: `Beaucoup de fatigue accumulée (fraîcheur ${Math.round(tsb)}) : repos aujourd'hui, le plan reprend ensuite.` };
  }
  if (day.role !== 'qualite') return day;
  if (hadHardEffort(i.sessions, i.ftp, now, extras)) {
    return { ...day, workoutId: 'preset-endurance', title: title('preset-endurance'), adapted: 'Effort intense hier ou aujourd\'hui : endurance à la place de la séance de qualité.' };
  }
  const f = lastFeeling(i, now);
  if (f != null && f >= 9) {
    return { ...day, workoutId: 'preset-tempo', title: title('preset-tempo'), adapted: `Ressenti de ${f}/10 la dernière fois : séance allégée en tempo.` };
  }
  return day;
}

export interface WeekReview { done: number; planned: number; load: number; ctlDelta: number; advice: string; light: boolean }

/** Bilan de la semaine précédente ; null si le plan n'avait pas commencé. */
export function weekReview(i: CoachInput, now: Date): WeekReview | null {
  const lastSunday = addDays(mondayOf(now), -1);
  if (dayKey(lastSunday) < dayKey(i.start)) return null;
  const prev = weekPlan(i, lastSunday);
  const trainingDays = prev.days.filter((d) => d.role !== 'repos');
  const planned = trainingDays.length;
  const done = trainingDays.filter((d) => d.status === 'fait').length;
  const keys = new Set(prev.days.map((d) => d.date));
  const inWeek = (iso: string) => keys.has(dayKey(new Date(iso)));
  const extras = extrasOf(i);
  const load = i.sessions.filter((s) => inWeek(s.startedAt)).reduce((a, s) => a + sessionLoad(s, i.ftp), 0)
    + extras.filter((e) => inWeek(e.startedAt)).reduce((a, e) => a + e.load, 0);
  const series = fitnessSeries(extraDaily(dailyLoads(i.sessions, i.ftp), extras), addDays(lastSunday, -7), addDays(lastSunday, 0));
  const ctlDelta = series.length > 1 ? Math.round(series[series.length - 1].ctl - series[0].ctl) : 0;
  const light = weekIndex(i.start, now) % 4 === 3;
  const advice = light
    ? 'Cette semaine est allégée : on récupère pour mieux progresser ensuite.'
    : done >= planned
      ? 'Toutes les séances faites, bravo. On continue la progression.'
      : done < planned / 2
        ? 'Semaine difficile à caser : l\'essentiel est la régularité, vise au moins 3 séances cette semaine.'
        : 'Bonne semaine. Si une séance saute, ne la rattrape pas : reprends simplement le plan.';
  return { done, planned, load, ctlDelta, advice, light };
}
