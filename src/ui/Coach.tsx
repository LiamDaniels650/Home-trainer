import { useState } from 'preact/hooks';
import { navigate } from '../app';
import { BIKE_TYPES, DURATIONS, buildBikeWorkout, fmtMinutes, type BikeType } from '../core/bikeBuild';
import { stageOf } from '../core/progression';
import { outdoorExtras } from '../core/outdoor';
import { DEFAULT_DAYS, NEED_LABELS, goalCountdown, weekPreview, isLightWeek, weekPhase, recommendBike, recommendRenfo, weekDays, weekNeeds, weekReview, type Away, type BikeOption, type CoachInput, type DayForm } from '../core/plan';
import { STRENGTH_DURATIONS, STRENGTH_SESSIONS, suggestLevel } from '../core/strength';
import { dayKey } from '../core/metrics';
import * as db from '../io/db';
import { unlockSpeech } from '../io/speech';
import { keepAwake } from '../io/wakelock';
import { ConfirmButton } from './ConfirmButton';
import { useAsync } from './hooks';
import { Icon } from './Icon';
import { Back, Stat } from './kit';
import { setPendingWorkout, activeRide } from './ride';
import { useOutdoorSync } from './outdoor';
import { WorkoutProfile } from './WorkoutProfile';
import { AiChatLink, AiWeekCard } from './Ai';

const DAY_NAMES = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const STATUS_LABEL = { conseille: 'Conseillé', possible: 'Possible', deconseille: 'Déconseillé aujourd\'hui' } as const;
const STATUS_BADGE = { conseille: 'lvl-dur', possible: 'lvl-facile', deconseille: 'lvl-modere' } as const;

export async function loadCoach(): Promise<{ settings: db.Settings; input: CoachInput | null }> {
  const [settings, sessions, outdoor, strength] = await Promise.all([db.getSettings(), db.listSessions(), db.listOutdoor(), db.listStrength()]);
  if (!settings.coachStart) return { settings, input: null };
  return {
    settings,
    input: {
      days: settings.coachDays ?? DEFAULT_DAYS, start: new Date(settings.coachStart), sessions,
      outdoor: outdoorExtras(outdoor, settings.ftp, settings.hrMax), strength, ftp: settings.ftp, away: settings.coachAway ?? [],
      goal: settings.coachGoal, form: settings.dayForm?.day === dayKey(new Date()) ? settings.dayForm.value : undefined,
    },
  };
}

/** Durée proposée par défaut (la dernière choisie pour ce type, sinon une durée adaptée au type). */
function defaultMinutes(type: BikeType, shorter = false): number {
  let v = type === 'longue' ? 90 : type === 'endurance' ? 45 : type === 'recup' ? 30 : 60;
  try {
    const saved = Number(localStorage.getItem('coach-min-' + type));
    if (DURATIONS.includes(saved)) v = saved;
  } catch { /* stockage indisponible */ }
  return shorter ? DURATIONS[Math.max(0, DURATIONS.indexOf(v) - 1)] : v;
}

/** Palier de progression du type (séances clé seulement). */
const stageFor = (type: BikeType, input: CoachInput) => (BIKE_TYPES[type].intervals ? stageOf(type, input.sessions) : undefined);
function rememberMinutes(type: BikeType, m: number): void {
  try { localStorage.setItem('coach-min-' + type, String(m)); } catch { /* stockage indisponible */ }
}

/** Construit la séance vélo à la durée choisie et passe à la connexion des capteurs. */
export function launchBike(type: BikeType, minutes: number, light: boolean, stage?: number): void {
  rememberMinutes(type, minutes);
  setPendingWorkout(buildBikeWorkout(type, minutes, light, stage));
  navigate('/connexion');
}

/** Lance directement le lecteur de renfo, au niveau proposé et à la durée choisie. */
async function launchRenfo(id: string, level: number, minutes: number): Promise<void> {
  unlockSpeech();
  await keepAwake();
  navigate(`/renfo/${id}/go?n=${level}&min=${minutes}`);
}

function Chips({ values, value, onChange, label }: { values: number[]; value: number; onChange: (v: number) => void; label: string }) {
  return (
    <div class="segmented dur-chips" role="radiogroup" aria-label={label}>
      {values.map((m) => (
        <button role="radio" aria-checked={value === m} class={value === m ? 'on' : ''} onClick={() => onChange(m)}>{m < 60 ? m : fmtMinutes(m).replace(/ /g, '')}</button>
      ))}
    </div>
  );
}

/** Choix des jours d'entraînement (1 à 7). */
function DayPicker({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  return (
    <div class="day-picker" role="group" aria-label="Jours d'entraînement">
      {ORDER.map((d) => {
        const on = value.includes(d);
        return (
          <button aria-pressed={on} class={on ? 'on' : ''} onClick={() => {
            const next = on ? value.filter((x) => x !== d) : [...value, d];
            if (next.length) onChange(next);
          }}>{DAY_NAMES[d].slice(0, 3)}</button>
        );
      })}
    </div>
  );
}

/** Partie vélo : séance choisie (par défaut la conseillée), durée, aperçu, Lancer. */
function BikePart({ input, compact }: { input: CoachInput; compact?: boolean }) {
  const now = new Date();
  const r = recommendBike(input, now);
  const [chosen, setChosen] = useState<BikeType | null>(null);
  const type = chosen ?? r.type;
  const [min, setMin] = useState<Record<string, number>>({});
  const riding = !!activeRide();

  if (r.away) return <div class="coach-part"><PartHead icon="bike" title="Vélo" /><div class="activity-title">Bonne pause</div><div class="small muted">{r.reason}</div></div>;
  if (r.doneToday && !chosen) return <div class="coach-part"><PartHead icon="bike" title="Vélo" badge="Fait" /><div class="small muted">{r.reason}</div>{!compact && <OptionList options={r.options} onPick={setChosen} />}</div>;

  const minutes = type ? (min[type] ?? (type === r.type && r.minutes ? r.minutes : defaultMinutes(type, r.shorter))) : 0;
  const stage = type ? stageFor(type, input) : undefined;
  const w = type ? buildBikeWorkout(type, minutes, r.light, stage) : null;
  const work = w ? Math.round(w.steps.filter((x) => x.kind === 'work' && x.pct > 65 && x.pct !== 80).reduce((a, x) => a + x.durationS, 0) / 60) : 0;
  const opt = r.options.find((o) => o.type === type);
  return (
    <div class="coach-part">
      <PartHead icon="bike" title="Vélo" badge={type == null ? 'Repos' : chosen && chosen !== r.type ? 'Ton choix' : r.calibration && type === 'ramp' ? 'Calibration' : 'Conseillé'} />
      <div class="activity-title" style="margin:2px 0 4px">{type ? BIKE_TYPES[type].name : 'Repos conseillé'}</div>
      <div class="small muted">{chosen && chosen !== r.type ? (opt?.why ? `Déconseillé aujourd'hui : ${opt.why}. ` : '') + BIKE_TYPES[chosen].what : r.reason}</div>
      {type && w && (
        <>
          {type !== 'ramp' && <Chips label="Durée" values={DURATIONS} value={minutes} onChange={(v) => setMin({ ...min, [type]: v })} />}
          <div style="margin-top:8px"><WorkoutProfile steps={w.steps} height={34} /></div>
          {w.short && <div class="small" style="color:var(--warn);margin-top:4px">Format court : l'essentiel est gardé, l'effet est moindre.</div>}
          {stage != null && <div class="small muted" style="margin-top:4px">Palier {stage} / 8 · {work} min d'effort. Réussis tous les efforts pour monter d'un palier.</div>}
          <button class="primary block" style="margin-top:6px" disabled={riding} onClick={() => launchBike(type, minutes, r.light, stage)}><Icon name="player-play" size={18} /> Lancer {type === 'ramp' ? 'le test' : fmtMinutes(minutes)}</button>
        </>
      )}
      {compact
        ? <a class="small" style="display:block;margin-top:10px" href="#/coach">{type ? 'Autre séance' : 'Rouler quand même'}</a>
        : <OptionList options={r.options} current={type} onPick={setChosen} />}
    </div>
  );
}

function PartHead({ icon, title, badge }: { icon: string; title: string; badge?: string }) {
  return (
    <div class="row" style="margin-bottom:4px">
      <span class="card-title" style="margin:0;display:flex;gap:6px;align-items:center"><Icon name={icon} size={16} /> {title}</span>
      {badge && <span class={'badge ' + (badge === 'Fait' ? 'lvl-facile' : badge === 'Repos' ? 'lvl-repos' : 'lvl-dur')}>{badge}</span>}
    </div>
  );
}

/** Toutes les séances possibles aujourd'hui, avec leur statut. */
function OptionList({ options, current, onPick }: { options: BikeOption[]; current?: BikeType | null; onPick: (t: BikeType) => void }) {
  return (
    <div style="margin-top:12px">
      <div class="small muted" style="margin-bottom:4px">Autres séances possibles</div>
      {options.map((o) => (
        <button class={'option-row' + (current === o.type ? ' on' : '')} onClick={() => onPick(o.type)}>
          <span style="flex:1;min-width:0;text-align:left">
            <span style="display:block">{BIKE_TYPES[o.type].name}</span>
            <span class="small muted">{o.need ? NEED_LABELS[o.need] : 'Bonus'}{o.why ? ` · ${o.why}` : ''}</span>
          </span>
          <span class={'badge ' + STATUS_BADGE[o.status]}>{STATUS_LABEL[o.status]}</span>
        </button>
      ))}
    </div>
  );
}

/** Partie renfo : séance conseillée (ou choisie), durée, Lancer. */
function RenfoPart({ input, compact, primary }: { input: CoachInput; compact?: boolean; primary?: boolean }) {
  const r = recommendRenfo(input, new Date());
  const [chosen, setChosen] = useState<string | null>(null);
  const [minutes, setMinutes] = useState(15);
  const [open, setOpen] = useState(false);
  const id = chosen ?? r.sessionId;
  const s = STRENGTH_SESSIONS.find((x) => x.id === id)!;
  const level = suggestLevel(id, input.strength);
  if (r.away && !chosen) return <div class="coach-part"><PartHead icon="stretching" title="Renfo" /><div class="small muted">Bonne pause : rien de prévu pendant ton absence.</div></div>;
  return (
    <div class="coach-part">
      <PartHead icon="stretching" title="Renfo" badge={r.doneToday ? 'Fait' : chosen && chosen !== r.sessionId ? 'Ton choix' : 'Conseillé'} />
      <a class="activity-title" style="display:block;margin:2px 0 4px;color:inherit" href={`#/renfo/${id}?min=${minutes}`}>{s.name}</a>
      <div class="small muted">{r.doneToday && !chosen ? 'Renfo fait aujourd\'hui, bravo.' : chosen && chosen !== r.sessionId ? s.description : r.reason}</div>
      <Chips label="Durée du renfo" values={STRENGTH_DURATIONS} value={minutes} onChange={setMinutes} />
      <button class={(primary && !(r.doneToday && !chosen) ? 'primary ' : '') + 'block'} style="margin-top:6px" onClick={() => launchRenfo(id, level, minutes)}><Icon name="player-play" size={18} /> Lancer {minutes} min</button>
      {compact
        ? <a class="small" style="display:block;margin-top:10px" href="#/coach">Autre séance</a>
        : (
          <>
            <button class="link small" style="margin-top:10px" onClick={() => setOpen(!open)}>{open ? 'Masquer' : 'Autre séance'}</button>
            {open && STRENGTH_SESSIONS.map((x) => (
              <button class={'option-row' + (x.id === id ? ' on' : '')} onClick={() => { setChosen(x.id); setOpen(false); }}>
                <span style="flex:1;text-align:left"><span style="display:block">{x.name}</span><span class="small muted">{x.description}</span></span>
                {x.id === r.sessionId && <span class="badge lvl-dur">Conseillé</span>}
              </button>
            ))}
          </>
        )}
    </div>
  );
}

/** Carte du coach : vélo et renfo du jour, pour l'accueil (compacte) et l'écran Coach. */
const FORMS: [DayForm, string][] = [['bien', 'Bien'], ['moyen', 'Moyen'], ['fatigue', 'Fatigué']];

/** Forme du matin : une touche, modifiable, pour aujourd'hui. */
function MorningForm({ value, onChange }: { value?: DayForm; onChange: () => void }) {
  return (
    <div class="morning">
      <span class="small muted">{value ? 'Ta forme ce matin' : 'Comment tu te sens ce matin ?'}</span>
      <div class="segmented" role="radiogroup" aria-label="Forme du matin">
        {FORMS.map(([v, label]) => (
          <button role="radio" aria-checked={value === v} class={value === v ? 'on' : ''} onClick={async () => {
            await db.updateSettings(() => ({ dayForm: { day: dayKey(new Date()), value: v } }));
            onChange();
          }}>{label}</button>
        ))}
      </div>
    </div>
  );
}

/** Couleur du bandeau de la carte du jour : l'intensité de la séance conseillée, comme sur une borne de col. */
function bandOf(type: BikeType | null): string {
  if (type == null) return 'repos';
  if (type === 'recup') return 'recup';
  if (type === 'endurance' || type === 'longue') return 'endu';
  if (type === 'sweetspot' || type === 'tempo-long') return 'tempo';
  if (type === 'seuil' || type === 'force' || type === 'sursous') return 'seuil';
  return 'vo2';
}

export function TodayCoachCard({ input, compact, onChange }: { input: CoachInput; compact?: boolean; onChange: () => void }) {
  const now = new Date();
  const cd = goalCountdown(input, now);
  const rb = recommendBike(input, now);
  const bikeFree = rb.type == null || rb.doneToday || rb.away;
  return (
    <div class={'card today band-' + bandOf(rb.doneToday ? null : rb.type)}>
      <div class="borne-cap">
        <span class="cap-day">{(() => { const d = now.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); return d[0].toUpperCase() + d.slice(1); })()}</span>
        {cd ? <span class="cap-goal"><Icon name="flag" size={14} /> {cd.days === 0 ? `Jour J, ${cd.name}` : `J-${cd.days}, ${cd.name}`}</span>
          : compact ? <a href="#/coach">Mon plan</a> : null}
      </div>
      <MorningForm value={input.form} onChange={onChange} />
      <BikePart input={input} compact={compact} />
      <RenfoPart input={input} compact={compact} primary={bikeFree} />
      {compact && (
        <div class="today-foot">
          {cd && <a href="#/coach">Mon plan</a>}
          <a href="#/connexion">Séance libre ou route</a>
        </div>
      )}
    </div>
  );
}

/** Objectif daté : nom et date ; le coach organise les semaines jusqu'à ce jour. */
function GoalEditor({ goal, onChange }: { goal?: { name: string; date: string }; onChange: (g: { name: string; date: string } | undefined) => void }) {
  const [name, setName] = useState(goal?.name ?? '');
  const [date, setDate] = useState(goal?.date ?? '');
  const today = dayKey(new Date());
  return (
    <div class="card">
      <div class="small muted" style="margin-bottom:8px">Une cyclosportive, un col, une sortie entre amis… Le coach compte les semaines à rebours : progression, semaine allégée toutes les 4 semaines, affûtage la semaine de l'objectif, puis récupération.</div>
      <label for="goal-name">Nom</label>
      <input id="goal-name" value={name} placeholder="Ex. : mon premier col" onInput={(e) => setName(e.currentTarget.value)} />
      <label for="goal-date">Date</label>
      <input id="goal-date" type="date" min={today} value={date} onInput={(e) => setDate(e.currentTarget.value)} />
      <div class={goal ? 'grid2' : ''} style="margin-top:8px">
        <button class="primary block" disabled={!name.trim() || !date || (goal?.name === name.trim() && goal.date === date)} onClick={() => onChange({ name: name.trim(), date })}>Enregistrer</button>
        {goal && <ConfirmButton class="block" confirmLabel="Supprimer ?" onConfirm={() => { setName(''); setDate(''); onChange(undefined); }}>Supprimer</ConfirmButton>}
      </div>
    </div>
  );
}

const fmtDate = (k: string) => new Date(`${k}T12:00:00`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

/** « Je ne peux pas m'entraîner » : périodes d'absence. */
function AwayEditor({ away, onChange }: { away: Away[]; onChange: (a: Away[]) => void }) {
  const today = dayKey(new Date());
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const list = [...away].sort((a, b) => a.from.localeCompare(b.from));
  return (
    <div class="card">
      <div class="small muted" style="margin-bottom:8px">Vacances, déplacement, malade… Ces jours-là, rien n'est prévu ni compté comme manqué, et la semaine s'adapte aux jours qui restent.</div>
      <div class="grid2">
        <div><label for="away-from">Du</label><input id="away-from" type="date" value={from} onInput={(e) => { const v = (e.target as HTMLInputElement).value; setFrom(v); if (v > to) setTo(v); }} /></div>
        <div><label for="away-to">Au</label><input id="away-to" type="date" value={to} min={from} onInput={(e) => setTo((e.target as HTMLInputElement).value)} /></div>
      </div>
      <button class="block" style="margin-top:8px" disabled={!from || !to || to < from} onClick={() => onChange([...away, { from, to }])}><Icon name="plus" size={18} /> Ajouter cette période</button>
      {list.map((a) => (
        <div class={'table-row' + (a.to < today ? ' muted' : '')}>
          <span style="flex:1">{a.from === a.to ? fmtDate(a.from) : `Du ${fmtDate(a.from)} au ${fmtDate(a.to)}`}{a.to < today ? ' (passée)' : ''}</span>
          <ConfirmButton class="small" confirmLabel="Supprimer ?" onConfirm={() => onChange(away.filter((x) => x !== a))}>Supprimer</ConfirmButton>
        </div>
      ))}
    </div>
  );
}

export function Coach() {
  const [data, reload] = useAsync(loadCoach);
  const [days, setDays] = useState<number[] | null>(null);
  useOutdoorSync(reload);
  if (!data) return null;
  const { settings, input } = data;

  if (!input) {
    const chosen = days ?? DEFAULT_DAYS;
    return (
      <div>
        <Back href="#/" label="Accueil" />
        <h1>Ton coach</h1>
        <div class="card">
          <span class="card-title">Mieux grimper, aller plus vite sur le plat</span>
          <div class="small" style="line-height:1.5">
            Chaque semaine, le coach te demande quatre choses : une séance clé montée, une séance clé plat, une sortie longue et
            un renforcement. Chaque jour, il te conseille la plus utile d'après ce que tu as déjà fait, ta fatigue et ton
            ressenti, et tu choisis la durée au moment de lancer : on enlève des répétitions, jamais de l'intensité.
            La toute première séance est un test de FTP pour calibrer tes cibles.
          </div>
          <label>Tes jours d'entraînement</label>
          <DayPicker value={chosen} onChange={setDays} />
          <button class="primary block" onClick={async () => {
            const today = new Date();
            await db.updateSettings(() => ({ coachDays: chosen, coachStart: new Date(today.getFullYear(), today.getMonth(), today.getDate()).toISOString() }));
            reload();
          }}>Activer le coach</button>
        </div>
      </div>
    );
  }

  const now = new Date();
  const review = now.getDay() === 1 || now.getDay() === 2 ? weekReview(input, now) : null;
  const needs = weekNeeds(input, now);
  const week = weekDays(input, now);
  const preview = new Map(weekPreview(input, now).map((p) => [p.date, p]));
  const plannedMin = [...preview.values()].reduce((a, p) => a + p.minutes + (p.renfo ? 15 : 0), 0);
  const light = isLightWeek(input, now);
  const phase = weekPhase(input, now);
  const r = recommendBike(input, now);
  const saveAway = async (a: Away[]) => { await db.updateSettings(() => ({ coachAway: a })); reload(); };

  return (
    <div>
      <Back href="#/" label="Accueil" />
      <h1>Ton coach</h1>
      {r.calibration && (
        <div class="banner">
          <b>Première étape : la calibration</b>
          Le test de FTP en rampe fixe tes cibles pour toutes les séances. Ta FTP actuelle : {settings.ftp} W. À la fin du test,
          l'app te propose la nouvelle valeur. Il compte comme séance clé montée de la semaine.
        </div>
      )}
      {review && (
        <div class="card review">
          <span class="card-title">Bilan de la semaine dernière</span>
          <div class="activity-stats">
            <Stat label="Contenu" value={`${review.done} / ${review.planned}`} />
            <Stat label="Charge" value={review.load} />
            <Stat label="Forme" value={(review.ctlDelta > 0 ? '+' : '') + review.ctlDelta} color={review.ctlDelta >= 0 ? 'var(--ok)' : 'var(--warn)'} />
          </div>
          <p class="small" style="margin:10px 0 0">{review.advice}</p>
        </div>
      )}
      <TodayCoachCard input={input} onChange={reload} />
      <AiChatLink />
      <AiWeekCard />

      <div class="row" style="align-items:baseline;margin-top:18px">
        <h2 style="margin:0">Cette semaine</h2>
        <span class="small muted">{phase === 'affutage' ? 'Affûtage · ' : phase === 'recuperation' ? 'Récupération · ' : light ? 'Semaine allégée · ' : ''}{needs.filter((n) => n.done).length}/{needs.length} fait</span>
      </div>
      <div class="card">
        {needs.length === 0 && <div class="small muted">Absent toute la semaine : bonne pause.</div>}
        {needs.map((n) => (
          <div class="table-row">
            <span class={'day-dot ' + (n.done ? 'fait' : 'a-venir')} aria-hidden="true">{n.done ? <Icon name="check" size={14} stroke={3} /> : null}</span>
            <span style="flex:1">{NEED_LABELS[n.kind]}</span>
            <span class="small muted">{n.done ? n.by : 'à faire'}</span>
          </div>
        ))}
      </div>
      <div class="card">
        {week.map((d) => {
          const date = new Date(`${d.date}T12:00:00`);
          return (
            <div class="table-row">
              <span class={'day-dot ' + d.status} aria-hidden="true">{d.status === 'fait' ? <Icon name="check" size={14} stroke={3} /> : null}</span>
              <span style="width:84px" class={d.status === 'aujourdhui' ? 'strong' : ''}>{DAY_NAMES[date.getDay()]}</span>
              <span style="flex:1;min-width:0" class="small">
                {d.date === input.goal?.date ? <b>{input.goal.name} </b> : null}
                {d.acts.length ? d.acts.join(' + ')
                  : preview.get(d.date)?.bike || preview.get(d.date)?.renfo ? (() => {
                    const p = preview.get(d.date)!;
                    const rf = p.renfo ? STRENGTH_SESSIONS.find((x) => x.id === p.renfo)?.name : null;
                    return <span class="planned">{p.bike && <>{BIKE_TYPES[p.bike].name} <span class="muted">{fmtMinutes(p.minutes)}</span></>}{p.bike && rf ? ' + ' : ''}{rf && <span class="muted">{rf}</span>}</span>;
                  })()
                  : <span class="muted">{d.status === 'absent' ? 'Absent' : d.status === 'manque' ? 'Pas d\'activité' : d.status === 'repos' ? 'Repos' : d.status === 'aujourdhui' ? 'Aujourd\'hui' : 'Entraînement'}</span>}
              </span>
            </div>
          );
        })}
      </div>
      {plannedMin > 0 && <p class="small" style="margin:-4px 0 6px">Encore prévu cette semaine : <b>{fmtMinutes(plannedMin)}</b>. Le plan se recalcule chaque jour d'après ce que tu as fait.</p>}
      <p class="small muted">Rien n'est à rattraper : le coach regarde ce qui reste dans la semaine et te conseille la séance la plus utile. Une sortie dehors compte aussi.</p>

      <h2>Mes jours</h2>
      <div class="card">
        <DayPicker value={days ?? input.days} onChange={async (v) => { setDays(v); await db.updateSettings(() => ({ coachDays: v })); reload(); }} />
        <div class="small muted" style="margin-top:8px">{(days ?? input.days).length} jours par semaine. Avec moins de 3 jours, la sortie longue puis la séance clé plat sont retirées.</div>
      </div>

      <h2>Mon objectif</h2>
      <GoalEditor goal={settings.coachGoal} onChange={async (g) => { await db.updateSettings(() => ({ coachGoal: g })); reload(); }} />

      <h2>Je ne peux pas m'entraîner</h2>
      <AwayEditor away={settings.coachAway ?? []} onChange={saveAway} />
    </div>
  );
}
