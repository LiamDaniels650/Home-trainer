import type { CscReading } from './types';

/** Décode la caractéristique CSC Measurement (0x2A5B). */
export function parseCsc(dv: DataView): CscReading {
  const flags = dv.getUint8(0);
  let o = 1;
  const r: CscReading = {};
  if (flags & 0x01) {
    r.wheelRevs = dv.getUint32(o, true);
    r.wheelTime = dv.getUint16(o + 4, true);
    o += 6;
  }
  if (flags & 0x02) {
    r.crankRevs = dv.getUint16(o, true);
    r.crankTime = dv.getUint16(o + 2, true);
  }
  return r;
}

/** le capteur parle encore mais la roue ne tourne plus depuis 3 s : arrêt */
const STOP_AFTER_MS = 3000;
/** le capteur a « parlé » récemment si un message est arrivé dans les 2 dernières secondes */
const RECENT_PACKET_MS = 2000;
/** le capteur ne parle plus depuis 6 s : on considère la roue arrêtée (messages perdus avant cela) */
const SILENT_AFTER_MS = 6000;
/** au-delà, le temps 16 bits du capteur (64 s) peut avoir fait un tour complet : écart de temps ambigu */
const AMBIGUOUS_GAP_MS = 60000;
/**
 * nombre de mesures du capteur utilisées pour la vitesse et l'accélération de la puissance dynamique :
 * 3 = bon compromis (essais : 2 mesures plus nerveuses, 4 plus lentes)
 */
const DYN_POINTS = 3;
const MAX_REVS_PER_PACKET = 100;

/** Calcule distance et vitesse à partir des compteurs cumulés du capteur de roue. */
export class WheelTracker {
  private prevRevs: number | null = null;
  private prevTime = 0;
  private lastRevChangeMs = 0;
  private lastPacketMs = 0;
  private speed = 0;
  private totalRevs = 0;
  /** horloge du capteur (s, déroulée) au milieu de la dernière mesure de vitesse, et cette vitesse (m/s) */
  private clockS = 0;
  /** dernières mesures (milieu de mesure en s, vitesse en m/s) pour la vitesse et l'accélération au même instant */
  private mids: { t: number; v: number }[] = [];
  private dyn: { v: number; a: number } | null = null;

  constructor(private circumferenceMm: number) {}

  update(revs: number, time1024: number, nowMs: number): void {
    this.lastPacketMs = nowMs;
    if (this.prevRevs === null) {
      this.setRef(revs, time1024, nowMs);
      return;
    }
    const dRevs = (revs - this.prevRevs) >>> 0;
    const dTime = (time1024 - this.prevTime + 65536) % 65536;
    if (dRevs === 0 || dTime === 0) return;
    if (dRevs > MAX_REVS_PER_PACKET) {
      this.setRef(revs, time1024, nowMs);
      return;
    }
    this.totalRevs += dRevs;
    if (nowMs - this.lastRevChangeMs > AMBIGUOUS_GAP_MS) {
      // Reprise après un long arrêt : le temps 16 bits a pu reboucler (toutes les 64 s),
      // la vitesse de ce paquet n'est pas fiable. On compte la distance et on attend le paquet suivant.
      // (Après quelques messages perdus, l'écart reste mesurable : la vitesse est calculée normalement.)
      this.prevRevs = revs;
      this.prevTime = time1024;
      this.lastRevChangeMs = nowMs;
      this.speed = 0;
      return;
    }
    const metersPerSec = (dRevs * this.circumferenceMm) / 1000 / (dTime / 1024);
    this.speed = metersPerSec * 3.6;
    // vitesse moyenne sur la mesure, rapportée au milieu de la mesure ; l'accélération entre deux mesures
    // et la vitesse au même instant (moyenne des deux) servent à la puissance dynamique
    const mid = this.clockS + dTime / 1024 / 2;
    this.clockS += dTime / 1024;
    this.mids = [...this.mids, { t: mid, v: metersPerSec }].slice(-DYN_POINTS);
    if (this.mids.length >= 2) {
      // droite des moindres carrés sur les dernières mesures : pente = accélération, valeur au centre = vitesse
      const n = this.mids.length;
      const tm = this.mids.reduce((a, p) => a + p.t, 0) / n, vm = this.mids.reduce((a, p) => a + p.v, 0) / n;
      const den = this.mids.reduce((a, p) => a + (p.t - tm) ** 2, 0);
      if (den > 0) this.dyn = { v: vm, a: this.mids.reduce((a, p) => a + (p.t - tm) * (p.v - vm), 0) / den };
    }
    this.prevRevs = revs;
    this.prevTime = time1024;
    this.lastRevChangeMs = nowMs;
  }

  speedKmh(nowMs: number): number {
    if (this.prevRevs === null) return 0;
    const sincePacket = nowMs - this.lastPacketMs;
    // le capteur dit que la roue ne tourne plus
    if (sincePacket <= RECENT_PACKET_MS && nowMs - this.lastRevChangeMs > STOP_AFTER_MS) return 0;
    // le capteur ne dit plus rien : messages perdus quelques secondes, puis arrêt
    if (sincePacket > SILENT_AFTER_MS) return 0;
    return this.speed;
  }

  /**
   * Vitesse (km/h) et accélération (m/s²) au même instant, d'après les deux dernières mesures du capteur.
   * null tant qu'il n'y a pas deux mesures, ou si la roue est considérée arrêtée.
   */
  dynamics(nowMs: number): { speedKmh: number; accel: number } | null {
    if (!this.dyn || this.speedKmh(nowMs) === 0) return null;
    return { speedKmh: this.dyn.v * 3.6, accel: this.dyn.a };
  }

  distanceM(): number {
    return (this.totalRevs * this.circumferenceMm) / 1000;
  }

  /** À appeler après une reconnexion : le prochain paquet sert de nouvelle référence. */
  reset(): void {
    this.prevRevs = null;
    this.speed = 0;
    this.mids = [];
    this.dyn = null;
  }

  private setRef(revs: number, time1024: number, nowMs: number) {
    this.lastPacketMs = nowMs;
    this.mids = [];
    this.dyn = null;
    this.prevRevs = revs;
    this.prevTime = time1024;
    this.lastRevChangeMs = nowMs;
    this.speed = 0;
  }
}

/** Cadence (tr/min) à partir des tours de pédalier cumulés (16 bits) du capteur. */
export class CrankTracker {
  private prevRevs: number | null = null;
  private prevTime = 0;
  private lastChangeMs = 0;
  private cadence = 0;

  update(revs: number, time1024: number, nowMs: number): void {
    if (this.prevRevs === null) { this.prevRevs = revs; this.prevTime = time1024; this.lastChangeMs = nowMs; return; }
    const dRevs = (revs - this.prevRevs + 65536) % 65536;
    const dTime = (time1024 - this.prevTime + 65536) % 65536;
    if (dRevs === 0 || dTime === 0) return;
    if (dRevs > 20) { this.prevRevs = revs; this.prevTime = time1024; this.lastChangeMs = nowMs; return; }
    this.cadence = (dRevs / (dTime / 1024)) * 60;
    this.prevRevs = revs;
    this.prevTime = time1024;
    this.lastChangeMs = nowMs;
  }

  rpm(nowMs: number): number {
    if (this.prevRevs === null || nowMs - this.lastChangeMs > 3000) return 0;
    return this.cadence;
  }

  reset(): void { this.prevRevs = null; this.cadence = 0; }
}
