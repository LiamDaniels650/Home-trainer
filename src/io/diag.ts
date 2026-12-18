import { WheelTracker, parseCsc } from '../core/csc';
import { parseHrFull } from '../core/hr';
import type { LogEntry } from '../core/sensorlog';
import type { SensorKind, SensorState } from './ble';

/** Diagnostic Bluetooth : ce que chaque capteur envoie vraiment, mémorisé depuis l'ouverture de l'app. */

export function hex(b: Uint8Array): string {
  return [...b].map((x) => x.toString(16).toUpperCase().padStart(2, '0')).join(' ');
}

const n1 = (x: number) => x.toFixed(1).replace('.', ',');

interface KindState {
  state: SensorState;
  count: number;
  times: number[];
  revs: number[];
  lastBytes: Uint8Array | null;
  lastAt: number;
  decoded: string;
  events: { at: number; text: string }[];
  lastError: string;
  tracker: WheelTracker;
}

export interface DiagView {
  state: SensorState;
  count: number;
  /** messages par seconde sur les 10 dernières secondes */
  ratePerS: number;
  /** secondes depuis le dernier message, null s'il n'y en a jamais eu */
  lastAgeS: number | null;
  lastHex: string;
  decoded: string;
  hint: string;
  events: { at: number; text: string }[];
  lastError: string;
}

function eventText(type: LogEntry['type'], d: LogEntry['detail'] = {}): string {
  switch (type) {
    case 'connecte': return 'Connecté';
    case 'coupure': return d.cause === 'silence' ? `Silence de ${d.silenceS ?? '?'} s : relance de la connexion` : 'Liaison coupée par le capteur ou l\'iPhone';
    case 'echec': return `Échec : ${d.message ?? 'erreur inconnue'}`;
    case 'reconnecte': return `Reconnecté après ${d.apresS ?? '?'} s`;
    case 'arret': return 'Déconnecté depuis l\'app';
    default: return type;
  }
}

export class DiagStore {
  private k = new Map<SensorKind, KindState>();

  constructor(private circumferenceMm: number) {}

  private get(kind: SensorKind): KindState {
    let s = this.k.get(kind);
    if (!s) {
      s = { state: 'deconnecte', count: 0, times: [], revs: [], lastBytes: null, lastAt: 0, decoded: '', events: [], lastError: '', tracker: new WheelTracker(this.circumferenceMm) };
      this.k.set(kind, s);
    }
    return s;
  }

  raw(kind: SensorKind, bytes: Uint8Array, nowMs: number): void {
    const s = this.get(kind);
    s.count++;
    s.times = [...s.times, nowMs].slice(-30);
    s.lastBytes = bytes;
    s.lastAt = nowMs;
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    try {
      if (kind === 'hr') {
        const h = parseHrFull(dv);
        s.decoded = `${h.bpm} bpm, ${h.contact === 'ok' ? 'contact de peau détecté' : h.contact === 'perdu' ? 'contact de peau perdu' : 'contact non signalé par la ceinture'}`;
      } else {
        const r = parseCsc(dv);
        const parts: string[] = [];
        if (r.wheelRevs != null && r.wheelTime != null) {
          s.tracker.update(r.wheelRevs, r.wheelTime, nowMs);
          s.revs = [...s.revs, r.wheelRevs].slice(-6);
          parts.push(`${r.wheelRevs} tours de roue`, `${n1(s.tracker.speedKmh(nowMs))} km/h`);
        }
        if (r.crankRevs != null) parts.push(`${r.crankRevs} tours de pédalier`);
        s.decoded = parts.length ? parts.join(', ') : 'Message sans données de roue ni de pédalier';
      }
    } catch {
      s.decoded = 'Message illisible (trop court ou format inattendu)';
    }
  }

  state(kind: SensorKind, st: SensorState, nowMs: number): void {
    const s = this.get(kind);
    s.state = st;
    void nowMs;
  }

  event(kind: SensorKind, type: LogEntry['type'], nowMs: number, detail?: LogEntry['detail']): void {
    const s = this.get(kind);
    s.events = [{ at: nowMs, text: eventText(type, detail) }, ...s.events].slice(0, 30);
    if (type === 'echec') s.lastError = detail?.message ?? 'erreur inconnue';
  }

  view(kind: SensorKind, nowMs: number): DiagView {
    const s = this.get(kind);
    const recent = s.times.filter((t) => nowMs - t <= 10000);
    const ratePerS = recent.length >= 2 ? (recent.length - 1) / ((recent[recent.length - 1] - recent[0]) / 1000) : 0;
    const age = s.lastAt ? Math.round((nowMs - s.lastAt) / 1000) : null;
    let hint = 'Le capteur répond normalement.';
    if (s.state === 'deconnecte' && !s.count) hint = 'Capteur non connecté : touche « Connecter ».';
    else if (s.state !== 'deconnecte' && (age == null || age > 5)) {
      hint = `Aucun message reçu${age != null ? ` depuis ${age} s` : ''} : le capteur dort (fais tourner la roue ou bouge la ceinture), sa pile est faible, ou un autre appareil (montre, autre app) l'utilise déjà.`;
    } else if (kind === 'speed' && s.revs.length >= 4 && s.revs.every((r) => r === s.revs[0]) && age != null && age <= 5) {
      hint = 'Le capteur répond mais ses tours n\'augmentent pas : la roue tourne-t-elle ? Vérifie que le capteur est bien fixé sur le moyeu de la roue arrière.';
    }
    return { state: s.state, count: s.count, ratePerS, lastAgeS: age, lastHex: s.lastBytes ? hex(s.lastBytes) : '', decoded: s.decoded, hint, events: s.events, lastError: s.lastError };
  }
}

let shared: DiagStore | null = null;

/** Diagnostic partagé, abonné aux capteurs dès le démarrage de l'app. */
export function startDiag(sensors: import('./ble').Sensors, circumferenceMm: number): DiagStore {
  if (shared) return shared;
  const d = new DiagStore(circumferenceMm);
  sensors.onRaw((k, b) => d.raw(k, b, Date.now()));
  sensors.onState((k, st) => d.state(k, st, Date.now()));
  sensors.onLog((k, t, detail) => d.event(k, t, Date.now(), detail));
  shared = d;
  return d;
}

export function getDiag(): DiagStore | null {
  return shared;
}
