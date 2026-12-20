/**
 * Coach : ce que la semaine doit contenir (séance clé montée, séance clé plat, sortie longue, renfo),
 * recommandation du jour selon les jours précédents, absences, calibration, bilan.
 */
import { BIKE_TYPES, categoryOfWorkoutId, type BikeType, type Category } from './bikeBuild';
import { freshness, hadHardEffort } from './coach';
import { dayKey, fitnessSeries } from './metrics';
import { extraDaily, strengthExtras, type ExtraLoad } from './outdoor';
import { dailyLoads, sessionLoad } from './stats';
import type { StrengthLog } from './strength';
import type { Session } from './types';

export interface Away { from: string; to: string }

export interface CoachInput {
  /** jours d'entraînement, 0 = dimanche … 6 = samedi */
  days: number[];
  start: Date;
  sessions: Session[];
  /** sorties dehors (charge estimée) */
  outdoor: ExtraLoad[];
  strength: StrengthLog[];
  ftp: number;
  /** périodes d'absence (dates AAAA-MM-JJ, bornes incluses) */
  away?: Away[];
  /** objectif daté (sortie, cyclosportive, col…) */
  goal?: Goal;
  /** forme du matin, pour aujourd'hui seulement */
  form?: DayForm;
}

export interface Goal { name: string; date: string }
export type DayForm = 'bien' | 'moyen' | 'fatigue';
export type WeekPhase = 'progression' | 'allegee' | 'affutage' | 'recuperation';

export type NeedKind = 'montee' | 'plat' | 'longue' | 'renfo';
export interface Need { kind: NeedKind; done: boolean; by?: string }

export const DEFAULT_DAYS = [2, 4, 6, 0];
export const NEED_LABELS: Record<NeedKind, string> = { montee: 'Séance clé montée', plat: 'Séance clé plat', longue: 'Sortie longue', renfo: 'Renforcement' };
export const MONTEE_TYPES: BikeType[] = ['seuil', 'force', 'sursous', 'vo2'];
export const PLAT_TYPES: BikeType[] = ['sweetspot', 'tempo-long', 'accel'];
const RENFO_ROTATION = ['renfo-gainage', 'renfo-jambes', 'renfo-dos', 'renfo-complet'];
const DAY = 86400000;

const mondayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const fromKey = (k: string) => new Date(`${k}T12:00:00`);

export function isAway(i: CoachInput, key: string): boolean {
  return (i.away ?? []).some((a) => a.from <= key && key <= a.to);
}

/** Jour d'entraînement prévu : dans les jours choisis, après l'activation, hors absence. */
function isTrainingDay(i: CoachInput, d: Date): boolean {
  const key = dayKey(d);
  const days = i.days.length ? i.days : DEFAULT_DAYS;
  return days.includes(d.getDay()) && key >= dayKey(i.start) && !isAway(i, key);
}

interface Act { at: string; key: string; cat: Category | 'renfo'; bike: boolean; label: string; type?: string }

/** Toutes les activités, classées : séances de l'app, sorties dehors, renfo. */
function activities(i: CoachInput): Act[] {
  const list: Act[] = [];
  for (const s of i.sessions) {
    const c = categoryOfWorkoutId(s.workout?.id);
    const cat: Category = (c == null || c === 'bonus') && s.summary.durationS >= 75 * 60 ? 'longue' : c ?? 'bonus';
    list.push({ at: s.startedAt, key: dayKey(new Date(s.startedAt)), cat, bike: true, label: s.workout?.name ?? s.route?.name ?? 'Séance libre', type: s.workout?.id });
  }
  for (const o of i.outdoor) {
    const cat: Category = o.durationS >= 90 * 60 ? 'longue' : o.intensity >= 0.85 ? 'montee' : 'bonus';
    list.push({ at: o.startedAt, key: dayKey(new Date(o.startedAt)), cat, bike: true, label: 'Sortie dehors' });
  }
  for (const l of i.strength) list.push({ at: l.startedAt, key: dayKey(new Date(l.startedAt)), cat: 'renfo', bike: false, label: l.name, type: l.sessionId });
  return list.sort((a, b) => a.at.localeCompare(b.at));
}

const lastOf = (acts: Act[], pred: (a: Act) => boolean) => Math.max(0, ...acts.filter(pred).map((a) => Date.parse(a.at)));

const weeksBetween = (a: Date, b: Date) => Math.round((mondayOf(b).getTime() - mondayOf(a).getTime()) / (7 * DAY));

/** Semaines entre celle de `now` et celle de l'objectif (0 = semaine de l'objectif), null sans objectif utile (passé ou à plus de 26 semaines). */
function goalWeeks(i: CoachInput, now: Date): number | null {
  if (!i.goal) return null;
  const k = weeksBetween(now, fromKey(i.goal.date));
  return k >= -1 && k <= 26 ? k : null;
}

/** Retour d'une absence de 7 jours ou plus, finie la semaine passée ou cette semaine avant aujourd'hui. */
function isReprise(i: CoachInput, now: Date): boolean {
  const monday = mondayOf(now);
  const from = dayKey(addDays(monday, -7)), to = dayKey(addDays(monday, 6));
  return (i.away ?? []).some((a) => a.to >= from && a.to <= to && a.to < dayKey(now)
    && Math.round((fromKey(a.to).getTime() - fromKey(a.from).getTime()) / DAY) + 1 >= 7);
}

/**
 * Type de semaine. Avec un objectif : affûtage la semaine de l'objectif, récupération la semaine d'après, et le cycle
 * (3 semaines de progression, 1 allégée) compté à rebours depuis l'objectif. Sinon cycle depuis l'activation.
 * Une reprise après une absence est allégée.
 */
export function weekPhase(i: CoachInput, now: Date): WeekPhase {
  const k = goalWeeks(i, now);
  if (k === 0) return 'affutage';
  if (k === -1) return 'recuperation';
  if (isReprise(i, now)) return 'allegee';
  if (k != null) return k % 4 === 0 ? 'allegee' : 'progression';
  return Math.max(0, weeksBetween(i.start, now)) % 4 === 3 ? 'allegee' : 'progression';
}

/** Semaine allégée (ou de récupération après l'objectif). */
export function isLightWeek(i: CoachInput, now: Date): boolean {
  const p = weekPhase(i, now);
  return p === 'allegee' || p === 'recuperation';
}

/** Compte à rebours jusqu'à l'objectif (jours), null s'il est passé ou trop lointain. */
export function goalCountdown(i: CoachInput, now: Date): { name: string; days: number } | null {
  if (!i.goal) return null;
  const days = Math.round((fromKey(i.goal.date).getTime() - fromKey(dayKey(now)).getTime()) / DAY);
  return days >= 0 && days <= 26 * 7 ? { name: i.goal.name, days } : null;
}

/** Ce que la semaine de `now` doit contenir, et ce qui est déjà fait (chaque activité remplit au plus un besoin). */
export function weekNeeds(i: CoachInput, now: Date): Need[] {
  const monday = mondayOf(now);
  const week = Array.from({ length: 7 }, (_, k) => addDays(monday, k));
  const available = week.filter((d) => isTrainingDay(i, d)).length;
  if (!available) return [];
  const acts = activities(i);
  const phase = weekPhase(i, now);
  let bike: NeedKind[];
  if (phase === 'affutage') {
    bike = ['montee'];
  } else if (phase === 'allegee' || phase === 'recuperation') {
    const before = monday.getTime();
    const lm = lastOf(acts, (a) => a.cat === 'montee' && Date.parse(a.at) < before), lp = lastOf(acts, (a) => a.cat === 'plat' && Date.parse(a.at) < before);
    bike = [lm <= lp ? 'montee' : 'plat'];
  } else {
    bike = ['montee', 'plat', 'longue'];
    for (const drop of ['longue', 'plat'] as NeedKind[]) if (bike.length > available) bike = bike.filter((k) => k !== drop);
  }
  const needs: Need[] = [...bike, ...(phase === 'affutage' ? [] : ['renfo' as NeedKind])].map((kind) => ({ kind, done: false }));
  const keys = new Set(week.map(dayKey));
  for (const a of acts) {
    if (!keys.has(a.key) || a.cat === 'bonus') continue;
    const n = needs.find((x) => !x.done && x.kind === a.cat);
    if (n) { n.done = true; n.by = a.label; }
  }
  return needs;
}

export type DayStatus = 'fait' | 'manque' | 'aujourdhui' | 'a-venir' | 'repos' | 'absent';
export interface DayView { date: string; planned: boolean; status: DayStatus; acts: string[] }

/** Les 7 jours de la semaine, avec ce qui a été fait. */
export function weekDays(i: CoachInput, now: Date): DayView[] {
  const acts = activities(i);
  const today = dayKey(now);
  return Array.from({ length: 7 }, (_, k) => {
    const d = addDays(mondayOf(now), k);
    const key = dayKey(d);
    const done = acts.filter((a) => a.key === key).map((a) => a.label);
    const planned = isTrainingDay(i, d);
    const status: DayStatus = done.length ? 'fait' : isAway(i, key) ? 'absent' : !planned ? 'repos' : key < today ? 'manque' : key === today ? 'aujourdhui' : 'a-venir';
    return { date: key, planned, status, acts: done };
  });
}

/** Calibration à faire : aucun test de FTP depuis 42 jours avant l'activation du coach. */
export function needsCalibration(i: CoachInput): boolean {
  const limit = i.start.getTime() - 42 * DAY;
  return !i.sessions.some((s) => s.workout?.id === 'preset-ftp-ramp' && Date.parse(s.startedAt) >= limit);
}

export type OptionStatus = 'conseille' | 'possible' | 'deconseille';
export interface BikeOption { type: BikeType; need?: NeedKind; status: OptionStatus; why?: string }
export interface BikeAdvice {
  /** séance conseillée, null = repos */
  type: BikeType | null;
  reason: string;
  options: BikeOption[];
  calibration: boolean;
  away: boolean;
  doneToday: boolean;
  light: boolean;
  /** forme moyenne : proposer une durée plus courte */
  shorter: boolean;
  /** durée conseillée (min), si le coach en impose une (affûtage) */
  minutes?: number;
}

/** Type le moins récemment fait parmi une liste. */
function leastRecent(acts: Act[], types: BikeType[]): BikeType {
  return [...types].sort((a, b) => lastOf(acts, (x) => x.type === `coach-${a}`) - lastOf(acts, (x) => x.type === `coach-${b}`))[0];
}

function typeFor(kind: NeedKind, acts: Act[]): BikeType {
  return kind === 'montee' ? leastRecent(acts, MONTEE_TYPES) : kind === 'plat' ? leastRecent(acts, PLAT_TYPES) : 'longue';
}

/** Dernier ressenti noté dans les 7 derniers jours. */
function lastFeeling(i: CoachInput, now: Date): number | null {
  const t = now.getTime();
  const list = [...i.sessions, ...i.strength]
    .filter((x) => x.feeling != null && Date.parse(x.startedAt) <= t && t - Date.parse(x.startedAt) < 7 * DAY)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return list[0]?.feeling ?? null;
}

const extrasOf = (i: CoachInput): ExtraLoad[] => [...i.outdoor, ...strengthExtras(i.strength)];

/** Séance de vélo conseillée aujourd'hui, et tout ce qui reste possible (avec la raison). */
export function recommendBike(i: CoachInput, now: Date): BikeAdvice {
  const key = dayKey(now);
  const acts = activities(i);
  const light = isLightWeek(i, now);
  const needs = weekNeeds(i, now);
  const remaining = needs.filter((n) => !n.done && n.kind !== 'renfo').map((n) => n.kind);
  const calibration = needsCalibration(i);
  const options: BikeOption[] = [
    ...(calibration ? [{ type: 'ramp' as BikeType, need: 'montee' as NeedKind, status: 'possible' as OptionStatus }] : []),
    ...remaining.map((k) => ({ type: typeFor(k, acts), need: k, status: 'possible' as OptionStatus })),
    { type: 'endurance', status: 'possible' },
    { type: 'recup', status: 'possible' },
  ];
  const set = (type: BikeType | null, reason: string, extra: Partial<BikeAdvice> = {}): BikeAdvice => {
    if (i.form === 'moyen' && type && type !== 'recup' && type !== 'ramp') reason = `Forme moyenne : prends une version plus courte. ${reason}`;
    for (const o of options) if (o.type === type && o.status === 'possible') o.status = 'conseille';
    return { type, reason, options, calibration, away: false, doneToday: false, light, shorter: i.form === 'moyen', ...extra };
  };
  const yesterday = acts.filter((a) => a.bike && a.key === dayKey(addDays(now, -1))).map((a) => a.label)[0];
  const prefix = yesterday ? `Hier : ${yesterday}. ` : '';

  if (isAway(i, key)) return set(null, 'Absence prévue : bonne pause, le plan reprend à ton retour.', { away: true });
  if (i.goal?.date === key) return set(null, `C'est le jour J : ${i.goal.name} ! Profite, tu es prêt.`);
  if (acts.some((a) => a.bike && a.key === key)) return set(null, 'Vélo fait aujourd\'hui, bravo. Récupère bien.', { doneToday: true });

  const extras = extrasOf(i);
  const tsb = freshness(i.sessions, i.ftp, now, extras);
  const tiredMorning = i.form === 'fatigue';
  const hard = hadHardEffort(i.sessions, i.ftp, now, extras) || tiredMorning;
  const feel = lastFeeling(i, now);
  const phase = weekPhase(i, now);
  const tired = tsb < -25;
  for (const o of options) {
    const key = o.need === 'montee' || o.need === 'plat' || o.type === 'ramp';
    if (tired && o.type !== 'recup') { o.status = 'deconseille'; o.why = 'beaucoup de fatigue accumulée'; }
    else if (key && hard) { o.status = 'deconseille'; o.why = tiredMorning ? 'tu te sens fatigué ce matin' : 'effort intense hier ou aujourd\'hui'; }
    else if (key && feel != null && feel >= 9) { o.status = 'deconseille'; o.why = `dernier ressenti ${feel}/10`; }
  }

  if (tired) return set(null, `Beaucoup de fatigue accumulée (fraîcheur ${Math.round(tsb)}) : repos, ou récupération très facile.`);
  if (tiredMorning && tsb < -15) return set(null, 'Fatigué ce matin, avec de la fatigue accumulée : repos aujourd\'hui, c\'est ce qui te fera progresser.');
  if (!isTrainingDay(i, now)) return set(null, `${prefix}Pas prévu aujourd'hui : repos conseillé. Tu peux quand même rouler si tu en as envie.`);
  if (calibration && !hard) return set('ramp', 'Calibration : ce test fixe ta FTP, et donc toutes les cibles des séances suivantes.');

  const weekendDay = now.getDay() === 6 || now.getDay() === 0;
  const daysLeft = Array.from({ length: 7 }, (_, k) => addDays(mondayOf(now), k)).filter((d) => dayKey(d) >= key && isTrainingDay(i, d)).length;
  const urgent = remaining.length >= daysLeft && remaining.length > 0;
  if (phase === 'affutage') {
    if (!remaining.length) return set(null, `${prefix}Affûtage : garde ta fraîcheur pour ${i.goal!.name}. Repos, ou 30 min de récupération.`);
    if (!hard) return set(typeFor('montee', acts), `${prefix}Affûtage avant ${i.goal!.name} : une séance clé courte pour garder du rythme, sans te fatiguer.`, { minutes: 45 });
  }
  if (!remaining.length) return set('endurance', `${prefix}Semaine vélo complète, bravo. En bonus : endurance facile, ou repos.`);
  if (hard || (feel != null && feel >= 9)) {
    const why = tiredMorning ? 'réveil fatigué' : hard ? 'effort intense récent' : `dernier ressenti ${feel}/10`;
    if (remaining.includes('longue') && (weekendDay || urgent)) return set('longue', `${prefix}Après un ${why} : sortie longue tranquille, sans forcer.`);
    return set('endurance', `${prefix}Après un ${why} : endurance facile, la séance clé attendra un jour plus frais.`);
  }
  if (urgent) {
    const k = (['montee', 'plat', 'longue'] as NeedKind[]).find((x) => remaining.includes(x))!;
    return set(typeFor(k, acts), `${prefix}Il reste ${remaining.length} séance${remaining.length > 1 ? 's' : ''} pour ${daysLeft} jour${daysLeft > 1 ? 's' : ''} : on fait la plus importante, ${NEED_LABELS[k].toLowerCase()}.`);
  }
  if (weekendDay && remaining.includes('longue')) return set('longue', `${prefix}Le week-end est idéal pour la sortie longue.`);
  const keys = remaining.filter((k) => k === 'montee' || k === 'plat');
  if (keys.length) {
    const k = keys[0]; // montée d'abord dans la semaine, puis plat
    const t = typeFor(k, acts);
    return set(t, `${prefix}${NEED_LABELS[k]} : ${BIKE_TYPES[t].what}`);
  }
  return set('endurance', `${prefix}La sortie longue est gardée pour le week-end : aujourd'hui, endurance facile.`);
}

export interface RenfoAdvice { sessionId: string; reason: string; doneToday: boolean; away: boolean }

/** Renfo conseillé aujourd'hui. */
export function recommendRenfo(i: CoachInput, now: Date): RenfoAdvice {
  const key = dayKey(now);
  const acts = activities(i);
  const away = isAway(i, key);
  const doneToday = acts.some((a) => a.cat === 'renfo' && a.key === key);
  const need = weekNeeds(i, now).find((n) => n.kind === 'renfo');
  if (freshness(i.sessions, i.ftp, now, extrasOf(i)) < -25) return { sessionId: 'renfo-mobilite', reason: 'Beaucoup de fatigue : mobilité douce seulement.', doneToday, away };
  if (i.form === 'fatigue') return { sessionId: 'renfo-mobilite', reason: 'Fatigué ce matin : mobilité douce seulement.', doneToday, away };
  if (weekPhase(i, now) === 'affutage') return { sessionId: 'renfo-mobilite', reason: 'Affûtage : pas de renfo cette semaine, un peu de mobilité si tu veux.', doneToday, away };
  if (!need || need.done) return { sessionId: 'renfo-mobilite', reason: need?.done ? 'Renfo de la semaine fait : mobilité en bonus si tu veux.' : 'Mobilité en bonus.', doneToday, away };
  if (isLightWeek(i, now)) return { sessionId: 'renfo-express', reason: 'Semaine allégée : un renfo court suffit.', doneToday, away };
  const id = [...RENFO_ROTATION].sort((a, b) => lastOf(acts, (x) => x.type === a) - lastOf(acts, (x) => x.type === b))[0];
  return { sessionId: id, reason: 'Le renfo de la semaine est à faire : tu peux l\'ajouter à ta séance de vélo.', doneToday, away };
}

export interface WeekReview { done: number; planned: number; load: number; ctlDelta: number; advice: string; light: boolean }

/** Bilan de la semaine précédente ; null si le plan n'avait pas commencé. */
export function weekReview(i: CoachInput, now: Date): WeekReview | null {
  const lastSunday = addDays(mondayOf(now), -1);
  if (dayKey(lastSunday) < dayKey(i.start)) return null;
  const needs = weekNeeds(i, lastSunday);
  const planned = needs.length, done = needs.filter((n) => n.done).length;
  const keys = new Set(Array.from({ length: 7 }, (_, k) => dayKey(addDays(mondayOf(lastSunday), k))));
  const inWeek = (iso: string) => keys.has(dayKey(new Date(iso)));
  const extras = extrasOf(i);
  const load = i.sessions.filter((s) => inWeek(s.startedAt)).reduce((a, s) => a + sessionLoad(s, i.ftp), 0)
    + extras.filter((e) => inWeek(e.startedAt)).reduce((a, e) => a + e.load, 0);
  const series = fitnessSeries(extraDaily(dailyLoads(i.sessions, i.ftp), extras), addDays(lastSunday, -7), lastSunday);
  const ctlDelta = series.length > 1 ? Math.round(series[series.length - 1].ctl - series[0].ctl) : 0;
  const light = isLightWeek(i, now);
  const advice = light
    ? 'Cette semaine est allégée : on récupère pour mieux progresser ensuite.'
    : done >= planned
      ? 'Tout le contenu de la semaine est fait, bravo. On continue la progression.'
      : done < planned / 2
        ? 'Semaine difficile à caser : l\'essentiel est la régularité. Commence par la séance clé conseillée.'
        : 'Bonne semaine. Ce qui n\'a pas été fait n\'est pas à rattraper : on repart sur la nouvelle semaine.';
  return { done, planned, load, ctlDelta, advice, light };
}

export interface PlannedDay {
  date: string;
  /** séance vélo prévue, null = repos (ou jour de l'objectif) */
  bike: BikeType | null;
  /** séance de renfo prévue ce jour-là */
  renfo: string | null;
  /** durée prévue du vélo (min) */
  minutes: number;
  goal?: boolean;
}

const PLAN_MINUTES: Partial<Record<BikeType, number>> = { ramp: 33, longue: 90, endurance: 45, recup: 30 };
/** Intensité supposée d'une séance prévue, pour simuler la fatigue des jours suivants. */
const PLAN_IF: Partial<Record<BikeType, number>> = { ramp: 0.85, longue: 0.7, endurance: 0.65, recup: 0.55 };

/**
 * Semaine à l'avance, d'aujourd'hui à dimanche : on simule chaque jour d'entraînement avec la recommandation du coach,
 * en supposant la séance faite, pour que le plan affiché soit celui que le coach conseillera.
 */
export function weekPreview(i: CoachInput, now: Date): PlannedDay[] {
  const out: PlannedDay[] = [];
  let sim: CoachInput = i;
  let renfoPlaced = false;
  const monday = mondayOf(now);
  for (let k = 0; k < 7; k++) {
    const d = addDays(monday, k);
    const key = dayKey(d);
    if (key < dayKey(now)) continue;
    const when = k === (now.getDay() + 6) % 7 ? now : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
    if (i.goal?.date === key) { out.push({ date: key, bike: null, renfo: null, minutes: 0, goal: true }); continue; }
    if (!isTrainingDay(sim, d)) continue;
    if (when !== now) sim = { ...sim, form: undefined };
    const r = recommendBike(sim, when);
    if (r.doneToday || r.away) continue;
    const bike = r.type;
    const minutes = bike ? r.minutes ?? PLAN_MINUTES[bike] ?? 60 : 0;
    const rr = recommendRenfo(sim, when);
    const renfoNeeded = weekNeeds(sim, when).some((n) => n.kind === 'renfo' && !n.done) && !rr.doneToday;
    const heavy = bike === 'ramp' || bike === 'longue' || (bike != null && BIKE_TYPES[bike].category === 'montee');
    const lastDay = !Array.from({ length: 6 - k }, (_, j) => addDays(d, j + 1)).some((x) => isTrainingDay(sim, x) && i.goal?.date !== dayKey(x));
    const renfo = renfoNeeded && !renfoPlaced && (!heavy || lastDay) ? rr.sessionId : null;
    out.push({ date: key, bike, renfo, minutes });
    // on suppose la journée faite pour la suite de la simulation
    const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).toISOString();
    const sessions = bike ? [...sim.sessions, {
      id: `plan-${key}`, startedAt: at, ftp: i.ftp, samples: [],
      summary: { durationS: minutes * 60, distanceM: 0, avgSpeed: 0, maxSpeed: 0, avgHr: null, maxHr: null, avgPower: 0, maxPower: 0,
        best: { '5': null, '60': null, '300': null, '1200': null }, hrZonesS: [0, 0, 0, 0, 0], np: Math.round((PLAN_IF[bike] ?? 0.88) * i.ftp) },
      workout: { id: bike === 'ramp' ? 'preset-ftp-ramp' : `coach-${bike}`, name: BIKE_TYPES[bike].name, ftp: i.ftp, steps: [], results: [] },
    } as Session] : sim.sessions;
    const strength = renfo ? [...sim.strength, { id: `plan-r-${key}`, sessionId: renfo, name: '', level: 1 as const, startedAt: at, durationS: 900, completed: true }] : sim.strength;
    if (renfo) renfoPlaced = true;
    sim = { ...sim, sessions, strength };
  }
  return out;
}
