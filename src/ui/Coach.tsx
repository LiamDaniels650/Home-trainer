import { useState } from 'preact/hooks';
import { navigate } from '../app';
import { outdoorExtras } from '../core/outdoor';
import { DEFAULT_DAYS, ROLE_LABELS, todayPlan, weekPlan, weekReview, type CoachInput, type DayPlan } from '../core/plan';
import { PRESETS } from '../core/workout';
import * as db from '../io/db';
import { useAsync } from './hooks';
import { Icon } from './Icon';
import { Back, Stat } from './kit';
import { setPendingWorkout, activeRide } from './ride';
import { useOutdoorSync } from './outdoor';

const DAY_NAMES = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export async function loadCoach(): Promise<{ settings: db.Settings; input: CoachInput | null }> {
  const [settings, sessions, outdoor, strength] = await Promise.all([db.getSettings(), db.listSessions(), db.listOutdoor(), db.listStrength()]);
  if (!settings.coachStart) return { settings, input: null };
  return {
    settings,
    input: { days: settings.coachDays ?? DEFAULT_DAYS, start: new Date(settings.coachStart), sessions, outdoor: outdoorExtras(outdoor, settings.ftp, settings.hrMax), strength, ftp: settings.ftp },
  };
}

/** Lance la séance prévue : vélo → connexion des capteurs, renfo → fiche de la séance. */
export function launch(d: DayPlan): void {
  if (d.strengthId) { navigate('/renfo/' + d.strengthId); return; }
  const w = PRESETS.find((p) => p.id === d.workoutId);
  if (w) { setPendingWorkout(w); navigate('/connexion'); }
}

const href = (d: DayPlan) => (d.strengthId ? '#/renfo/' + d.strengthId : d.workoutId ? '#/seances/' + d.workoutId : undefined);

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

/** Séance du jour du coach, pour l'écran Coach et l'accueil. */
export function TodayCoachCard({ input, compact }: { input: CoachInput; compact?: boolean }) {
  const t = todayPlan(input, new Date());
  const riding = !!activeRide();
  return (
    <div class="card today">
      <div class="row"><span class="card-title" style="margin:0">{compact ? 'Ton coach, aujourd\'hui' : 'Aujourd\'hui'}</span><span class={'badge lvl-' + (t.role === 'repos' || t.role === 'endurance' ? 'facile' : t.role === 'renfo' ? 'modere' : 'dur')}>{ROLE_LABELS[t.role]}</span></div>
      <div class="activity-title" style="margin:8px 0 4px">{t.status === 'fait' ? 'Fait, bravo !' : t.title}</div>
      <div class="small muted">
        {t.adapted ?? (t.status === 'fait' ? 'Séance du jour faite. Récupère bien.'
          : t.role === 'repos' ? 'Jour de repos : il fait partie de l\'entraînement. Un peu de mobilité si tu en as envie.'
            : t.role === 'qualite' ? 'La séance clé de la semaine pour progresser.'
              : t.role === 'renfo' ? 'Renforcement sans matériel : gainage, jambes, posture.'
                : t.role === 'longue' ? 'Sortie longue tranquille, ou une vraie sortie dehors si la météo le permet.'
                  : 'Endurance facile : tu dois pouvoir parler en pédalant.')}
      </div>
      {t.status !== 'fait' && (t.workoutId || t.strengthId) && (
        <div class={compact ? 'grid2' : ''} style="margin-top:4px">
          {compact && <a class="btn block" href="#/coach">Mon plan</a>}
          <button class="primary block" disabled={riding} onClick={() => launch(t)}>{t.strengthId ? 'Voir la séance' : 'Lancer'}</button>
        </div>
      )}
      {t.role === 'repos' && t.status !== 'fait' && (
        <div class={compact ? 'grid2' : ''} style="margin-top:4px">
          {compact && <a class="btn block" href="#/coach">Mon plan</a>}
          <a class="btn block" href="#/renfo/renfo-mobilite">Mobilité</a>
        </div>
      )}
      {compact && t.status === 'fait' && <a class="btn block" href="#/coach">Mon plan</a>}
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
          <span class="card-title">Progresser, semaine après semaine</span>
          <div class="small" style="line-height:1.5">
            Le coach prépare ta semaine : une séance de qualité, du renforcement sans matériel, de l'endurance et une sortie longue.
            Trois semaines de progression, puis une semaine plus légère pour assimiler. Chaque jour, il adapte la séance à ta
            fatigue, à tes sorties dehors et à ton ressenti, et il te dit pourquoi.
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
  const week = weekPlan(input, now);
  const review = now.getDay() === 1 || now.getDay() === 2 ? weekReview(input, now) : null;
  const done = week.days.filter((d) => d.role !== 'repos' && d.status === 'fait').length;
  const planned = week.days.filter((d) => d.role !== 'repos').length;

  return (
    <div>
      <Back href="#/" label="Accueil" />
      <h1>Ton coach</h1>
      {review && (
        <div class="card review">
          <span class="card-title">Bilan de la semaine dernière</span>
          <div class="activity-stats">
            <Stat label="Séances" value={`${review.done} / ${review.planned}`} />
            <Stat label="Charge" value={review.load} />
            <Stat label="Forme" value={(review.ctlDelta > 0 ? '+' : '') + review.ctlDelta} color={review.ctlDelta >= 0 ? 'var(--ok)' : 'var(--warn)'} />
          </div>
          <p class="small" style="margin:10px 0 0">{review.advice}</p>
        </div>
      )}
      <TodayCoachCard input={input} />
      <div class="row" style="align-items:baseline;margin-top:18px">
        <h2 style="margin:0">Cette semaine</h2>
        <span class="small muted">Semaine {(week.weekIndex % 4) + 1} / 4{week.light ? ', allégée' : ''} · {done}/{planned} faites</span>
      </div>
      <div class="card">
        {week.days.map((d) => {
          const date = new Date(`${d.date}T12:00:00`);
          const link = d.status !== 'fait' && d.role !== 'repos' ? href(d) : undefined;
          const body = (
            <>
              <span class={'day-dot ' + d.status} aria-hidden="true">{d.status === 'fait' ? <Icon name="check" size={14} stroke={3} /> : null}</span>
              <span style="width:84px" class={d.status === 'aujourdhui' ? 'strong' : ''}>{DAY_NAMES[date.getDay()]}</span>
              <span style="flex:1;min-width:0">
                <span class="small muted" style="display:block">{ROLE_LABELS[d.role]}{d.status === 'manque' ? ', manquée' : ''}</span>
                {d.role !== 'repos' || d.status === 'fait' ? d.title : ''}
              </span>
              {link && <Icon name="chevron-right" size={18} />}
            </>
          );
          return link ? <a class="table-row link-row" href={link}>{body}</a> : <div class="table-row">{body}</div>;
        })}
      </div>
      <p class="small muted">Une séance manquée n'est pas à rattraper : continue simplement le plan. Une sortie dehors compte comme séance de vélo.</p>
      <h2>Mes jours</h2>
      <div class="card">
        <DayPicker value={days ?? input.days} onChange={async (v) => { setDays(v); await db.updateSettings(() => ({ coachDays: v })); reload(); }} />
        <div class="small muted" style="margin-top:8px">{settings.coachDays?.length ?? 4} jours par semaine. Les séances se répartissent dans l'ordre : qualité, renforcement, endurance, sortie longue.</div>
      </div>
    </div>
  );
}
