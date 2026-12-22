import { CrankTracker, WheelTracker } from '../core/csc';
import { HrWatch, type LogEntry } from '../core/sensorlog';
import { Recorder } from '../core/recorder';
import type { Draft, Route, Sample, Session, Workout } from '../core/types';
import { stepAt, type StepPosition } from '../core/workout';
import { Announcer } from '../core/announce';
import { ADVICE_LOOKAHEAD_M, adviseLevel, gradeAt } from '../core/gpx';
import { speedForPower } from '../core/power';
import { referenceSpeed, targetWatts, workoutLevel } from '../core/workout';
import type { WorkoutStep } from '../core/types';
import { speak, stopSpeech } from '../io/speech';
import { beep } from '../io/audio';
import { getSensors, type SensorKind, type SensorState } from '../io/ble';
import * as db from '../io/db';
import { releaseAwake } from '../io/wakelock';

const HR_STALE_MS = 5000;
const CRANK_STALE_MS = 5000;
const DRAFT_EVERY_S = 5;

/** fenêtre de lissage de la puissance affichée (s) */
const POWER_DISPLAY_S = 3;

export interface RideView {
  /** niveau de manette conseillé pour l'étape d'effort en cours (null = garder) */
  stepLevel: number | null;
  elapsedS: number;
  distanceM: number;
  speed: number;
  hr: number | null;
  power: number;
  level: number;
  paused: boolean;
  autoPaused: boolean;
  speedState: SensorState;
  hrState: SensorState;
  /** étape en cours de la séance guidée (null : séance libre ou guidage terminé) */
  step: StepPosition | null;
  workoutDone: boolean;
  ftp: number;
  calib: number;
  offsetN: number;
  /** cadence (tr/min) si un capteur la fournit */
  cadence: number | null;
  /** niveau de manette conseillé sur une route (null hors route) */
  routeAdvice: number | null;
  /** la ceinture signale que les électrodes ne touchent plus la peau */
  hrContactLost: boolean;
}

/** Orchestration d'une séance : capteurs → tracker → enregistreur, 1 tick/s, brouillon toutes les 5 s. */
export class RideController {
  private tracker: WheelTracker;
  private hr: number | null = null;
  private hrAt = 0;
  private timer: ReturnType<typeof setInterval>;
  private offs: (() => void)[] = [];
  private listeners = new Set<() => void>();
  private last: Sample | null = null;
  /** puissances des dernières secondes, pour l'affichage lissé sur 3 s */
  private recentPowers: number[] = [];
  private crank = new CrankTracker();
  private hrWatch = new HrWatch();
  private hrContactLost = false;
  private readonly startedMs: number;
  /** dernière donnée de pédalier reçue (0 = jamais) : sans données récentes, la cadence est inconnue */
  private crankAt = 0;
  /** annonces vocales (null si désactivées) */
  private announcer: Announcer | null = null;
  private powerSum = 0;
  private powerN = 0;
  /** conseil de manette sur une route, stabilisé (voir adviseLevel) ; partagé par l'écran et la voix */
  private advice: number | null = null;
  private adviceAt = 0;
  private baseLevel = 2;

  constructor(readonly recorder: Recorder, circumferenceMm: number, private calib = 1) {
    this.tracker = new WheelTracker(circumferenceMm);
    this.startedMs = Date.parse(recorder.startedAt);
    const s = getSensors();
    // capteurs déjà connectés au départ (ou à la reprise)
    for (const k of ['speed', 'hr', 'cadence'] as const) if (s.state(k) === 'connecte') this.log(k, 'connecte');
    this.offs.push(
      s.onCsc((r) => {
        const now = Date.now();
        if (r.wheelRevs != null && r.wheelTime != null) this.tracker.update(r.wheelRevs, r.wheelTime, now);
        if (r.crankRevs != null && r.crankTime != null) { this.crank.update(r.crankRevs, r.crankTime, now); this.crankAt = now; }
      }),
      s.onHr((bpm, contact) => {
        const now = Date.now();
        // une valeur envoyée sans contact de peau n'est pas une vraie fréquence cardiaque
        this.hr = contact === 'perdu' ? null : bpm;
        this.hrContactLost = contact === 'perdu';
        this.hrAt = now;
        for (const e of this.hrWatch.packet(bpm, contact, now)) this.log('hr', e.type, e.detail);
      }),
      s.onLog((kind, type, detail) => {
        if (kind === 'hr') this.hrWatch.link(type);
        this.log(kind, type, detail);
      }),
      s.onState((k: SensorKind, st) => {
        if (k === 'speed' && st === 'connecte') this.tracker.reset();
        this.emit();
      }),
    );
    this.timer = setInterval(() => this.tick(), 1000);
    // Sauvegarde immédiate si Bluefy passe en arrière-plan ou ferme la page.
    const save = () => { if (document.visibilityState === 'hidden') void db.saveDraft(this.recorder.toDraft()); };
    document.addEventListener('visibilitychange', save);
    addEventListener('pagehide', save);
    this.offs.push(() => { document.removeEventListener('visibilitychange', save); removeEventListener('pagehide', save); });
  }

  /** Ajoute une entrée au journal des capteurs de la séance. */
  private log(kind: SensorKind, type: LogEntry['type'], detail?: LogEntry['detail']) {
    this.recorder.addLog({ at: Math.max(0, Math.round((Date.now() - this.startedMs) / 1000)), kind, type, ...(detail ? { detail } : {}) });
  }

  /** Active les annonces vocales ; `baseLevel` = niveau de manette sur le plat (routes). */
  setVoice(on: boolean, everyMin: number, baseLevel: number): void {
    this.baseLevel = baseLevel;
    this.announcer = on ? new Announcer({ intervalMin: everyMin }) : null;
    this.updateAdvice(Date.now());
    this.announce();
  }

  /** Conseil de manette sur une route : pente des 300 m à venir, conseil stabilisé. */
  private updateAdvice(now: number) {
    const route = this.recorder.route, rs = this.recorder.routeState;
    if (!route || !rs || rs.done) return;
    const a = adviseLevel(gradeAt(route, rs.distM, ADVICE_LOOKAHEAD_M), this.baseLevel, this.advice, (now - this.adviceAt) / 1000);
    if (a !== this.advice) { this.advice = a; this.adviceAt = now; }
  }

  /** Niveau de manette conseillé pour une étape d'effort (null pour les autres étapes : on garde le niveau). */
  private levelFor(st: WorkoutStep): number | null {
    if (st.kind !== 'work') return null;
    const r = this.recorder;
    const vref = referenceSpeed(r.ftp, this.baseLevel, this.calib, r.offsetN);
    return workoutLevel(targetWatts(st.pct, r.ftp), r.currentLevel, vref, !!st.lowCadence, this.calib, r.offsetN);
  }

  private announce() {
    if (!this.announcer) return;
    const r = this.recorder, rs = r.routeState;
    const phrases = this.announcer.tick({
      elapsedS: r.elapsedS,
      steps: r.workout?.steps ?? null,
      ftp: r.ftp,
      speedForTarget: (w, lvl) => speedForPower(w, lvl ?? r.currentLevel, this.calib, r.offsetN),
      level: r.currentLevel,
      levelFor: (st) => this.levelFor(st),
      routeAdvice: r.route && rs ? { level: this.advice ?? r.currentLevel, grade: gradeAt(r.route, rs.distM, ADVICE_LOOKAHEAD_M), done: rs.done } : null,
      distM: r.distanceM,
      avgPower: this.powerN ? Math.round(this.powerSum / this.powerN) : 0,
      hr: this.last?.hr ?? null,
      hrContactLost: this.hrContactLost,
      speedLost: getSensors().state('speed') === 'reconnexion',
    });
    for (const p of phrases) speak(p);
  }

  private tick() {
    const now = Date.now();
    const hr = this.hr != null && now - this.hrAt < HR_STALE_MS ? this.hr : null;
    const sensorLost = getSensors().state('speed') === 'reconnexion';
    // cadence connue seulement si le capteur envoie encore des données : une coupure ne doit pas annuler la puissance
    const cadence = this.crankAt && now - this.crankAt < CRANK_STALE_MS ? this.crank.rpm(now) : undefined;
    const sample = this.recorder.tick({ distM: this.tracker.distanceM(), speed: this.tracker.speedKmh(now), hr, sensorLost, cadence, dynamics: this.tracker.dynamics(now) });
    if (sample) {
      this.last = sample;
      this.recentPowers = [...this.recentPowers, sample.power].slice(-POWER_DISPLAY_S);
      this.powerSum += sample.power;
      this.powerN++;
      this.cue();
      if (sample.t % DRAFT_EVERY_S === 0) void db.saveDraft(this.recorder.toDraft());
    } else {
      this.last = this.last && { ...this.last, speed: this.tracker.speedKmh(now), hr, power: 0 };
      this.recentPowers = [];
    }
    this.updateAdvice(now);
    this.announce();
    this.emit();
  }

  /** Bips : 3, 2, 1 avant chaque changement d'étape, puis un bip long au changement. */
  private cue() {
    const w = this.recorder.workout;
    if (!w) return;
    const pos = stepAt(w.steps, this.recorder.elapsedS);
    const prev = stepAt(w.steps, this.recorder.elapsedS - 1);
    if (pos && prev && pos.index !== prev.index) beep(1320, 0.45);
    else if (!pos && prev) beep(1320, 0.8);
    else if (pos && pos.remainingS <= 3) beep(880, 0.12);
  }

  view(): RideView {
    const s = getSensors();
    const now = Date.now();
    return {
      elapsedS: this.recorder.elapsedS,
      distanceM: this.recorder.distanceM,
      speed: this.tracker.speedKmh(now),
      hr: this.last?.hr ?? null,
      // affichage lissé sur 3 s : la puissance seconde par seconde (inertie du volant) est trop nerveuse à lire
      power: this.recorder.paused || this.recorder.autoPaused || !this.recentPowers.length ? 0 : Math.round(this.recentPowers.reduce((a, b) => a + b, 0) / this.recentPowers.length),
      level: this.recorder.currentLevel,
      paused: this.recorder.paused,
      autoPaused: this.recorder.autoPaused,
      speedState: s.state('speed'),
      hrState: s.state('hr'),
      step: this.recorder.workout ? stepAt(this.recorder.workout.steps, this.recorder.elapsedS) : null,
      workoutDone: !!this.recorder.workout && !stepAt(this.recorder.workout.steps, this.recorder.elapsedS),
      ftp: this.recorder.ftp,
      calib: this.calib,
      offsetN: this.recorder.offsetN,
      cadence: this.last?.cad ?? null,
      routeAdvice: this.advice,
      stepLevel: (() => { const w = this.recorder.workout; const p = w ? stepAt(w.steps, this.recorder.elapsedS) : null; return p ? this.levelFor(p.step) : null; })(),
      hrContactLost: this.hrContactLost && now - this.hrAt < HR_STALE_MS,
    };
  }

  setLevel(n: number) { this.recorder.setLevel(n); void db.saveDraft(this.recorder.toDraft()); this.emit(); }
  togglePause() {
    if (this.recorder.paused) this.recorder.resume(); else this.recorder.pause();
    void db.saveDraft(this.recorder.toDraft());
    this.emit();
  }

  subscribe(cb: () => void) { this.listeners.add(cb); return () => { this.listeners.delete(cb); }; }
  private emit() { this.listeners.forEach((cb) => cb()); }

  stop() {
    stopSpeech();
    clearInterval(this.timer);
    this.offs.forEach((off) => off());
    this.listeners.clear();
  }
}

let active: RideController | null = null;

export const activeRide = () => active;

let pending: Workout | null = null;
let pendingRouteV: Route | null = null;

/** Séance guidée choisie, utilisée au prochain « Commencer » (remplace une route choisie). */
export function setPendingWorkout(w: Workout | null): void { pending = w; if (w) pendingRouteV = null; }
export function pendingWorkout(): Workout | null { return pending; }
/** Route choisie, utilisée au prochain « Commencer » (remplace une séance guidée choisie). */
export function setPendingRoute(r: Route | null): void { pendingRouteV = r; if (r) pending = null; }
export function pendingRoute(): Route | null { return pendingRouteV; }

/** Démarre (ou reprend) la séance. `level` : niveau de manette confirmé par l'utilisateur. */
export async function startRide(draft: Draft | null, level?: number): Promise<RideController> {
  active?.stop();
  const st = await db.getSettings();
  const workout = draft ? undefined : pending ?? undefined;
  const route = draft ? undefined : pendingRouteV ?? undefined;
  if (!draft) { pending = null; pendingRouteV = null; } // en cas de reprise, le choix reste en attente
  const rec = draft
    ? Recorder.restore(draft)
    : new Recorder({ startedAt: new Date(), level: level ?? st.defaultLevel, calib: st.calib, hrMax: st.hrMax, autoPause: st.autoPause, workout, ftp: st.ftp, route, massKg: st.massKg, offsetN: st.offsetN, inertiaKg: db.inertiaFromSettings(st) });
  if (draft && level != null) rec.setLevel(level);
  active = new RideController(rec, st.circumferenceMm, draft?.calib ?? st.calib);
  active.setVoice(st.voiceOn ?? true, st.voiceEveryMin ?? 10, st.defaultLevel);
  await db.saveDraft(rec.toDraft());
  return active;
}

/** Termine et enregistre. Renvoie null si la séance est vide (rien n'est enregistré). */
export async function finishRide(): Promise<Session | null> {
  if (!active) return null;
  const session: Session = { ...active.recorder.finish(), pendingReview: true };
  // Enregistrer d'abord : en cas d'échec, la séance continue et le brouillon reste.
  if (session.samples.length) await db.saveSession(session);
  active.stop();
  active = null;
  releaseAwake();
  await db.clearDraft();
  return session.samples.length ? session : null;
}

export async function finishDraft(d: Draft): Promise<Session | null> {
  const session: Session = { ...Recorder.restore(d).finish(), pendingReview: true };
  if (session.samples.length) await db.saveSession(session);
  await db.clearDraft();
  return session.samples.length ? session : null;
}
