import { sessionLoad } from './stats';
import type { Session } from './types';
import type { ExtraLoad } from './outdoor';

export interface WeekGoals {
  /** 0 ou absent = pas d'objectif */
  sessions?: number;
  hours?: number;
  load?: number;
}

/** Progression de la semaine en cours (du lundi à maintenant). */
export function weekProgress(sessions: Session[], now: Date, ftp: number, extras: ExtraLoad[] = []): { count: number; hours: number; load: number } {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const inWeek = (iso: string) => new Date(iso) >= monday && new Date(iso) <= now;
  const week = sessions.filter((s) => inWeek(s.startedAt));
  const ext = extras.filter((e) => inWeek(e.startedAt));
  const seconds = week.reduce((a, s) => a + s.summary.durationS, 0) + ext.reduce((a, e) => a + e.durationS, 0);
  return {
    count: week.length + ext.length,
    hours: Math.round((seconds / 3600) * 10) / 10,
    load: week.reduce((a, s) => a + sessionLoad(s, ftp), 0) + ext.reduce((a, e) => a + e.load, 0),
  };
}
