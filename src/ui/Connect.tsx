import { useEffect, useState } from 'preact/hooks';
import { navigate } from '../app';
import { getSensors, type SensorKind } from '../io/ble';
import * as db from '../io/db';
import { keepAwake } from '../io/wakelock';
import { useAsync } from './hooks';
import { activeRide, pendingRoute, pendingWorkout, setPendingRoute, setPendingWorkout, startRide } from './ride';
import { unlockAudio } from '../io/audio';
import { calibrationStatus } from './Rolldown';
import { Icon } from './Icon';

const LABELS: Record<string, string> = { deconnecte: 'Non connecté', connexion: 'Connexion…', connecte: 'Connecté', reconnexion: 'Reconnexion…' };

function SensorRow({ kind, title, icon, hint }: { kind: SensorKind; title: string; icon: string; hint: string }) {
  const s = getSensors();
  const state = s.state(kind);
  const [err, setErr] = useState('');
  const drops = s.dropouts(kind);
  return (
    <div class="list-row">
      <span class={'avatar' + (state === 'connecte' ? ' on' : '')}><Icon name={icon} size={20} /></span>
      <div style="flex:1;min-width:0">
        <div class="list-title">{title}</div>
        <div class="small muted"><span class={'dot ' + state} />{LABELS[state]}{state !== 'deconnecte' && s.deviceName(kind) ? `, ${s.deviceName(kind)}` : ''}</div>
        {drops > 0 && <div class="small muted">{drops} coupure{drops > 1 ? 's' : ''}, reconnecté automatiquement</div>}
        {state === 'deconnecte' && <div class="small muted">{hint}</div>}
        {err && <div class="small" style="color:var(--bad)">{err}</div>}
      </div>
      {state === 'deconnecte' ? (
        <button class="mini" onClick={async () => {
          setErr('');
          try { await s.connect(kind); } catch (e) {
            const msg = (e as Error).message || String(e);
            if (!/cancel|annul/i.test(msg)) setErr(msg);
          }
        }}>Connecter</button>
      ) : (
        <button class="mini" onClick={() => s.disconnect(kind)}>Déconnecter</button>
      )}
    </div>
  );
}

export function Connect() {
  const [, force] = useState(0);
  useEffect(() => getSensors().onState(() => force((n) => n + 1)), []);
  const [draft] = useAsync(() => db.getDraft());
  const [settings] = useAsync(() => db.getSettings());
  const speedOk = getSensors().state('speed') !== 'deconnecte';
  const resuming = !!draft && !activeRide();
  const program = !activeRide() && !resuming ? (pendingRoute() ? { icon: 'route', kind: 'Route', name: pendingRoute()!.name } : pendingWorkout() ? { icon: 'target-arrow', kind: 'Séance guidée', name: pendingWorkout()!.name } : null) : null;

  return (
    <div>
      <h1>{activeRide() ? 'Séance en cours' : resuming ? 'Reprendre la séance' : 'Prêt à rouler'}</h1>
      {(pendingWorkout() || pendingRoute()) && resuming && (
        <div class="banner">Une séance précédente n'est pas terminée : elle sera reprise d'abord. Termine-la depuis l'accueil pour lancer ton nouveau choix.</div>
      )}

      {!activeRide() && !resuming && (
        <div class="card">
          <span class="card-title">Programme</span>
          {program ? (
            <div class="list-row">
              <span class="avatar"><Icon name={program.icon} size={20} /></span>
              <div style="flex:1;min-width:0"><div class="list-title">{program.name}</div><div class="small muted">{program.kind}</div></div>
              <button class="mini" onClick={() => { setPendingRoute(null); setPendingWorkout(null); force((n) => n + 1); }}>Retirer</button>
            </div>
          ) : (
            <div class="list-row">
              <span class="avatar"><Icon name="bike" size={20} /></span>
              <div style="flex:1"><div class="list-title">Séance libre</div><div class="small muted">Ou choisis une séance guidée ou une route</div></div>
              <a class="btn mini-link" href="#/seances">Choisir</a>
            </div>
          )}
        </div>
      )}

      <div class="card">
        <span class="card-title">Capteurs</span>
        <SensorRow kind="speed" title="Capteur de vitesse" icon="gauge" hint="Fais tourner la roue arrière pour le réveiller." />
        <SensorRow kind="hr" title="Ceinture cardio" icon="heart" hint="Facultative. Humidifie les électrodes." />
      </div>

      {settings && (
        <a class="card list-row link-row" href="#/etalonnage">
          <span class="avatar"><Icon name="adjustments" size={20} /></span>
          <div style="flex:1;min-width:0"><div class="list-title">Étalonnage</div><div class="small muted">{calibrationStatus(settings)}</div></div>
          <Icon name="chevron-right" size={20} class="muted" />
        </a>
      )}

      <button class="primary block big-cta" disabled={!speedOk || draft === undefined} onClick={async () => {
        unlockAudio();
        await keepAwake();
        if (!activeRide()) await startRide(resuming ? draft! : null);
        navigate('/seance');
      }}>{activeRide() ? 'Revenir à la séance' : resuming ? 'Reprendre la séance' : 'Commencer'}</button>
      {!speedOk && <p class="small muted" style="text-align:center">Connecte au moins le capteur de vitesse.</p>}
    </div>
  );
}
