/** Paliers de progression des séances clé du coach, recalculés depuis l'historique. */
import { MAX_STAGE, stageCap, type BikeType } from './bikeBuild';
import { effortsOf, effortsVerdict } from './efforts';
import type { Session } from './types';

export { stageCap };

/** Ce qu'une séance fait au palier : +1 réussie, −1 trop dure ou manquée, 0 sinon (ou arrêtée avant le dernier effort). */
export function stageStep(s: Session): -1 | 0 | 1 {
  const e = effortsOf(s);
  if (!e.length) return 0;
  const last = e[e.length - 1];
  if ((s.workout!.results[last.index]?.durationS ?? 0) === 0) return 0;
  const v = effortsVerdict(e);
  if ((s.feeling ?? 0) >= 9 || v.failed) return -1;
  if (v.success && (s.feeling == null || s.feeling <= 7)) return 1;
  return 0;
}

/** Palier actuel d'un type (1 à 8), d'après les séances du coach de ce type, dans l'ordre. */
export function stageOf(type: BikeType, sessions: Session[]): number {
  return sessions
    .filter((s) => s.workout?.id === `coach-${type}`)
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .reduce((st, s) => Math.min(MAX_STAGE, Math.max(1, st + stageStep(s))), 1);
}
