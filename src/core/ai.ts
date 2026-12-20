/** Coach IA : textes envoyés au modèle (profil, séances, semaine) et nettoyage des réponses. */
import { BIKE_TYPES } from './bikeBuild';
import { effortsOf } from './efforts';
import { dayKey, fitnessSeries, intensity } from './metrics';
import { extraDaily, type ExtraLoad } from './outdoor';
import { NEED_LABELS, goalCountdown, recommendBike, recommendRenfo, weekNeeds, weekPhase, type CoachInput } from './plan';
import { dailyLoads, sessionLoad } from './stats';
import { STRENGTH_SESSIONS, type StrengthLog } from './strength';
import type { Session } from './types';

/** Routeur d'OpenRouter qui choisit un modèle gratuit disponible. */
export const FREE_ROUTER = 'openrouter/free';

/** Seuls les modèles gratuits sont acceptés : jamais de dépense possible. */
export function isFreeModel(m: string): boolean {
  return m === FREE_ROUTER || /^[a-z0-9][\w.-]*\/[\w.-]+:free$/i.test(m.trim());
}

export interface ChatMessage { role: 'system' | 'user' | 'assistant'; content: string }

export const SYSTEM_PROMPT = [
  "Tu es le coach de cyclisme personnel d'un cycliste amateur de 35 ans qui s'entraîne surtout sur un home trainer Elite Novo Force (résistance par manette, niveaux 1 à 8, puissance estimée d'après la vitesse) et fait du renforcement au poids du corps.",
  'Objectif : progresser en général, mieux grimper et aller plus vite sur le plat.',
  "L'application a son propre plan (séances clé montée et plat, sortie longue, renfo) : il reste la référence. Tu l'expliques et tu le commentes ; si tu conseilles autre chose, dis pourquoi en une phrase.",
  'Réponds en français, tutoie, sois concret et bref (au plus 150 mots sauf demande contraire), sans titres ni tableaux.',
  "Appuie-toi sur les chiffres fournis ; n'invente aucune donnée. La puissance est une estimation, ne la juge pas au watt près.",
  "Tu n'es pas médecin : en cas de douleur, malaise ou symptôme inhabituel, conseille d'arrêter et de consulter.",
].join('\n');

const DAY = 86400000;
const fr = (x: number, d = 2) => x.toFixed(d).replace('.', ',');

function hm(s: number): string {
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

/** Une ligne par séance de home trainer. */
export function sessionLine(s: Session, ftp: number): string {
  const m = s.summary;
  const f = s.ftp ?? ftp;
  const parts = [
    dayKey(new Date(s.startedAt)),
    s.route ? `route « ${s.route.name} »` : s.workout ? `séance guidée « ${s.workout.name} »` : 'séance libre',
    hm(m.durationS),
    `${fr(m.distanceM / 1000, 1)} km`,
    `moy ${m.avgPower} W`,
  ];
  if (m.np != null) parts.push(`NP ${m.np} W (intensité ${fr(intensity(m.np, f))})`);
  parts.push(`charge ${sessionLoad(s, ftp)}`);
  if (m.avgHr != null) parts.push(`FC moy ${m.avgHr}${m.maxHr != null ? `, max ${m.maxHr}` : ''}`);
  if (s.feeling) parts.push(`ressenti ${s.feeling}/10`);
  if (s.comment?.trim()) parts.push(`note : « ${s.comment.trim().slice(0, 200)} »`);
  return parts.join(' · ');
}

function extraLine(e: ExtraLoad): string {
  return `${dayKey(new Date(e.startedAt))} · sortie dehors · ${hm(e.durationS)} · intensité ${fr(e.intensity)} · charge ${Math.round(e.load)}`;
}

function strengthLine(l: StrengthLog): string {
  return `${dayKey(new Date(l.startedAt))} · renfo « ${l.name} » niveau ${l.level} · ${hm(l.durationS)}${l.completed ? '' : ' (arrêté avant la fin)'}${l.feeling ? ` · ressenti ${l.feeling}/10` : ''}`;
}

/** Forme, fatigue et fraîcheur du jour. */
export function fitnessNow(i: CoachInput, now: Date): { ctl: number; atl: number; tsb: number } {
  const series = fitnessSeries(extraDaily(dailyLoads(i.sessions, i.ftp), i.outdoor), new Date(now.getTime() - 120 * DAY), now);
  const last = series[series.length - 1];
  return last ? { ctl: Math.round(last.ctl), atl: Math.round(last.atl), tsb: Math.round(last.tsb) } : { ctl: 0, atl: 0, tsb: 0 };
}

const DAY_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/** Profil, forme, plan de la semaine, conseil du jour et activités récentes. */
export function athleteContext(i: CoachInput, p: { hrMax: number; riderKg?: number }, now: Date, days = 14): string {
  const f = fitnessNow(i, now);
  const since = now.getTime() - days * DAY;
  const recent = (iso: string) => Date.parse(iso) >= since && Date.parse(iso) <= now.getTime();
  const lines = [
    ...i.sessions.filter((s) => recent(s.startedAt)).map((s) => [s.startedAt, sessionLine(s, i.ftp)] as const),
    ...i.outdoor.filter((e) => recent(e.startedAt)).map((e) => [e.startedAt, extraLine(e)] as const),
    ...i.strength.filter((l) => recent(l.startedAt)).map((l) => [l.startedAt, strengthLine(l)] as const),
  ].sort((a, b) => a[0].localeCompare(b[0])).map(([, l]) => '- ' + l);
  const bike = recommendBike(i, now);
  const renfo = recommendRenfo(i, now);
  const goal = goalCountdown(i, now);
  const needs = weekNeeds(i, now);
  const out = [
    `Aujourd'hui : ${DAY_NAMES[now.getDay()]} ${dayKey(now)}.`,
    `Profil : FTP ${i.ftp} W${p.riderKg ? ` (${fr(i.ftp / p.riderKg)} W/kg pour ${p.riderKg} kg)` : ''}, FC max ${p.hrMax}.`,
    `Jours d'entraînement : ${[...i.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => DAY_NAMES[d]).join(', ')}.`,
    `Forme (CTL) ${f.ctl}, fatigue (ATL) ${f.atl}, fraîcheur (TSB) ${f.tsb}.`,
    `Semaine : phase ${weekPhase(i, now)} ; ${needs.map((n) => `${NEED_LABELS[n.kind]} ${n.done ? 'faite' : 'à faire'}`).join(', ') || 'aucune séance prévue'}.`,
  ];
  if (goal) out.push(`Objectif : « ${goal.name} » dans ${goal.days} jours.`);
  if (i.form) out.push(`Forme ressentie ce matin : ${i.form === 'fatigue' ? 'fatigué' : i.form}.`);
  out.push(`Conseil de l'app aujourd'hui : ${bike.type ? `vélo « ${BIKE_TYPES[bike.type].name} »` : 'repos vélo'} (${bike.reason}) ; renfo « ${STRENGTH_SESSIONS.find((s) => s.id === renfo.sessionId)?.name ?? renfo.sessionId} » (${renfo.reason}).`);
  out.push(`Activités des ${days} derniers jours :`, ...(lines.length ? lines : ['- aucune']));
  return out.join('\n');
}

/** Détail d'une séance pour l'analyse après coup. */
export function sessionPrompt(s: Session, ftp: number, previous: Session | null): string {
  const out = ['Analyse cette séance en 4 à 6 phrases : ce qui est bien, ce qui coince, un conseil précis pour la prochaine fois.', '', 'Séance : ' + sessionLine(s, ftp)];
  const m = s.summary;
  const best = Object.entries(m.best).filter(([, v]) => v != null).map(([k, v]) => `${Number(k) >= 60 ? `${Number(k) / 60} min` : `${k} s`} ${v} W`);
  if (best.length) out.push('Meilleures puissances : ' + best.join(', ') + '.');
  if (m.avgCadence != null) out.push(`Cadence moyenne ${m.avgCadence} tr/min.`);
  const z = m.hrZonesS.reduce((a, b) => a + b, 0);
  if (z > 0) out.push('Temps en zones cardio Z1→Z5 : ' + m.hrZonesS.map((x) => `${Math.round((100 * x) / z)} %`).join(', ') + '.');
  const efforts = effortsOf(s);
  if (efforts.length) {
    out.push('Efforts (cible → réalisé, durée tenue) :');
    efforts.forEach((e, k) => out.push(`- effort ${k + 1} : ${e.targetW} W → ${e.avgW ?? '?'} W, ${e.heldPct} % du temps, ${e.status}${e.cadence != null ? `, cadence ${e.cadence}` : ''}`));
  }
  if (s.workout?.id === 'preset-ftp-ramp') out.push(`C'était le test de FTP en rampe (FTP = 75 % de la meilleure minute).`);
  if (previous) out.push('Fois précédente, même séance : ' + sessionLine(previous, ftp));
  return out.join('\n');
}

export const WEEK_PROMPT = 'Fais le bilan de mes 7 derniers jours en 5 à 8 phrases : volume et régularité, intensité, fatigue, puis 2 ou 3 priorités pour la semaine qui commence, en restant cohérent avec le plan de l\'app.';

/** Messages envoyés : consignes, contexte du jour, puis la conversation (les derniers échanges seulement). */
export function buildMessages(context: string, history: ChatMessage[], keep = 12): ChatMessage[] {
  return [
    { role: 'system', content: SYSTEM_PROMPT + '\n\nDonnées à jour :\n' + context },
    ...history.filter((m) => m.role !== 'system').slice(-keep),
  ];
}

/** Retire le raisonnement interne que certains modèles gratuits recopient dans la réponse. */
export function cleanAnswer(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*<\/think>/i, '').trim();
}

/** Lundi (AAAA-MM-JJ) de la semaine de `d`, clé du bilan hebdomadaire. */
export function weekKey(d: Date): string {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return dayKey(m);
}
