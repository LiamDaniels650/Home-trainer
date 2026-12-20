import { AttemptsCard } from './AttemptsCard';
import { workoutAttempts } from '../core/review';
import { navigate } from '../app';
import type { Workout } from '../core/types';
import { KIND_LABELS, PRESETS, targetWatts, totalDuration } from '../core/workout';
import * as db from '../io/db';
import { ConfirmButton } from './ConfirmButton';
import { fmtDuration, fmtHM } from './format';
import { useAsync } from './hooks';
import { activeRide, setPendingWorkout } from './ride';
import { WorkoutProfile, pctColor } from './WorkoutProfile';
import { Back, Stat } from './kit';
import { Icon } from './Icon';
import { useState } from 'preact/hooks';
import { RouteSection } from './Routes';
import { StrengthSection } from './Strength';

export async function findWorkout(id: string): Promise<Workout | undefined> {
  return PRESETS.find((w) => w.id === id) ?? (await db.listWorkouts()).find((w) => w.id === id);
}

function Card({ w }: { w: Workout }) {
  const peak = Math.max(...w.steps.map((s) => s.pct));
  const work = w.steps.filter((s) => s.kind === 'work').length;
  return (
    <a class="card activity" href={'#/seances/' + encodeURIComponent(w.id)}>
      <div class="row"><span class="list-title">{w.name}</span><span class="muted small" style="white-space:nowrap">{fmtHM(totalDuration(w.steps))}</span></div>
      <div class="small muted" style="margin:2px 0 10px">{work > 1 ? `${work} efforts, ` : ''}jusqu'à {peak} % de ta FTP</div>
      <WorkoutProfile steps={w.steps} height={40} />
    </a>
  );
}

let lastView: 'guidees' | 'routes' | 'renfo' = 'guidees';

export function WorkoutList() {
  const [mine] = useAsync(() => db.listWorkouts());
  const [view, setView] = useState(lastView);
  const show = (v: typeof view) => { lastView = v; setView(v); };
  return (
    <div>
      <h1>Séances</h1>
      <div class="segmented" role="tablist">
        <button role="tab" aria-selected={view === 'guidees'} class={view === 'guidees' ? 'on' : ''} onClick={() => show('guidees')}>Vélo</button>
        <button role="tab" aria-selected={view === 'routes'} class={view === 'routes' ? 'on' : ''} onClick={() => show('routes')}>Routes</button>
        <button role="tab" aria-selected={view === 'renfo'} class={view === 'renfo' ? 'on' : ''} onClick={() => show('renfo')}>Renfo</button>
      </div>
      {view === 'guidees' ? (
        <>
          <p class="small muted">L'app affiche la puissance cible et la vitesse à tenir à ton niveau de manette.</p>
          <button class="primary block" onClick={() => navigate('/seances/nouvelle')}><Icon name="plus" size={18} /> Créer une séance</button>
          {!!mine?.length && <h2>Mes séances</h2>}
          {mine?.map((w) => <Card w={w} />)}
          <h2>Prêtes à l'emploi</h2>
          {PRESETS.map((w) => <Card w={w} />)}
        </>
      ) : view === 'routes' ? <RouteSection /> : <StrengthSection />}
    </div>
  );
}

export function WorkoutDetail({ id }: { id: string }) {
  const [data] = useAsync(async () => ({ w: await findWorkout(id), st: await db.getSettings(), sessions: await db.listSessions() }), [id]);
  if (!data) return null;
  const { w, st, sessions } = data;
  if (!w) return <div><Back href="#/seances" label="Séances" /><h1>Séance introuvable</h1></div>;
  return (
    <div>
      <Back href="#/seances" label="Séances" />
      <h1>{w.name}</h1>
      <div class="card">
        <div class="activity-stats" style="margin-bottom:12px">
          <Stat label="Durée" value={fmtHM(totalDuration(w.steps))} />
          <Stat label="Étapes" value={w.steps.length} />
          <Stat label="Ta FTP" value={st.ftp} unit="W" />
        </div>
        <WorkoutProfile steps={w.steps} height={70} />
      </div>
      <button class="primary block big-cta" disabled={!!activeRide()} onClick={() => { setPendingWorkout(w); navigate('/connexion'); }}>
        {activeRide() ? 'Une séance est déjà en cours' : 'Lancer cette séance'}
      </button>
      {w && <AttemptsCard kind="workout" attempts={workoutAttempts(w, sessions)} />}
      <h2>Étapes</h2>
      <div class="card">
        {w.steps.map((s) => (
          <div class="table-row">
            <span class="dot" style={`background:${pctColor(s.pct)}`} />
            <span style="flex:1">{KIND_LABELS[s.kind]}</span>
            <span class="num" style="width:56px;text-align:right">{fmtDuration(s.durationS)}</span>
            <span class="num" style="width:64px;text-align:right"><b>{targetWatts(s.pct, st.ftp)}</b> W</span>
            <span class="muted small" style="width:40px;text-align:right">{s.pct} %</span>
          </div>
        ))}
      </div>
      <div class={w.builtin ? '' : 'grid2'}>
        <button class="block" onClick={() => navigate('/seances/nouvelle?from=' + encodeURIComponent(w.id))}><Icon name="copy" size={18} /> {w.builtin ? 'Copier et modifier' : 'Dupliquer'}</button>
        {!w.builtin && <button class="block" onClick={() => navigate('/seances/modifier/' + encodeURIComponent(w.id))}><Icon name="pencil" size={18} /> Modifier</button>}
      </div>
      {!w.builtin && (
        <ConfirmButton class="block text-danger" confirmLabel="Appuie encore pour supprimer" onConfirm={async () => {
          await db.deleteWorkout(w.id);
          navigate('/seances');
        }}>Supprimer cette séance</ConfirmButton>
      )}
    </div>
  );
}
