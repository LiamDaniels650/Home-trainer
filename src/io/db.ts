import { openDB, type IDBPDatabase } from 'idb';
import { summarize } from '../core/recorder';
import { POWER_MODEL } from '../core/power';
import { DEFAULT_INERTIA_KG, dynamicPowerSeries } from '../core/dynamics';
import { equivalentMass } from '../core/rolldown';
import { stepResults } from '../core/workout';
import type { Draft, Route, Sample, Session, SessionRoute, Workout } from '../core/types';
import type { LogEntry } from '../core/sensorlog';
import type { WeekGoals } from '../core/goals';
import type { OutdoorRide } from '../core/outdoor';
import type { StrengthLog } from '../core/strength';

export interface StravaSettings {
  clientId: string;
  clientSecret: string;
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  athleteName?: string;
  /** droits accordés lors de la connexion */
  scopes?: string[];
}

export interface Settings {
  circumferenceMm: number;
  defaultLevel: number;
  hrMax: number;
  calib: number;
  autoPause: boolean;
  /** puissance au seuil (W), pour les cibles des séances guidées */
  ftp: number;
  /** poids cycliste + vélo (kg), pour la vitesse sur route */
  massKg: number;
  /** correction en cours issue du dernier test de roue libre (N), appliquée aux séances suivantes */
  offsetN: number;
  /** test de roue libre de référence (durée 32 → 16 km/h, niveau de manette) et date du dernier test appliqué */
  rolldown?: { refS: number; level: number; refDate: string; lastDate?: string; lastS?: number };
  strava?: StravaSettings;
  /** date du dernier export de sauvegarde */
  lastBackupAt?: string;
  /** objectifs de la semaine (0 ou absent = pas d'objectif) */
  goals?: WeekGoals;
  /** annonces vocales (absent = activées) */
  voiceOn?: boolean;
  /** point régulier vocal toutes les N minutes (0 = jamais, absent = 10) */
  voiceEveryMin?: number;
  /** coach : jours d'entraînement (0 = dimanche … 6 = samedi) et date d'activation (ISO) */
  coachDays?: number[];
  coachStart?: string;
  /** périodes où je ne peux pas m'entraîner (AAAA-MM-JJ, bornes incluses) */
  coachAway?: { from: string; to: string }[];
  /** coach : objectif daté (AAAA-MM-JJ) */
  coachGoal?: { name: string; date: string };
  /** forme du matin, valable le jour indiqué (AAAA-MM-JJ) */
  dayForm?: { day: string; value: 'bien' | 'moyen' | 'fatigue' };
  /** poids du cycliste seul (kg), pour les watts par kilo */
  riderKg?: number;
  /** envoyer automatiquement chaque séance sur Strava après le résumé */
  stravaAuto?: boolean;
  lastSpeedDeviceId?: string;
  lastHrDeviceId?: string;
}

export const DEFAULT_SETTINGS: Settings = { circumferenceMm: 2105, defaultLevel: 3, hrMax: 190, calib: 1, autoPause: true, ftp: 200, massKg: 80, offsetN: 0 };

let dbp: Promise<IDBPDatabase> | null = null;

function db(): Promise<IDBPDatabase> {
  if (!dbp) {
    dbp = openDB('home-trainer', 5, {
      upgrade(d, oldVersion) {
        if (oldVersion < 1) {
          d.createObjectStore('sessions', { keyPath: 'id' });
          d.createObjectStore('kv');
        }
        if (oldVersion < 2) d.createObjectStore('workouts', { keyPath: 'id' });
        if (oldVersion < 3) d.createObjectStore('routes', { keyPath: 'id' });
        if (oldVersion < 4) d.createObjectStore('outdoor', { keyPath: 'id' });
        if (oldVersion < 5) d.createObjectStore('strength', { keyPath: 'id' });
      },
    });
  }
  return dbp;
}

export async function _closeForTests(): Promise<void> {
  if (dbp) (await dbp).close();
  dbp = null;
}

export async function getSettings(): Promise<Settings> {
  const s = (await (await db()).get('kv', 'settings')) as Partial<Settings> | undefined;
  return { ...DEFAULT_SETTINGS, ...s };
}

export async function saveSettings(s: Settings): Promise<void> {
  await (await db()).put('kv', s, 'settings');
}

export async function saveSession(s: Session): Promise<void> {
  await (await db()).put('sessions', s);
}

export async function listSessions(): Promise<Session[]> {
  const all = (await (await db()).getAll('sessions')) as Session[];
  return all.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function getSession(id: string): Promise<Session | undefined> {
  return (await (await db()).get('sessions', id)) as Session | undefined;
}

export async function deleteSession(id: string): Promise<void> {
  const d = await db();
  await d.delete('sessions', id);
  await d.delete('kv', 'ai:note:' + id);
}

/** Séances de renforcement faites, de la plus récente à la plus ancienne. */
export async function listStrength(): Promise<StrengthLog[]> {
  const all = (await (await db()).getAll('strength')) as StrengthLog[];
  return all.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function saveStrength(l: StrengthLog): Promise<void> {
  await (await db()).put('strength', l);
}

export async function deleteStrength(id: string): Promise<void> {
  await (await db()).delete('strength', id);
}

/** Sorties dehors importées de Strava, de la plus récente à la plus ancienne. */
export async function listOutdoor(): Promise<OutdoorRide[]> {
  const all = (await (await db()).getAll('outdoor')) as OutdoorRide[];
  return all.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function saveOutdoor(rides: OutdoorRide[]): Promise<void> {
  const tx = (await db()).transaction('outdoor', 'readwrite');
  for (const r of rides) await tx.store.put(r);
  await tx.done;
}

export async function clearOutdoor(): Promise<void> {
  await (await db()).clear('outdoor');
}

/** Date (ms) du dernier import des sorties dehors, 0 si jamais. */
export async function getOutdoorSyncAt(): Promise<number> {
  return ((await (await db()).get('kv', 'outdoorSyncAt')) as number | undefined) ?? 0;
}

export async function setOutdoorSyncAt(ms: number): Promise<void> {
  await (await db()).put('kv', ms, 'outdoorSyncAt');
}

export async function saveDraft(d: Draft): Promise<void> {
  await (await db()).put('kv', d, 'draft');
}

export async function getDraft(): Promise<Draft | null> {
  return ((await (await db()).get('kv', 'draft')) as Draft | undefined) ?? null;
}

export async function clearDraft(): Promise<void> {
  await (await db()).delete('kv', 'draft');
}

export async function saveWorkout(w: Workout): Promise<void> {
  await (await db()).put('workouts', w);
}

export async function listWorkouts(): Promise<Workout[]> {
  const all = (await (await db()).getAll('workouts')) as Workout[];
  return all.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

export async function deleteWorkout(id: string): Promise<void> {
  await (await db()).delete('workouts', id);
}

export async function saveRoute(r: Route): Promise<void> {
  await (await db()).put('routes', r);
}

export async function listRoutes(): Promise<Route[]> {
  const all = (await (await db()).getAll('routes')) as Route[];
  return all.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

export async function getRoute(id: string): Promise<Route | undefined> {
  return (await (await db()).get('routes', id)) as Route | undefined;
}

export async function deleteRoute(id: string): Promise<void> {
  await (await db()).delete('routes', id);
}

/** Recalcule la puissance d'échantillons enregistrés avec une ancienne courbe (vitesse et niveau sont conservés). */
function repower(samples: Sample[], calib: number, offsetN: number, inertiaKg: number): Sample[] {
  const powers = dynamicPowerSeries(samples, calib, offsetN, inertiaKg);
  return samples.map((p, i) => ({ ...p, power: powers[i] }));
}

/** Masse équivalente roue + volant : mesurée par la roue libre de référence, sinon valeur prudente par défaut. */
export function inertiaFromSettings(st: Settings): number {
  return st.rolldown ? equivalentMass(st.rolldown.refS, st.rolldown.level) : DEFAULT_INERTIA_KG;
}

/** Séance recalculée avec la courbe Elite : puissances, résumé, résultats par étape. Inchangée si déjà à jour. */
function upgradeSession(s: Session, calib: number, hrMax: number, inertiaKg: number): Session {
  if (s.powerModel === POWER_MODEL) return s;
  const samples = repower(s.samples, calib, s.offsetN ?? 0, inertiaKg);
  const out: Session = { ...s, samples, summary: summarize(samples, hrMax), powerModel: POWER_MODEL, inertiaKg };
  if (s.workout) out.workout = { ...s.workout, results: stepResults(samples, s.workout.steps) };
  return out;
}

/**
 * Passage à la courbe officielle Elite : recalcule une fois les séances et le brouillon enregistrés avec l'ancienne
 * courbe, avec la calibration actuelle. La progression des séances sur route (vitesse virtuelle) n'est pas refaite.
 */
export async function recomputePowerHistory(): Promise<{ sessions: number; draft: boolean }> {
  const d = await db();
  // déjà fait sur cet appareil : pas besoin de relire tout l'historique à chaque lancement
  if ((await d.get('kv', 'powerModel')) === POWER_MODEL) return { sessions: 0, draft: false };
  const st = await getSettings();
  const tx = d.transaction(['sessions', 'kv'], 'readwrite');
  const store = tx.objectStore('sessions');
  let sessions = 0;
  for (const s of (await store.getAll()) as Session[]) {
    if (s.powerModel === POWER_MODEL) continue;
    await store.put(upgradeSession(s, st.calib, st.hrMax, inertiaFromSettings(st)));
    sessions++;
  }
  const kv = tx.objectStore('kv');
  const draft = (await kv.get('draft')) as Draft | undefined;
  let draftDone = false;
  if (draft && draft.powerModel !== POWER_MODEL) {
    const inertiaKg = draft.inertiaKg ?? inertiaFromSettings(st);
    await kv.put({ ...draft, samples: repower(draft.samples, st.calib, draft.offsetN ?? 0, inertiaKg), powerModel: POWER_MODEL, inertiaKg }, 'draft');
    draftDone = true;
  }
  await kv.put(POWER_MODEL, 'powerModel');
  await tx.done;
  return { sessions, draft: draftDone };
}

/** Sauvegarde complète en JSON. Les identifiants et jetons Strava n'y figurent jamais. */
export async function exportAll(): Promise<string> {
  const { strava: _omit, lastHrDeviceId: _h, lastSpeedDeviceId: _s, ...settings } = await getSettings();
  return JSON.stringify({ app: 'home-trainer', version: 1, exportedAt: new Date().toISOString(), settings, sessions: await listSessions(), workouts: await listWorkouts(), routes: await listRoutes(), strength: await listStrength() });
}

const BAD_FILE = "Ce fichier n'est pas une sauvegarde valide de l'app Home Trainer.";

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const optNum = (v: unknown) => v === undefined || isNum(v);

function isSample(x: unknown): x is Sample {
  const p = x as Sample;
  return !!p && isNum(p.t) && isNum(p.distM) && isNum(p.speed) && isNum(p.power) && isNum(p.level) && (p.hr === null || isNum(p.hr))
    && optNum(p.step) && optNum(p.routeDistM) && optNum(p.vSpeed) && optNum(p.lat) && optNum(p.lon) && optNum(p.ele);
}

function isSession(x: unknown): x is Session {
  const s = x as Session;
  return !!s && typeof s.id === 'string' && typeof s.startedAt === 'string' && !Number.isNaN(Date.parse(s.startedAt))
    && Array.isArray(s.samples) && s.samples.every(isSample);
}

function isRoute(x: unknown): x is Route {
  const r = x as Route;
  return !!r && typeof r.id === 'string' && typeof r.name === 'string' && isNum(r.distanceM) && r.distanceM > 0 && isNum(r.gainM)
    && typeof r.hasElevation === 'boolean' && Array.isArray(r.points) && r.points.length >= 2
    && r.points.every((p) => isNum(p.lat) && isNum(p.lon) && isNum(p.ele) && isNum(p.d));
}

function isSessionRoute(x: unknown): x is SessionRoute {
  const r = x as SessionRoute;
  return !!r && typeof r.id === 'string' && typeof r.name === 'string' && isNum(r.distanceM) && r.distanceM > 0 && isNum(r.gainM)
    && isNum(r.routeDistM) && isNum(r.gainDoneM) && typeof r.completed === 'boolean';
}

function isWorkout(x: unknown): x is Workout {
  const w = x as Workout;
  return !!w && typeof w.id === 'string' && typeof w.name === 'string' && Array.isArray(w.steps)
    && w.steps.every((st) => isNum(st.durationS) && isNum(st.pct) && typeof st.kind === 'string');
}

/** Importe une sauvegarde. Les séances déjà présentes (même id) sont ignorées. */
export async function importAll(json: string): Promise<{ added: number; skipped: number }> {
  let data: { app?: string; version?: number; sessions?: unknown[]; workouts?: unknown[]; routes?: unknown[]; strength?: unknown[]; settings?: { hrMax?: number } };
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error(BAD_FILE);
  }
  if (!data || data.app !== 'home-trainer' || !Array.isArray(data.sessions) || !data.sessions.every(isSession)
    || (data.workouts !== undefined && !(Array.isArray(data.workouts) && data.workouts.every(isWorkout)))
    || (data.routes !== undefined && !(Array.isArray(data.routes) && data.routes.every(isRoute)))) {
    throw new Error(BAD_FILE);
  }
  const current = await getSettings();
  const hrMax = isNum(data.settings?.hrMax) ? data.settings!.hrMax! : current.hrMax;
  const d = await db();
  const tx = d.transaction(['sessions', 'workouts', 'routes', 'strength'], 'readwrite');
  const sessions = tx.objectStore('sessions');
  let added = 0, skipped = 0;
  for (const s of data.sessions as Session[]) {
    if (await sessions.get(s.id)) { skipped++; continue; }
    // Le résumé est toujours recalculé : un résumé abîmé ne peut pas casser les écrans.
    // une séance d'une ancienne sauvegarde est recalculée avec la courbe Elite
    const upToDate = s.powerModel === POWER_MODEL;
    const offsetN = isNum(s.offsetN) ? s.offsetN : 0;
    const inertiaKg = upToDate && isNum(s.inertiaKg) ? s.inertiaKg : inertiaFromSettings(current);
    const samples = upToDate ? s.samples : repower(s.samples, current.calib, offsetN, inertiaKg);
    const summary = summarize(samples, hrMax);
    const clean: Session = { id: s.id, startedAt: s.startedAt, samples, summary, powerModel: POWER_MODEL, inertiaKg };
    if (isNum(s.ftp)) clean.ftp = s.ftp;
    if (isNum(s.stravaId)) clean.stravaId = s.stravaId;
    if (s.stravaVirtual === true) clean.stravaVirtual = true;
    if (offsetN) clean.offsetN = offsetN;
    if (s.workout && isWorkout({ id: 'x', ...s.workout }) && isNum(s.workout.ftp)) {
      clean.workout = { ...(typeof s.workout.id === 'string' ? { id: s.workout.id } : {}), name: s.workout.name, ftp: s.workout.ftp, steps: s.workout.steps, results: stepResults(samples, s.workout.steps) };
    }
    if (isSessionRoute(s.route)) clean.route = s.route;
    if (isNum(s.feeling) && s.feeling >= 1 && s.feeling <= 10) clean.feeling = s.feeling;
    if (typeof s.comment === 'string' && s.comment.trim()) clean.comment = s.comment;
    if (Array.isArray(s.sensorLog)) {
      const log = (s.sensorLog as unknown[]).filter((e): e is LogEntry => {
        const x = e as LogEntry;
        return !!x && isNum(x.at) && typeof x.kind === 'string' && typeof x.type === 'string';
      });
      if (log.length) clean.sensorLog = log;
    }
    await sessions.put(clean);
    added++;
  }
  const workouts = tx.objectStore('workouts');
  for (const w of (data.workouts ?? []) as Workout[]) {
    if (!(await workouts.get(w.id))) await workouts.put(w);
  }
  const routes = tx.objectStore('routes');
  for (const r of (data.routes ?? []) as Route[]) {
    if (!(await routes.get(r.id))) await routes.put(r);
  }
  // renforcement : entrées valides seulement, sans écraser celles déjà présentes
  const strength = tx.objectStore('strength');
  for (const l of Array.isArray(data.strength) ? data.strength : []) {
    const x = l as StrengthLog;
    if (!x || typeof x.id !== 'string' || typeof x.sessionId !== 'string' || ![1, 2, 3].includes(x.level) || !isNum(x.durationS)
      || typeof x.startedAt !== 'string' || Number.isNaN(Date.parse(x.startedAt))) continue;
    if (!(await strength.get(x.id))) await strength.put(x);
  }
  await tx.done;
  return { added, skipped };
}

/** Le rappel de sauvegarde s'affiche dès 5 activités, si aucun export n'a été fait depuis 30 jours. */
export function backupDue(st: Settings, sessionCount: number, now = new Date()): boolean {
  if (sessionCount < 5) return false;
  if (!st.lastBackupAt) return true;
  return now.getTime() - new Date(st.lastBackupAt).getTime() > 30 * 24 * 3600 * 1000;
}

/** Exporte la sauvegarde (partage iOS) et retient la date. */
export async function backupNow(share: (name: string, content: string, mime: string) => Promise<void>): Promise<void> {
  await share(`home-trainer-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`, await exportAll(), 'application/json');
  await saveSettings({ ...(await getSettings()), lastBackupAt: new Date().toISOString() });
}

let settingsQueue: Promise<unknown> = Promise.resolve();

/**
 * Modifie les réglages à partir de leur valeur à jour. Les modifications passent l'une après l'autre :
 * deux champs changés rapidement ne s'écrasent pas.
 */
export function updateSettings(change: (current: Settings) => Partial<Settings>): Promise<Settings> {
  const run = settingsQueue.then(async () => {
    const cur = await getSettings();
    const next = { ...cur, ...change(cur) };
    await saveSettings(next);
    return next;
  });
  settingsQueue = run.catch(() => undefined);
  return run;
}

/** Coach IA : clé OpenRouter et modèle, gardés à part des réglages (jamais dans les sauvegardes exportées). */
export interface AiConfig { key: string; model: string }

export async function getAiConfig(): Promise<AiConfig | null> {
  return ((await (await db()).get('kv', 'ai')) as AiConfig | undefined) ?? null;
}

export async function saveAiConfig(c: AiConfig | null): Promise<void> {
  const d = await db();
  if (c) await d.put('kv', c, 'ai');
  else await d.delete('kv', 'ai');
}

/** Texte IA gardé en cache (analyse d'une séance, bilan d'une semaine, conversation). */
export async function getAiText<T>(id: string): Promise<T | null> {
  return ((await (await db()).get('kv', 'ai:' + id)) as T | undefined) ?? null;
}

export async function saveAiText<T>(id: string, v: T | null): Promise<void> {
  const d = await db();
  if (v == null) await d.delete('kv', 'ai:' + id);
  else await d.put('kv', v, 'ai:' + id);
}

/** Demandes IA envoyées aujourd'hui (repère pour la limite gratuite de 50 par jour). */
export async function aiCountToday(day: string, add = 0): Promise<number> {
  const d = await db();
  const cur = (await d.get('kv', 'ai-count')) as { day: string; n: number } | undefined;
  const n = (cur?.day === day ? cur.n : 0) + add;
  if (add) await d.put('kv', { day, n }, 'ai-count');
  return n;
}
