import { navigate } from '../app';
import { weeklyTotals } from '../core/stats';
import { isBluetoothAvailable, isSimulation } from '../io/ble';
import * as db from '../io/db';
import { fmtDay, fmtHM, fmtKm } from './format';
import { Icon } from './Icon';
import { shareFile } from '../io/files';
import { ActivityCard, Stat } from './kit';
import { useAsync } from './hooks';
import { activeRide, finishDraft } from './ride';
import { ConfirmButton } from './ConfirmButton';
import { useState } from 'preact/hooks';

let powerNotice: number | null = null;
/** Nombre de séances recalculées avec la courbe Elite à ce lancement (message affiché une fois). */
export function setPowerNotice(n: number): void { powerNotice = n; }

export function Home() {
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(powerNotice);
  const [data, reload] = useAsync(async () => ({ draft: await db.getDraft(), sessions: await db.listSessions(), settings: await db.getSettings() }));
  if (!data) return null;
  const { draft, sessions } = data;
  const last = sessions[0];
  const { week } = weeklyTotals(sessions, new Date());
  const riding = activeRide();

  const h = new Date().getHours();
  const hello = h < 5 || h >= 18 ? 'Bonsoir' : 'Bonjour';

  return (
    <div>
      <h1>{hello}</h1>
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
      ) : (
        <div class="card start">
          <div>
            <span class="card-title">Prêt à rouler ?</span>
            <div class="small muted">Séance libre, séance guidée ou route GPX.</div>
          </div>
          <button class="primary" onClick={() => navigate('/connexion')}><Icon name="bike" size={20} /> Démarrer</button>
        </div>
      )}

      <div class="card">
        <span class="card-title">Cette semaine</span>
        <div class="activity-stats">
          <Stat label="Séances" value={week.count} />
          <Stat label="Durée" value={fmtHM(week.durationS)} />
          <Stat label="Distance" value={fmtKm(week.distanceM, 1)} unit="km" />
        </div>
        <WeekBars sessions={sessions} />
      </div>

      {sessions.length > 0 && <h2>Activités récentes</h2>}
      {sessions.slice(0, 3).map((s) => <ActivityCard s={s} />)}
      {sessions.length > 3 && <a class="btn block" href="#/historique">Voir toutes les activités</a>}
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
