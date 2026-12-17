import { sessionLoad } from './stats';
import type { Session } from './types';

export interface WeekGoals {
  /** 0 ou absent = pas d'objectif */
  sessions?: number;
  hours?: number;
  load?: number;
}

/** Progression de la semaine en cours (du lundi à maintenant). */
export function weekProgress(sessions: Session[], now: Date, ftp: number): { count: number; hours: number; load: number } {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const week = sessions.filter((s) => new Date(s.startedAt) >= monday && new Date(s.startedAt) <= now);
  return {
    count: week.length,
    hours: Math.round((week.reduce((a, s) => a + s.summary.durationS, 0) / 3600) * 10) / 10,
    load: week.reduce((a, s) => a + sessionLoad(s, ftp), 0),
  };
}
