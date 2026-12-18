import { useEffect, useState } from 'preact/hooks';
import { getSensors, type SensorKind } from '../io/ble';
import { getDiag } from '../io/diag';
import { SensorRow } from './Connect';
import { Back } from './kit';

const KINDS: [SensorKind, string, string, string][] = [
  ['speed', 'Capteur de vitesse', 'gauge', 'Fais tourner la roue arrière pour le réveiller.'],
  ['hr', 'Ceinture cardio', 'heart', 'Humidifie les électrodes et mets la ceinture.'],
  ['cadence', 'Capteur de cadence', 'refresh', 'Pédale pour le réveiller.'],
];

const STATE: Record<string, string> = { deconnecte: 'Non connecté', connexion: 'Connexion…', connecte: 'Connecté', reconnexion: 'Reconnexion…' };

/** Ce que l'app reçoit réellement de chaque capteur, en direct. */
export function Diagnostic() {
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 1000);
    const off = getSensors().onState(() => tick((n) => n + 1));
    return () => { clearInterval(t); off(); };
  }, []);
  const diag = getDiag();
  const now = Date.now();
  return (
    <div>
      <Back href="#/connexion" label="Rouler" />
      <h1>Diagnostic Bluetooth</h1>
      <p class="small muted">Ce que l'app reçoit vraiment de chaque capteur, mis à jour chaque seconde. Les données sont gardées depuis l'ouverture de l'app.</p>
      {KINDS.map(([kind, title, icon, hint]) => {
        const v = diag?.view(kind, now);
        return (
          <div class="card">
            <SensorRow kind={kind} title={title} icon={icon} hint={hint} />
            {v && (
              <>
                <div class={'diag-hint' + (v.hint.startsWith('Le capteur répond normalement') ? ' ok' : '')}>{v.hint}</div>
                <div class="table-row small"><span style="flex:1" class="muted">État</span><span>{STATE[v.state]}</span></div>
                <div class="table-row small"><span style="flex:1" class="muted">Messages reçus</span><span class="num">{v.count}</span></div>
                <div class="table-row small"><span style="flex:1" class="muted">Par seconde (10 dernières s)</span><span class="num">{v.ratePerS.toFixed(1).replace('.', ',')}</span></div>
                <div class="table-row small"><span style="flex:1" class="muted">Dernier message</span><span class="num">{v.lastAgeS == null ? 'aucun' : `il y a ${v.lastAgeS} s`}</span></div>
                {v.decoded && <div class="table-row small"><span style="flex:1" class="muted">Contenu</span><span style="text-align:right">{v.decoded}</span></div>}
                {v.lastHex && <div class="table-row small"><span style="flex:1" class="muted">Octets bruts</span><code>{v.lastHex}</code></div>}
                {v.lastError && <div class="table-row small"><span style="flex:1" class="muted">Dernière erreur</span><span style="color:var(--bad);text-align:right">{v.lastError}</span></div>}
                {v.events.length > 0 && (
                  <details style="margin-top:6px">
                    <summary class="small" style="color:var(--accent)">Événements ({v.events.length})</summary>
                    {v.events.map((e) => (
                      <div class="table-row small"><span class="num muted" style="width:70px">{new Date(e.at).toLocaleTimeString('fr-FR')}</span><span style="flex:1">{e.text}</span></div>
                    ))}
                  </details>
                )}
              </>
            )}
          </div>
        );
      })}
      <p class="small muted">La force du signal Bluetooth n'est pas accessible depuis Bluefy. Un capteur absent de la liste de Bluefy n'envoie aucun signal : pile faible, capteur endormi, ou déjà connecté à un autre appareil.</p>
    </div>
  );
}
