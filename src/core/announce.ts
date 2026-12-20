import type { WorkoutStep } from './types';
import { KIND_LABELS, stepAt, targetWatts } from './workout';

/** Annonces vocales : les phrases (en français) et le moment où les dire. */

function num(x: number): string {
  const r = Math.round(x * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1).replace('.', ',');
}

export function durationWords(s: number): string {
  if (s < 60) return `${s} secondes`;
  const m = Math.floor(s / 60), r = s % 60;
  const mins = `${m} minute${m > 1 ? 's' : ''}`;
  return r ? `${mins} ${r}` : mins;
}

/** `level` : niveau de manette à prendre pour cette étape (absent = garder le niveau actuel). */
export function stepPhrase(step: WorkoutStep, ftp: number, speedKmh: number, level?: number): string {
  let out = `${KIND_LABELS[step.kind]}, ${durationWords(step.durationS)}, ${targetWatts(step.pct, ftp)} watts.`;
  if (level != null) out += ` Passe au niveau ${level}.`;
  if (step.lowCadence) out += ' Cadence basse, 60 à 70.';
  return speedKmh > 0 ? `${out} Vise ${num(speedKmh)} kilomètres-heure.` : out;
}

export function routePhrase(gradePct: number, level: number): string {
  const g = Math.round(Math.abs(gradePct));
  const terrain = Math.abs(gradePct) < 1 ? 'Plat.' : gradePct > 0 ? `Pente de ${g} pour cent.` : `Descente de ${g} pour cent.`;
  return `${terrain} Passe au niveau ${level}.`;
}

export function summaryPhrase(elapsedS: number, distM: number, avgPower: number, hr: number | null): string {
  const h = Math.floor(elapsedS / 3600), m = Math.floor((elapsedS % 3600) / 60);
  const minutes = `${m} minute${m > 1 ? 's' : ''}`;
  const time = h ? `${h} heure${h > 1 ? 's' : ''}${m ? ` ${minutes}` : ''}` : minutes;
  return `${time}. ${num(distM / 1000)} kilomètres. Puissance moyenne ${avgPower} watts.${hr != null ? ` Cardio ${hr}.` : ''}`;
}

export interface AnnounceState {
  /** secondes de séance (temps actif) */
  elapsedS: number;
  steps: WorkoutStep[] | null;
  ftp: number;
  /** vitesse à tenir (km/h) pour une puissance cible au niveau donné (absent = niveau actuel) */
  speedForTarget: (watts: number, level?: number) => number;
  /** niveau de manette actuel, et niveau conseillé pour une étape (null = garder) */
  level?: number;
  levelFor?: (step: WorkoutStep) => number | null;
  routeAdvice: { level: number; grade: number; done: boolean } | null;
  distM: number;
  avgPower: number;
  hr: number | null;
  hrContactLost: boolean;
  speedLost: boolean;
}

export class Announcer {
  private lastStep: number | null = null;
  private warned = new Set<number>();
  private workoutDone = false;
  private lastLevel: number | null = null;
  private routeDone = false;
  private lastSummaryAt = 0;
  private contactLost = false;
  private speedLost = false;

  constructor(private opts: { intervalMin: number }) {}

  tick(s: AnnounceState): string[] {
    const out: string[] = [];
    if (s.steps) {
      const pos = stepAt(s.steps, s.elapsedS);
      if (pos && pos.index !== this.lastStep) {
        this.lastStep = pos.index;
        const lvl = s.levelFor?.(pos.step) ?? null;
        const change = lvl != null && lvl !== s.level ? lvl : undefined;
        out.push(stepPhrase(pos.step, s.ftp, s.speedForTarget(targetWatts(pos.step.pct, s.ftp), change), change));
      } else if (pos && pos.next && pos.remainingS === 10 && !this.warned.has(pos.index)) {
        this.warned.add(pos.index);
        out.push(`Dans 10 secondes : ${KIND_LABELS[pos.next.kind].toLowerCase()}.`);
      } else if (!pos && this.lastStep != null && !this.workoutDone) {
        this.workoutDone = true;
        out.push('Séance terminée. Bravo !');
      }
    }
    if (s.routeAdvice) {
      const r = s.routeAdvice;
      if (r.done) {
        if (!this.routeDone) { this.routeDone = true; out.push('Route terminée. Bravo !'); }
      } else if (this.lastLevel == null) {
        this.lastLevel = r.level; // niveau de départ, déjà confirmé par l'utilisateur
      } else if (r.level !== this.lastLevel) {
        this.lastLevel = r.level;
        out.push(routePhrase(r.grade, r.level));
      }
    }
    if (s.hrContactLost && !this.contactLost) out.push('Contact de la ceinture perdu.');
    this.contactLost = s.hrContactLost;
    if (s.speedLost !== this.speedLost) out.push(s.speedLost ? 'Capteur de vitesse déconnecté.' : 'Capteur de vitesse reconnecté.');
    this.speedLost = s.speedLost;

    const every = this.opts.intervalMin * 60;
    if (every > 0 && s.elapsedS > 0 && s.elapsedS % every === 0 && s.elapsedS !== this.lastSummaryAt) {
      this.lastSummaryAt = s.elapsedS;
      if (!out.length) out.push(summaryPhrase(s.elapsedS, s.distM, s.avgPower, s.hr));
    }
    return out;
  }
}
