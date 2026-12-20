import { useEffect, useState } from 'preact/hooks';
import * as db from '../io/db';
import { shareFile } from '../io/files';
import { canReadActivities, isStravaConnected, stravaAuthUrl } from '../io/strava';
import { syncOutdoor } from '../io/outdoorSync';
import { estimatePower } from '../core/power';
import { useAsync } from './hooks';
import { calibrationStatus } from './Rolldown';
import { Back } from './kit';
import { Icon } from './Icon';
import { offlineStatus, onOfflineStatus } from '../io/offline';
import { isSpeechAvailable, speak, unlockSpeech } from '../io/speech';
import { stepPhrase } from '../core/announce';
import { personalRecords } from '../core/stats';
import { suggestFtp } from '../core/workout';
import { ConfirmButton } from './ConfirmButton';
import { AiSettings } from './Ai';

function OfflineLine() {
  const [, force] = useState(0);
  useEffect(() => onOfflineStatus(() => force((n) => n + 1)), []);
  const { status, detail } = offlineStatus();
  const text: Record<string, string> = {
    actif: "Disponible : l'app s'ouvre même sans internet. Elle se met à jour toute seule quand le réseau est là.",
    installation: 'Mise en place du mode hors ligne…',
    'non-pris-en-charge': "Non pris en charge par ce navigateur : l'app a besoin d'internet pour s'ouvrir.",
    erreur: `Le mode hors ligne n'a pas pu s'activer${detail ? ` (${detail})` : ''}. L'app a besoin d'internet pour s'ouvrir.`,
    developpement: 'Inactif en mode développement.',
  };
  return (
    <div class="list-row" style="padding:0">
      <span class={'avatar' + (status === 'actif' ? ' on' : '')}><Icon name={status === 'actif' ? 'check' : 'info-circle'} size={18} /></span>
      <div class="small" style="flex:1">{text[status]}</div>
    </div>
  );
}

export function redirectUri(): string {
  return location.origin + location.pathname;
}

export function SettingsScreen({ notice }: { notice?: string }) {
  const [loaded, reload] = useAsync(() => db.getSettings());
  const [sessions] = useAsync(() => db.listSessions());
  const [msg, setMsg] = useState(notice ?? '');
  if (!loaded) return null;
  const s = loaded;
  /** Enregistre à partir des réglages à jour (jamais de la copie affichée) : deux champs modifiés vite ne s'écrasent pas. */
  const save = async (patch: Partial<db.Settings> | ((cur: db.Settings) => Partial<db.Settings>)) => {
    await db.updateSettings((cur) => (typeof patch === 'function' ? patch(cur) : patch));
    reload();
  };
  /** Valeur saisie si elle est dans les limites ; sinon l'ancienne valeur est remise à l'écran. */
  const num = (el: HTMLInputElement, min: number, max: number, fallback: number) => {
    const n = Number(el.value.replace(',', '.'));
    if (Number.isFinite(n) && n >= min && n <= max) return n;
    el.value = String(fallback).replace('.', ',');
    setMsg(`Valeur refusée : elle doit être comprise entre ${min} et ${max}.`);
    return fallback;
  };
  const ftpHint = suggestFtp(personalRecords(sessions ?? [])['1200']?.watts ?? null);
  const connected = isStravaConnected(s);

  return (
    <div>
      <Back href="#/progression" label="Profil" />
      <h1>Réglages</h1>
      {msg && <div class="banner small" onClick={() => setMsg('')}>{msg}</div>}

      <h2>Vélo et home trainer</h2>
      <div class="card">
        <label>Circonférence de la roue arrière (mm)</label>
        <input inputMode="numeric" key={'f1-' + String(s.circumferenceMm)} defaultValue={s.circumferenceMm} onChange={(e) => save({ circumferenceMm: num(e.currentTarget, 1000, 3000, s.circumferenceMm) })} />
        <div class="small muted" style="margin-top:6px">Repères : 2096 mm pour un pneu 700×23c, 2105 pour 25c, 2136 pour 28c, 2155 pour 32c. Le plus précis : marque le pneu, fais un tour de roue au sol et mesure.</div>

        <label>Niveau de résistance par défaut (manette)</label>
        <select value={s.defaultLevel} onChange={(e) => save({ defaultLevel: Number(e.currentTarget.value) })}>
          {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => <option value={n}>Niveau {n}</option>)}
        </select>

        <label>Calibration de la puissance (×)</label>
        <input inputMode="decimal" key={'f2-' + String(String(s.calib).replace('.', ','))} defaultValue={String(s.calib).replace('.', ',')} onChange={(e) => save({ calib: num(e.currentTarget, 0.5, 1.5, s.calib) })} />
        <div class="small muted" style="margin-top:6px">Exemple au niveau {s.defaultLevel} à 30 km/h : {estimatePower(30, s.defaultLevel, s.calib)} W estimés. Courbe officielle Elite pour le Novo Force. Laisse 1 si tu n'as pas de capteur de puissance pour comparer : garde surtout la même pression de pneu et le même serrage du rouleau d'une séance à l'autre.</div>

        <label class="check-row">
          <input type="checkbox" style="width:22px;height:22px" checked={s.autoPause} onChange={(e) => save({ autoPause: e.currentTarget.checked })} />
          Pause automatique quand la roue s'arrête
        </label>
      </div>

      <h2>Annonces vocales</h2>
      <div class="card">
        {!isSpeechAvailable() && <div class="small" style="color:var(--warn)">La voix n'est pas disponible dans ce navigateur.</div>}
        <label class="check-row" style="margin-top:0">
          <input type="checkbox" checked={s.voiceOn ?? true} onChange={(e) => { const v = e.currentTarget.checked; save({ voiceOn: v }); }} />
          Annoncer les étapes, les conseils de manette et les incidents
        </label>
        <label>Point régulier (temps, distance, puissance, cardio)</label>
        <select value={String(s.voiceEveryMin ?? 10)} onChange={(e) => { const v = Number(e.currentTarget.value); save({ voiceEveryMin: v }); }}>
          {[0, 5, 10, 15, 20, 30].map((m) => <option value={String(m)}>{m ? `Toutes les ${m} minutes` : 'Jamais'}</option>)}
        </select>
        <button class="block" onClick={() => { unlockSpeech(); speak(stepPhrase({ durationS: 180, kind: 'work', pct: 100 }, s.ftp, 0) + ' Pente de 6 pour cent. Passe au niveau 5.'); }}>
          <Icon name="player-play" size={18} /> Tester la voix
        </button>
        <div class="small muted" style="margin-top:8px">Monte le son de l'iPhone et vérifie que le mode silencieux est désactivé.</div>
      </div>

      <h2>Objectifs de la semaine</h2>
      <div class="card">
        <div class="small muted">Laisse 0 pour ne pas fixer d'objectif. Ils s'affichent sur l'accueil.</div>
        <div class="grid2" style="grid-template-columns:1fr 1fr 1fr">
          <div><label>Séances</label><input inputMode="numeric" key={'f3-' + String(s.goals?.sessions ?? 0)} defaultValue={s.goals?.sessions ?? 0} onChange={(e) => { const v = Math.round(num(e.currentTarget, 0, 14, s.goals?.sessions ?? 0)); save((c) => ({ goals: { ...c.goals, sessions: v } })); }} /></div>
          <div><label>Heures</label><input inputMode="decimal" key={'f4-' + String(String(s.goals?.hours ?? 0).replace('.', ','))} defaultValue={String(s.goals?.hours ?? 0).replace('.', ',')} onChange={(e) => { const v = num(e.currentTarget, 0, 30, s.goals?.hours ?? 0); save((c) => ({ goals: { ...c.goals, hours: v } })); }} /></div>
          <div><label>Charge</label><input inputMode="numeric" key={'f5-' + String(s.goals?.load ?? 0)} defaultValue={s.goals?.load ?? 0} onChange={(e) => { const v = Math.round(num(e.currentTarget, 0, 1500, s.goals?.load ?? 0)); save((c) => ({ goals: { ...c.goals, load: v } })); }} /></div>
        </div>
        <div class="small muted" style="margin-top:8px">Repère pour la charge : 100 = une heure à fond sur ta FTP ; 250 à 400 par semaine pour un entraînement régulier.</div>
      </div>

      <h2>Toi</h2>
      <div class="card">
        <label>Ton poids, sans le vélo (kg)</label>
        <input inputMode="decimal" key={'f7-' + String(s.riderKg ?? '')} defaultValue={s.riderKg ? String(s.riderKg).replace('.', ',') : ''} placeholder="Ex. : 72" onChange={(e) => {
          if (!e.currentTarget.value.trim()) { save({ riderKg: undefined }); return; }
          save({ riderKg: num(e.currentTarget, 30, 200, s.riderKg ?? 70) });
        }} />
        <div class="small muted" style="margin-top:6px">Sert à calculer tes watts par kilo, le chiffre qui compte en montée (Profil).</div>
      </div>

      <h2>Routes</h2>
      <div class="card">
        <label>Poids total : toi + vélo (kg)</label>
        <input inputMode="decimal" key={'f6-' + String(String(s.massKg).replace('.', ','))} defaultValue={String(s.massKg).replace('.', ',')} onChange={(e) => save({ massKg: num(e.currentTarget, 30, 200, s.massKg) })} />
        <div class="small muted" style="margin-top:6px">Sert à calculer ta vitesse sur une route : plus tu es lourd, plus les montées sont lentes.</div>
      </div>

      <h2>Étalonnage</h2>
      <div class="card">
        <div class="small">{calibrationStatus(s)}</div>
        <a class="btn block" href="#/etalonnage"><Icon name="adjustments" size={18} /> Faire un test de roue libre</a>
        <div class="small muted" style="margin-top:8px">2 minutes en début de séance : l'app mesure si ton rouleau ou ton pneu freine plus ou moins que d'habitude, et corrige la puissance.</div>
      </div>

      <h2>Cardio</h2>
      <div class="card">
        <label>Fréquence cardiaque max (bpm)</label>
        <input inputMode="numeric" key={'f7-' + String(s.hrMax)} defaultValue={s.hrMax} onChange={(e) => save({ hrMax: num(e.currentTarget, 120, 230, s.hrMax) })} />
        <div class="small muted" style="margin-top:6px">Sert à calculer les zones (60 / 70 / 80 / 90 % de la FC max).</div>
      </div>

      <h2>Séances guidées</h2>
      <div class="card">
        <label>FTP : puissance au seuil (W)</label>
        <input inputMode="numeric" key={'f8-' + String(s.ftp)} defaultValue={s.ftp} onChange={(e) => save({ ftp: Math.round(num(e.currentTarget, 50, 600, s.ftp)) })} />
        <div class="small muted" style="margin-top:6px">
          Les cibles des séances sont en % de cette valeur (puissance estimée).
          {ftpHint ? <> Suggestion : <b>{ftpHint} W</b> (95 % de ton record sur 20 min). {ftpHint !== s.ftp && <a href="#/parametres" onClick={(e) => { e.preventDefault(); save({ ftp: ftpHint }); }}>Utiliser</a>}</>
            : ' Fais un effort de 20 min à fond : l\'app te proposera une valeur.'}
        </div>
      </div>

      <h2>Strava</h2>
      <div class="card">
        {connected ? (
          <>
            <div class="list-row" style="padding-top:0"><span class="avatar on"><Icon name="check" size={18} /></span><span class="list-title">Connecté{s.strava?.athleteName ? ` en tant que ${s.strava.athleteName}` : ''}</span></div>
            <label class="check-row">
              <input type="checkbox" checked={!!s.stravaAuto} onChange={(e) => { const v = e.currentTarget.checked; save({ stravaAuto: v }); }} />
              Envoyer chaque séance sur Strava quand je valide le résumé
            </label>
            <OutdoorImport s={s} />
            <ConfirmButton class="block" confirmLabel="Confirmer la déconnexion" onConfirm={async () => { await db.clearOutdoor(); await db.setOutdoorSyncAt(0); await save((c) => ({ strava: { clientId: c.strava?.clientId ?? '', clientSecret: c.strava?.clientSecret ?? '' } })); }}>Déconnecter</ConfirmButton>
          </>
        ) : (
          <>
            <ol class="small" style="padding-left:18px;line-height:1.5;margin-top:0">
              <li>Sur strava.com (connecté), ouvre <b>strava.com/settings/api</b>.</li>
              <li>Crée une application : nom « Home Trainer », catégorie « Training », site web <code>{location.origin}</code> et <b>Authorization Callback Domain</b> : <code>{location.hostname}</code>.</li>
              <li>Copie le <b>Client ID</b> et le <b>Client Secret</b> ci-dessous.</li>
              <li>Touche « Connecter à Strava » et autorise l'importation d'activités et la lecture de tes activités (pour tes sorties dehors).</li>
            </ol>
            <label>Client ID</label>
            <input inputMode="numeric" key={'f9-' + String(s.strava?.clientId ?? '')} defaultValue={s.strava?.clientId ?? ''} onChange={(e) => { const v = e.currentTarget.value.trim(); save((c) => ({ strava: { ...c.strava, clientId: v, clientSecret: c.strava?.clientSecret ?? '' } })); }} />
            <label>Client Secret</label>
            <input type="password" key={'f10-' + String(s.strava?.clientSecret ?? '')} defaultValue={s.strava?.clientSecret ?? ''} onChange={(e) => { const v = e.currentTarget.value.trim(); save((c) => ({ strava: { ...c.strava, clientId: c.strava?.clientId ?? '', clientSecret: v } })); }} />
            <button class="primary block" disabled={!s.strava?.clientId || !s.strava?.clientSecret}
              onClick={() => { location.href = stravaAuthUrl(s.strava!.clientId, redirectUri()); }}>Connecter à Strava</button>
            <div class="small muted" style="margin-top:8px">Ces codes restent uniquement sur ton iPhone.</div>
          </>
        )}
      </div>

      <h2>Coach IA</h2>
      <AiSettings />

      <h2>Hors ligne</h2>
      <div class="card"><OfflineLine /></div>

      <h2>Sauvegarde</h2>
      <div class="card">
        <div class="small muted">Exporte régulièrement ton historique (dans Fichiers ou iCloud Drive) : si Bluefy est supprimé, les données le sont aussi.</div>
        <button class="block" onClick={async () => { await db.backupNow(shareFile); reload(); }}><Icon name="download" size={18} /> Exporter la sauvegarde</button>
        <label class="btn block" style="margin-top:10px">
          <Icon name="upload" size={18} />
          Importer une sauvegarde
          <input type="file" accept="application/json,.json" style="display:none" onChange={async (e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (!f) return;
            try {
              const r = await db.importAll(await f.text());
              setMsg(`${r.added} séance(s) importée(s)${r.skipped ? `, ${r.skipped} déjà présente(s)` : ''}.`);
            } catch (err) {
              setMsg((err as Error).message);
            }
          }} />
        </label>
      </div>
      <p class="small muted" style="text-align:center">Puissance estimée à partir de la vitesse et du niveau (Elite Novo Force).</p>
    </div>
  );
}

/** Import des sorties vélo dehors depuis Strava (forme, fatigue, séance du jour, objectifs). */
function OutdoorImport({ s }: { s: db.Settings }) {
  const [info, reload] = useAsync(async () => ({ n: (await db.listOutdoor()).length, at: await db.getOutdoorSyncAt() }));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  if (!canReadActivities(s)) {
    return (
      <div class="banner small" style="margin-top:12px">
        <b>Sorties dehors</b>
        Pour que tes sorties vélo dehors comptent dans ta forme, ta fatigue et tes objectifs, reconnecte Strava et autorise la lecture de tes activités.
        <button class="primary block" onClick={() => { location.href = stravaAuthUrl(s.strava!.clientId, redirectUri()); }}>Reconnecter Strava</button>
      </div>
    );
  }
  return (
    <div style="margin-top:12px">
      <span class="list-title">Sorties dehors</span>
      <div class="small muted" style="margin-top:4px">
        {info ? `${info.n} sortie${info.n > 1 ? 's' : ''} importée${info.n > 1 ? 's' : ''}` : ''}
        {info?.at ? `, dernier import ${new Date(info.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}.
        {' '}Import automatique toutes les 6 h environ, sur les 90 derniers jours la première fois. Leur charge est estimée (capteur de puissance, sinon cardio, sinon dénivelé).
      </div>
      <button class="block" disabled={busy} onClick={async () => {
        setBusy(true); setMsg(null);
        const r = await syncOutdoor(true);
        setBusy(false);
        if (r.status === 'ok') setMsg({ ok: true, text: r.added ? `${r.added} nouvelle${r.added > 1 ? 's' : ''} sortie${r.added > 1 ? 's' : ''} importée${r.added > 1 ? 's' : ''}.` : 'Rien de nouveau.' });
        else if (r.status === 'error') setMsg({ ok: false, text: r.message });
        reload();
      }}><Icon name="download" size={18} /> {busy ? 'Import en cours…' : 'Importer maintenant'}</button>
      {msg && <p class="small" style={`color:${msg.ok ? 'var(--ok)' : 'var(--bad)'};margin:8px 0 0`}>{msg.text}</p>}
    </div>
  );
}
