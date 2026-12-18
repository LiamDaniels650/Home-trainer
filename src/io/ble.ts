import { parseCsc } from '../core/csc';
import { parseHrFull, type SkinContact } from '../core/hr';
import type { LogEntry } from '../core/sensorlog';
import { powerExact } from '../core/power';
import { SensorLink, type LinkDevice, type LinkOptions } from './link';

// Typage minimal de Web Bluetooth (absent de lib.dom).
interface BtChar extends EventTarget { value?: DataView; startNotifications(): Promise<BtChar> }
interface BtService { getCharacteristic(uuid: number): Promise<BtChar> }
interface BtServer { connected: boolean; connect(): Promise<BtServer>; disconnect(): void; getPrimaryService(uuid: number): Promise<BtService> }
interface BtDevice extends EventTarget { id: string; name?: string; gatt?: BtServer }
interface Bt { requestDevice(o: { filters: { services: number[] }[] }): Promise<BtDevice> }

/** « cadence » : capteur de cadence séparé (même service CSC que la vitesse) */
export type SensorKind = 'speed' | 'hr' | 'cadence';
export type SensorState = 'deconnecte' | 'connexion' | 'connecte' | 'reconnexion';
/** Données CSC : roue (vitesse) et/ou pédalier (cadence), selon le capteur. */
export interface WheelData { wheelRevs?: number; wheelTime?: number; crankRevs?: number; crankTime?: number }

export interface Sensors {
  connect(kind: SensorKind): Promise<void>;
  disconnect(kind: SensorKind): void;
  state(kind: SensorKind): SensorState;
  deviceName(kind: SensorKind): string | undefined;
  /** nombre de coupures depuis la connexion */
  dropouts(kind: SensorKind): number;
  onCsc(cb: (r: WheelData) => void): () => void;
  onHr(cb: (bpm: number, contact: SkinContact) => void): () => void;
  /** messages bruts reçus (diagnostic) */
  onRaw(cb: (kind: SensorKind, bytes: Uint8Array) => void): () => void;
  /** journal de la liaison : connecte, coupure, echec, reconnecte, arret */
  onLog(cb: (kind: SensorKind, type: LogEntry['type'], detail?: LogEntry['detail']) => void): () => void;
  onState(cb: (kind: SensorKind, state: SensorState) => void): () => void;
}

const UUIDS: Record<SensorKind, { service: number; char: number }> = {
  speed: { service: 0x1816, char: 0x2a5b },
  hr: { service: 0x180d, char: 0x2a37 },
  cadence: { service: 0x1816, char: 0x2a5b },
};

function bt(): Bt | undefined {
  return (navigator as unknown as { bluetooth?: Bt }).bluetooth;
}

export function isBluetoothAvailable(): boolean {
  return !!bt();
}

export function isSimulation(): boolean {
  return new URLSearchParams(location.search).has('sim');
}

class Emitter<T extends unknown[]> {
  private cbs = new Set<(...a: T) => void>();
  on(cb: (...a: T) => void) { this.cbs.add(cb); return () => { this.cbs.delete(cb); }; }
  emit(...a: T) { this.cbs.forEach((cb) => cb(...a)); }
}

abstract class BaseSensors implements Sensors {
  protected states: Record<SensorKind, SensorState> = { speed: 'deconnecte', hr: 'deconnecte', cadence: 'deconnecte' };
  protected names: Partial<Record<SensorKind, string>> = {};
  protected csc = new Emitter<[WheelData]>();
  protected hr = new Emitter<[number, SkinContact]>();
  protected st = new Emitter<[SensorKind, SensorState]>();
  protected logs = new Emitter<[SensorKind, LogEntry['type'], LogEntry['detail'] | undefined]>();
  protected raws = new Emitter<[SensorKind, Uint8Array]>();
  onRaw(cb: (k: SensorKind, b: Uint8Array) => void) { return this.raws.on(cb); }
  onLog(cb: (k: SensorKind, t: LogEntry['type'], d?: LogEntry['detail']) => void) { return this.logs.on(cb); }
  abstract connect(kind: SensorKind): Promise<void>;
  abstract disconnect(kind: SensorKind): void;
  dropouts(_k: SensorKind): number { return 0; }
  state(k: SensorKind) { return this.states[k]; }
  deviceName(k: SensorKind) { return this.names[k]; }
  onCsc(cb: (r: WheelData) => void) { return this.csc.on(cb); }
  onHr(cb: (bpm: number, contact: SkinContact) => void) { return this.hr.on(cb); }
  onState(cb: (k: SensorKind, s: SensorState) => void) { return this.st.on(cb); }
  protected set(k: SensorKind, s: SensorState) { if (this.states[k] === s) return; this.states[k] = s; this.st.emit(k, s); }
}

/** Adapte un appareil Web Bluetooth à SensorLink (une seule écoute par appareil). */
class WebDevice implements LinkDevice {
  private sink: (dv: DataView) => void = () => {};
  private readonly handler = (e: Event) => {
    const v = (e.target as BtChar).value;
    if (v) this.sink(v);
  };
  constructor(private device: BtDevice, private kind: SensorKind) {}
  async open(onData: (dv: DataView) => void) {
    this.sink = onData;
    const server = await this.device.gatt!.connect();
    const service = await server.getPrimaryService(UUIDS[this.kind].service);
    const ch = await service.getCharacteristic(UUIDS[this.kind].char);
    ch.removeEventListener('characteristicvaluechanged', this.handler);
    ch.addEventListener('characteristicvaluechanged', this.handler);
    await ch.startNotifications();
  }
  close() {
    // Sans condition : disconnect() annule aussi une connexion encore en cours.
    try { this.device.gatt?.disconnect(); } catch { /* déjà coupé */ }
  }
  onDisconnected(cb: () => void) {
    this.device.addEventListener('gattserverdisconnected', cb);
  }
}

// La ceinture envoie ~1 message/s en continu : 8 s de silence = liaison morte.
// Le capteur de vitesse peut se taire quand la roue est arrêtée : pas de chien de garde.
const LINK_OPTS: Record<SensorKind, LinkOptions> = {
  hr: { timeoutMs: 10000, watchdogMs: 8000, delaysMs: [2000, 4000, 8000, 10000] },
  speed: { timeoutMs: 10000, watchdogMs: Number.POSITIVE_INFINITY, delaysMs: [2000, 4000, 8000, 10000] },
  cadence: { timeoutMs: 10000, watchdogMs: Number.POSITIVE_INFINITY, delaysMs: [2000, 4000, 8000, 10000] },
};

class WebBluetoothSensors extends BaseSensors {
  private links: Partial<Record<SensorKind, SensorLink>> = {};

  async connect(kind: SensorKind): Promise<void> {
    const b = bt();
    if (!b) throw new Error("Le Bluetooth n'est pas disponible dans ce navigateur. Ouvre l'app dans Bluefy.");
    // requestDevice doit être appelé directement depuis un appui de l'utilisateur.
    const device = await b.requestDevice({ filters: [{ services: [UUIDS[kind].service] }] });
    this.links[kind]?.stop();
    this.names[kind] = device.name;
    const link = new SensorLink(new WebDevice(device, kind), LINK_OPTS[kind], {
      onData: (dv) => {
        this.raws.emit(kind, new Uint8Array(dv.buffer.slice(dv.byteOffset, dv.byteOffset + dv.byteLength)));
        if (kind === 'hr') { const h = parseHrFull(dv); this.hr.emit(h.bpm, h.contact); }
        else {
          const r = parseCsc(dv);
          if (r.wheelRevs != null || r.crankRevs != null) this.csc.emit(r);
        }
      },
      // une ancienne liaison (remplacée ou arrêtée) ne doit plus changer l'état affiché
      onState: (st) => { if (this.links[kind] === link) this.set(kind, st); },
      onEvent: (type, detail) => { if (this.links[kind] === link) this.logs.emit(kind, type, detail as LogEntry['detail']); },
    });
    this.links[kind] = link;
    try {
      await link.start();
    } catch (e) {
      const message = (e as Error)?.message || String(e);
      this.logs.emit(kind, 'echec', { message });
      throw e;
    }
  }

  disconnect(kind: SensorKind): void {
    this.links[kind]?.stop();
    delete this.links[kind];
    this.set(kind, 'deconnecte');
  }

  dropouts(kind: SensorKind): number {
    return this.links[kind]?.dropouts ?? 0;
  }
}

/** Faux capteurs pour tester sans matériel (?sim=1). */
/**
 * Faux capteurs pour tester sans matériel (?sim=1).
 * Pour tester l'étalonnage dans un navigateur : window.__sim.speed(38) fixe la vitesse,
 * window.__sim.coast(1) lance une roue libre physique (frottement en plus en N), window.__sim.speed(null) revient au normal.
 */
class SimulatedSensors extends BaseSensors {
  private timers: Partial<Record<SensorKind, ReturnType<typeof setInterval>>> = {};
  private revs = 0;
  private pos = 0; // m dans le tour en cours
  private clock = 0; // s
  private lastRev = 0; // s
  private v = 30 / 3.6; // m/s
  private crank = 0;
  private hrMuteUntil = 0;
  private noContactUntil = 0;
  private crankLast = 0;
  private mode: { kind: 'normal' } | { kind: 'fixed'; kmh: number } | { kind: 'coast'; offsetN: number } = { kind: 'normal' };

  constructor() {
    super();
    (window as unknown as { __sim: unknown }).__sim = {
      speed: (kmh: number | null) => { this.mode = kmh == null ? { kind: 'normal' } : { kind: 'fixed', kmh }; },
      coast: (offsetN = 0) => { this.mode = { kind: 'coast', offsetN }; },
      /** la ceinture se tait pendant n secondes (sans coupure Bluetooth) */
      hrGap: (n: number) => { this.hrMuteUntil = Date.now() + n * 1000; },
      /** perte de contact de peau pendant n secondes (0 bpm, contact perdu) */
      hrContact: (n: number) => { this.noContactUntil = Date.now() + n * 1000; },
      /** coupure Bluetooth du capteur pendant n secondes */
      drop: (kind: SensorKind, n: number) => {
        if (this.states[kind] !== 'connecte') return;
        this.logs.emit(kind, 'coupure', { cause: 'appareil' });
        this.set(kind, 'reconnexion');
        setTimeout(() => { this.set(kind, 'connecte'); this.logs.emit(kind, 'reconnecte', { apresS: n }); }, n * 1000);
      },
    };
  }

  private second(start: number) {
    const m = this.mode;
    const dt = 0.001, circ = 2.105;
    for (let i = 0; i < 1000; i++) {
      if (m.kind === 'coast') {
        const F = powerExact(this.v * 3.6, 1) / Math.max(this.v, 0.1) + m.offsetN;
        this.v = Math.max(0, this.v - (F / 14) * dt); // inertie équivalente ≈ 14 kg (roue + volant)
      } else {
        this.v = (m.kind === 'fixed' ? m.kmh : 30 + 3 * Math.sin((Date.now() - start) / 20000) + (Math.random() - 0.5) * 0.2) / 3.6;
      }
      this.pos += this.v * dt;
      this.clock += dt;
      while (this.pos >= circ) { this.pos -= circ; this.revs = (this.revs + 1) >>> 0; this.lastRev = this.clock; }
    }
    // horodatage du dernier tour complet, comme un vrai capteur
    const data: WheelData = { wheelRevs: this.revs, wheelTime: Math.round(this.lastRev * 1024) % 65536 };
    if (this.states.cadence === 'connecte') {
      const rpm = m.kind === 'coast' ? 0 : 88;
      if (rpm) {
        this.crank += rpm / 60;
        // horodatage du dernier tour de pédalier complet, comme un vrai capteur
        this.crankLast = this.clock - (this.crank % 1) / (rpm / 60);
      }
      data.crankRevs = Math.floor(this.crank) % 65536;
      data.crankTime = Math.round(this.crankLast * 1024) % 65536;
    }
    this.csc.emit(data);
    const raw = [data.crankRevs != null ? 0x03 : 0x01, data.wheelRevs! & 0xff, (data.wheelRevs! >> 8) & 0xff, (data.wheelRevs! >> 16) & 0xff, (data.wheelRevs! >>> 24) & 0xff, data.wheelTime! & 0xff, data.wheelTime! >> 8];
    if (data.crankRevs != null) raw.push(data.crankRevs & 0xff, data.crankRevs >> 8, data.crankTime! & 0xff, data.crankTime! >> 8);
    this.raws.emit('speed', new Uint8Array(raw));
  }

  async connect(kind: SensorKind): Promise<void> {
    this.set(kind, 'connexion');
    await new Promise((r) => setTimeout(r, 300));
    this.names[kind] = kind === 'speed' ? 'Capteur simulé' : kind === 'cadence' ? 'Cadence simulée' : 'Ceinture simulée';
    this.set(kind, 'connecte');
    this.logs.emit(kind, 'connecte', undefined);
    const start = Date.now();
    if (kind === 'speed') {
      this.timers.speed = setInterval(() => this.second(start), 1000);
    } else if (kind === 'cadence') {
      // la cadence simulée est envoyée avec la vitesse
    } else {
      this.timers.hr = setInterval(() => {
        const now = Date.now();
        if (now < this.hrMuteUntil || this.states.hr !== 'connecte') return;
        if (now < this.noContactUntil) { this.hr.emit(0, 'perdu'); this.raws.emit('hr', new Uint8Array([0x04, 0])); return; }
        const bpm = Math.round(140 + 10 * Math.sin((now - start) / 30000) + (Math.random() - 0.5) * 3);
        this.hr.emit(bpm, 'ok');
        this.raws.emit('hr', new Uint8Array([0x06, bpm]));
      }, 1000);
    }
  }

  disconnect(kind: SensorKind): void {
    clearInterval(this.timers[kind]);
    if (this.states[kind] !== 'deconnecte') this.logs.emit(kind, 'arret', undefined);
    this.set(kind, 'deconnecte');
  }
}

let shared: Sensors | null = null;

/** Instance unique pour toute l'app (les connexions survivent aux changements d'écran). */
export function getSensors(): Sensors {
  if (!shared) shared = isSimulation() ? new SimulatedSensors() : new WebBluetoothSensors();
  return shared;
}
