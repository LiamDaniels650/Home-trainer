import { dailyLoads, sessionLoad } from './stats';
import { fitnessSeries } from './metrics';
import type { Session } from './types';
import { extraDaily, type ExtraLoad } from './outdoor';

export interface Suggestion {
  /** séance prête à l'emploi proposée, null pour un jour de repos */
  workoutId: string | null;
  level: 'repos' | 'facile' | 'modere' | 'dur' | 'test';
  title: string;
  reason: string;
}

const DAY = 86400000;

/** Intensité d'une séance (puissance normalisée / FTP), 0 si inconnue. */
function sessionIntensity(s: Session, ftp: number): number {
  return s.summary.np != null ? s.summary.np / (s.ftp ?? ftp) : 0;
}

/** Fraîcheur (forme − fatigue) à la date donnée, séances et activités extérieures comprises. */
export function freshness(sessions: Session[], ftp: number, now: Date, extras: ExtraLoad[] = []): number {
  const series = fitnessSeries(extraDaily(dailyLoads(sessions, ftp), extras), new Date(now.getTime() - 120 * DAY), now);
  return series.length ? series[series.length - 1].tsb : 0;
}

/** Un effort intense (intensité ≥ 0,85, charge > 30) dans les 36 dernières heures. */
export function hadHardEffort(sessions: Session[], ftp: number, now: Date, extras: ExtraLoad[] = []): boolean {
  const t = now.getTime();
  const recent = (iso: string) => t - Date.parse(iso) < 36 * 3600000 && Date.parse(iso) <= t;
  return sessions.some((s) => recent(s.startedAt) && sessionIntensity(s, ftp) >= 0.85 && sessionLoad(s, ftp) > 30)
    || extras.some((e) => recent(e.startedAt) && e.intensity >= 0.85 && e.load > 30);
}

/** Dernière fois (ms) qu'une séance guidée donnée a été faite, 0 si jamais. */
export function lastDone(sessions: Session[], workoutId: string): number {
  return Math.max(0, ...sessions.filter((s) => s.workout?.id === workoutId).map((s) => Date.parse(s.startedAt)));
}

/**
 * Séance du jour, d'après la fraîcheur (forme − fatigue), la dernière séance intense et la date du dernier test de FTP.
 * Règles simples et lisibles, pas un plan d'entraînement complet.
 */
export function suggestWorkout(sessions: Session[], ftp: number, now: Date, extras: ExtraLoad[] = []): Suggestion {
  if (!sessions.length && !extras.length) {
    return { workoutId: 'preset-decouverte', level: 'facile', title: 'Découverte 30 min', reason: 'Pour commencer : une séance courte avec quelques accélérations.' };
  }
  const tsb = freshness(sessions, ftp, now, extras);
  const t = now.getTime();
  const recentHard = hadHardEffort(sessions, ftp, now, extras);

  if (tsb < -25) {
    return { workoutId: null, level: 'repos', title: 'Repos', reason: `Beaucoup de fatigue accumulée (fraîcheur ${Math.round(tsb)}). Un jour sans vélo te fera progresser.` };
  }
  if (recentHard) {
    return { workoutId: 'preset-recup', level: 'facile', title: 'Récupération 30 min', reason: 'Effort intense hier ou aujourd\'hui : roule tranquille pour récupérer.' };
  }
  if (tsb < -10) {
    return { workoutId: 'preset-endurance', level: 'facile', title: 'Endurance 45 min', reason: `Un peu de fatigue (fraîcheur ${Math.round(tsb)}) : de l'endurance, sans forcer.` };
  }
  if (tsb >= -5) {
    const lastTest = lastDone(sessions, 'preset-ftp-ramp');
    if (t - lastTest > 42 * DAY) {
      return { workoutId: 'preset-ftp-ramp', level: 'test', title: 'Test de FTP (rampe)', reason: 'Tu es frais et ta FTP n\'a pas été testée depuis plus de 6 semaines.' };
    }
    const seuil = lastDone(sessions, 'preset-seuil'), vo2 = lastDone(sessions, 'preset-vo2');
    return seuil <= vo2
      ? { workoutId: 'preset-seuil', level: 'dur', title: 'Seuil 2 × 20 min', reason: 'Tu es frais : bon jour pour une séance au seuil.' }
      : { workoutId: 'preset-vo2', level: 'dur', title: 'VO2 max 5 × 3 min', reason: 'Tu es frais : bon jour pour des efforts courts et intenses.' };
  }
  const ss = lastDone(sessions, 'preset-sweetspot'), tempo = lastDone(sessions, 'preset-tempo');
  return ss <= tempo
    ? { workoutId: 'preset-sweetspot', level: 'modere', title: 'Sweet spot 3 × 10 min', reason: 'Forme équilibrée : une séance soutenue mais pas épuisante.' }
    : { workoutId: 'preset-tempo', level: 'modere', title: 'Tempo 3 × 12 min', reason: 'Forme équilibrée : une séance soutenue mais pas épuisante.' };
}
