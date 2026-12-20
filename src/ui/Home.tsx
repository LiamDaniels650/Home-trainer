import { navigate } from '../app';
import { weeklyTotals } from '../core/stats';
import { isBluetoothAvailable, isSimulation } from '../io/ble';
import * as db from '../io/db';
import { fmtDay, fmtHM, fmtKm, fmtNum } from './format';
import { Icon } from './Icon';
import { shareFile } from '../io/files';
import { ActivityCard, Stat } from './kit';
import { useAsync } from './hooks';
import { activeRide, finishDraft, setPendingWorkout } from './ride';
import { suggestWorkout, type Suggestion } from '../core/coach';
import { weekProgress, type WeekGoals } from '../core/goals';
import { PRESETS } from '../core/workout';
import { WorkoutProfile } from './WorkoutProfile';
import type { Session } from '../core/types';
import { ConfirmButton } from './ConfirmButton';
import { useState } from 'preact/hooks';
import { asTimed, outdoorExtras, strengthExtras, type ExtraLoad } from '../core/outdoor';
import { loadCoach, TodayCoachCard } from './Coach';
import { useOutdoorSync } from './outdoor';

let powerNotice: number | null = null;
/** Nombre de séances recalculées avec la courbe Elite à ce lancement (message affiché une fois). */
export function setPowerNotice(n: number): void { powerNotice = n; }

export function Home() {
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(powerNotice);
  const [data, reload] = useAsync(async () => ({ draft: await db.getDraft(), sessions: await db.listSessions(), outdoor: await db.listOutdoor(), strength: await db.listStrength(), settings: await db.getSettings(), coach: (await loadCoach()).input }));
  useOutdoorSync(reload);
  if (!data) return null;
  const { draft, sessions, outdoor, strength } = data;
  const extras = [...outdoorExtras(outdoor, data.settings.ftp, data.settings.hrMax), ...strengthExtras(strength)];
  const timed = [...sessions, ...outdoor.map(asTimed), ...strength.map((l) => ({ startedAt: l.startedAt, summary: { durationS: l.durationS, distanceM: 0 } }))];
  const last = sessions[0];
  const { week } = weeklyTotals(timed, new Date());
  const riding = activeRide();

  const h = new Date().getHours();
  const hello = h < 5 || h >= 18 ? 'Bonsoir' : 'Bonjour';

  return (
    <div>
      <h1 class="hello">{hello}</h1>
      {notice != null && (
        <div class="banner" role="button" onClick={() => { powerNotice = null; setNotice(null); }}>
          <b>Puissance plus précise</b>
          L'app utilise maintenant la courbe officielle d'Elite pour ton Novo Force.
          {notice > 0 && ` ${notice > 1 ? `Tes ${notice} séances ont été recalculées` : 'Ta séance a été recalculée'} : les puissances sont plus basses qu'avant, c'est normal.`}
          {' '}Vérifie ta <a href="#/parametres">FTP</a> et que le niveau par défaut correspond à ta manette.
          <div class="small muted" style="margin-top:6px">Touche pour fermer</div>
        </div>
      )}
      {db.backupDue(data.settings, sessions.length) && (
        <div class="banner">
          <b>Pense à sauvegarder</b>
          Tes activités ne sont que sur ce téléphone : si Bluefy est supprimé, elles le sont aussi.
          {data.settings.lastBackupAt ? ' Dernière sauvegarde il y a plus d\'un mois.' : ''}
          <button class="primary block" onClick={async () => { await db.backupNow(shareFile); reload(); }}><Icon name="download" size={18} /> Sauvegarder maintenant</button>
        </div>
      )}
      {!isBluetoothAvailable() && !isSimulation() && (
        <div class="banner">
          <b>Bluetooth indisponible</b>
          Ouvre cette page dans l'app Bluefy sur ton iPhone pour connecter tes capteurs.
        </div>
      )}

      {riding ? (
        <div class="card">
          <span class="card-title">Séance en cours</span>
          <button class="primary block" onClick={() => navigate('/seance')}>Revenir à la séance</button>
        </div>
      ) : draft ? (
        <div class="card">
          <span class="card-title">Séance non terminée</span>
          <div class="small muted">{fmtDay(draft.startedAt)}, {fmtHM(draft.samples.length)} enregistrées</div>
          <button class="primary block" onClick={() => navigate('/connexion')}>Reprendre</button>
          <div class="grid2" style="margin-top:0">
            <button class="block" onClick={async () => {
              try {
                const s = await finishDraft(draft);
                if (s) navigate('/historique/' + s.id); else reload();
              } catch (e) {
                setError("Échec de l'enregistrement : " + (e as Error).message);
              }
            }}>Enregistrer</button>
            <ConfirmButton class="block" confirmLabel="Confirmer" onConfirm={async () => { await db.clearDraft(); reload(); }}>Supprimer</ConfirmButton>
          </div>
          {error && <p class="small" style="color:var(--bad)">{error}</p>}
        </div>
      ) : data.coach ? null : (
        <div class="card start">
          <div>
            <span class="card-title">Prêt à rouler ?</span>
            <div class="small muted">Séance libre, séance guidée ou route GPX.</div>
          </div>
          <button class="primary" onClick={() => navigate('/connexion')}><Icon name="bike" size={20} /> Démarrer</button>
        </div>
      )}

      {!riding && !draft && (data.coach ? <TodayCoachCard input={data.coach} compact onChange={reload} /> : <TodayCard sessions={sessions} extras={extras} ftp={data.settings.ftp} />)}

      <div class="card">
        <span class="card-title">Cette semaine</span>
        <div class="activity-stats">
          <Stat label="Activités" value={week.count} />
          <Stat label="Durée" value={fmtHM(week.durationS)} />
          <Stat label="Distance" value={fmtKm(week.distanceM, 1)} unit="km" />
        </div>
        <WeekBars sessions={timed} />
        <GoalBars sessions={sessions} extras={extras} goals={data.settings.goals} ftp={data.settings.ftp} />
      </div>

      {sessions.length > 0 && <h2>Activités récentes</h2>}
      {sessions.slice(0, 3).map((s) => <ActivityCard s={s} />)}
      {sessions.length > 3 && <a class="btn block" href="#/historique">Voir toutes les activités</a>}
    </div>
  );
}

const LEVEL_LABEL: Record<Suggestion['level'], string> = { repos: 'Repos', facile: 'Facile', modere: 'Modéré', dur: 'Intense', test: 'Test' };

/** Séance du jour proposée d'après la fraîcheur et les dernières séances. */
function TodayCard({ sessions, extras, ftp }: { sessions: Session[]; extras: ExtraLoad[]; ftp: number }) {
  const s = suggestWorkout(sessions, ftp, new Date(), extras);
  const w = s.workoutId ? PRESETS.find((p) => p.id === s.workoutId) : undefined;
  return (
    <div class="card today">
      <div class="row"><span class="card-title" style="margin:0">Séance du jour</span><span class={'badge lvl-' + s.level}>{LEVEL_LABEL[s.level]}</span></div>
      <div class="activity-title" style="margin:8px 0 4px">{s.title}</div>
      <div class="small muted">{s.reason}</div>
      {w && (
        <>
          <div style="margin-top:10px"><WorkoutProfile steps={w.steps} height={34} /></div>
          <div class="grid2" style="margin-top:2px">
            <a class="btn block" href={'#/seances/' + w.id}>Voir</a>
            <button class="primary block" onClick={() => { setPendingWorkout(w); navigate('/connexion'); }}>Lancer</button>
          </div>
        </>
      )}
      <a class="small" style="display:block;margin-top:12px" href="#/coach">Activer ton coach : un plan de 4 jours par semaine, avec du renforcement</a>
    </div>
  );
}

/** Jauges des objectifs de la semaine. */
function GoalBars({ sessions, extras, goals, ftp }: { sessions: Session[]; extras: ExtraLoad[]; goals?: WeekGoals; ftp: number }) {
  if (!goals || !(goals.sessions || goals.hours || goals.load)) {
    return <a class="small" style="display:block;margin-top:12px" href="#/parametres">Fixer des objectifs pour la semaine</a>;
  }
  const p = weekProgress(sessions, new Date(), ftp, extras);
  const rows: [string, number, number, string][] = [];
  if (goals.sessions) rows.push(['Activités', p.count, goals.sessions, `${p.count} / ${goals.sessions}`]);
  if (goals.hours) rows.push(['Heures', p.hours, goals.hours, `${fmtNum(p.hours)} / ${fmtNum(goals.hours)} h`]);
  if (goals.load) rows.push(['Charge', p.load, goals.load, `${p.load} / ${goals.load}`]);
  return (
    <div style="margin-top:14px">
      {rows.map(([label, v, goal, text]) => {
        const done = v >= goal;
        return (
          <div class="goal">
            <div class="row small"><span>{label}</span><span class="num" style={done ? 'color:var(--ok);font-weight:700' : ''}>{text}{done ? ', atteint' : ''}</span></div>
            <div class="goal-track"><div class="goal-fill" style={`width:${Math.min(100, (100 * v) / goal)}%;${done ? 'background:var(--ok)' : ''}`} /></div>
          </div>
        );
      })}
    </div>
  );
}

/** Durée roulée chaque jour de la semaine en cours (lundi → dimanche). */
function WeekBars({ sessions }: { sessions: { startedAt: string; summary: { durationS: number } }[] }) {
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const days = Array.from({ length: 7 }, (_, i) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
  const secs = days.map((d) => sessions
    .filter((s) => { const t = new Date(s.startedAt); return t.getFullYear() === d.getFullYear() && t.getMonth() === d.getMonth() && t.getDate() === d.getDate(); })
    .reduce((a, s) => a + s.summary.durationS, 0));
  const max = Math.max(1800, ...secs);
  const today = (now.getDay() + 6) % 7;
  return (
    <div class="week-bars" aria-label="Durée par jour cette semaine">
      {secs.map((v, i) => (
        <div class={'wb' + (i === today ? ' today' : '')}>
          <div class="wb-track"><div class="wb-fill" style={`height:${v ? Math.max(8, (100 * v) / max) : 0}%`} /></div>
          <span>{['L', 'M', 'M', 'J', 'V', 'S', 'D'][i]}</span>
        </div>
      ))}
    </div>
  );
}
