/** Déroulé minuté d'une séance de renforcement : temps écoulé (avec pause), annonces vocales dues. */
import { durationWords } from './announce';
import { blockAt, exercise, totalS, type Block } from './strength';

const sideWords = (b: Block) => (b.side ? `, côté ${b.side}` : '');

/** Phrase lue au début d'un bloc. */
export function strengthPhrase(b: Block): string {
  const ex = exercise(b.exId);
  if (b.kind === 'rest') return `Repos, ${durationWords(b.durationS)}. Ensuite : ${ex.name.toLowerCase()}${sideWords(b)}.`;
  return `${ex.name}${sideWords(b)}, ${durationWords(b.durationS)}. ${ex.cue}`;
}

export class StrengthRun {
  private offsetS = 0;
  private runningSince: number | null;
  private announced = -1;
  private counted = new Set<string>();
  private finished = false;
  /** temps réellement passé (s) jusqu'au dernier démarrage, hors pauses */
  private activeBefore = 0;

  constructor(readonly blocks: Block[], startMs: number) {
    this.runningSince = startMs;
  }

  get paused(): boolean { return this.runningSince == null; }

  /** Secondes écoulées dans la séance (pauses exclues). */
  elapsed(nowMs: number): number {
    return this.offsetS + (this.runningSince != null ? (nowMs - this.runningSince) / 1000 : 0);
  }

  /** Temps réellement passé à faire la séance (s) : sans les pauses ni les exercices passés. */
  activeS(nowMs: number): number {
    return this.activeBefore + (this.runningSince != null ? (nowMs - this.runningSince) / 1000 : 0);
  }

  pause(nowMs: number): void {
    if (this.runningSince == null) return;
    this.activeBefore = this.activeS(nowMs);
    this.offsetS = this.elapsed(nowMs);
    this.runningSince = null;
  }

  resume(nowMs: number): void {
    if (this.runningSince == null) this.runningSince = nowMs;
  }

  /** Passe au début du bloc suivant. */
  skip(nowMs: number): void {
    const pos = blockAt(this.blocks, this.elapsed(nowMs));
    if (!pos) return;
    this.activeBefore = this.activeS(nowMs);
    this.offsetS = this.blocks.slice(0, pos.index + 1).reduce((a, b) => a + b.durationS, 0);
    if (this.runningSince != null) this.runningSince = nowMs;
  }

  position(nowMs: number) {
    return blockAt(this.blocks, this.elapsed(nowMs));
  }

  done(nowMs: number): boolean {
    return this.elapsed(nowMs) >= totalS(this.blocks);
  }

  /** Annonces devenues dues depuis le dernier appel (rien pendant une pause). */
  tick(nowMs: number): string[] {
    if (this.paused) return [];
    const pos = this.position(nowMs);
    if (!pos) {
      if (this.finished) return [];
      this.finished = true;
      return ['Séance terminée. Bravo !'];
    }
    const out: string[] = [];
    if (pos.index !== this.announced) {
      this.announced = pos.index;
      out.push(strengthPhrase(pos.block));
    } else if (pos.block.kind === 'work' && pos.remainingS <= 3) {
      const key = `${pos.index}:${pos.remainingS}`;
      if (!this.counted.has(key)) { this.counted.add(key); out.push(String(pos.remainingS)); }
    }
    return out;
  }
}
