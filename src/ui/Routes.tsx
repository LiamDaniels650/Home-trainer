import { AttemptsCard } from './AttemptsCard';
import { routeAttempts } from '../core/review';
import { useState } from 'preact/hooks';
import { navigate } from '../app';
import { parseGpx } from '../core/gpx';
import type { Route } from '../core/types';
import * as db from '../io/db';
import { ConfirmButton } from './ConfirmButton';
import { fmtKm } from './format';
import { useAsync } from './hooks';
import { activeRide, setPendingRoute } from './ride';
import { maxGrade, RouteProfile, RouteTrace } from './RouteViews';
import { Back, Stat } from './kit';
import { Icon } from './Icon';

/** Section « Routes » de l'onglet Séances. */
export function RouteSection() {
  const [routes, reload] = useAsync(() => db.listRoutes());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (
    <>
      <p class="small muted">Importe un fichier GPX (Strava, Komoot, Garmin) et roule dessus : l'app te dit quel niveau mettre selon la pente.</p>
      <label class="btn primary block" style="margin-top:0">
        <Icon name="file-import" size={18} /> Importer un fichier GPX
        {/* pas d'attribut accept : iOS grise souvent les .gpx sinon */}
        <input type="file" style="display:none" onChange={async (e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = '';
          if (!f) return;
          try {
            const { warning, ...r } = parseGpx(await f.text(), f.name.replace(/\.gpx$/i, ''));
            await db.saveRoute(r);
            setMsg({ ok: true, text: `Route « ${r.name} » importée${r.hasElevation ? '' : ', sans altitude : elle sera plate'}.${warning ? ' ' + warning : ''}` });
            reload();
          } catch (err) {
            setMsg({ ok: false, text: (err as Error).message });
          }
        }} />
      </label>
      {msg && <p class="small" style={`color:${msg.ok ? 'var(--ok)' : 'var(--bad)'}`}>{msg.text}</p>}
      {routes && !routes.length && (
        <div class="card" style="margin-top:12px">
          <span class="card-title">Aucune route pour l'instant</span>
          <div class="small muted">Sur Strava ou Komoot, ouvre un itinéraire, choisis « Exporter GPX » et enregistre-le dans Fichiers. Importe-le ensuite ici.</div>
        </div>
      )}
      {!!routes?.length && <h2>Mes routes</h2>}
      {routes?.map((r) => (
        <a class="card activity" href={'#/routes/' + encodeURIComponent(r.id)}>
          <div class="list-title">{r.name}</div>
          <div class="activity-stats" style="margin:8px 0 6px">
            <Stat label="Distance" value={fmtKm(r.distanceM, 1)} unit="km" />
            <Stat label="Dénivelé" value={Math.round(r.gainM)} unit="m" />
            <Stat label="Pente max" value={Math.round(maxGrade(r.points))} unit="%" />
          </div>
          <RouteProfile points={r.points} height={44} />
        </a>
      ))}
    </>
  );
}

export function RouteDetail({ id }: { id: string }) {
  const [route, reload] = useAsync(() => db.getRoute(id), [id]);
  const [sessions] = useAsync(() => db.listSessions(), [id]);
  const [name, setName] = useState<string | null>(null);
  if (route === undefined) return null;
  if (!route) return <div><Back href="#/seances" label="Séances" /><h1>Route introuvable</h1></div>;
  const r: Route = route;
  return (
    <div>
      <Back href="#/seances" label="Routes" />
      <h1>{r.name}</h1>
      <div class="card">
        <div class="activity-stats" style="margin-bottom:12px">
          <Stat label="Distance" value={fmtKm(r.distanceM, 1)} unit="km" />
          <Stat label="Dénivelé" value={Math.round(r.gainM)} unit="m" color="var(--ele)" />
          <Stat label="Pente max" value={Math.round(maxGrade(r.points))} unit="%" />
        </div>
        <RouteProfile points={r.points} height={110} />
        {!r.hasElevation && <p class="small muted">Ce fichier n'a pas d'altitude : la route est considérée comme plate.</p>}
      </div>
      <div class="card" style="display:flex;justify-content:center"><RouteTrace points={r.points} size={220} /></div>
      <button class="primary block big-cta" disabled={!!activeRide()} onClick={() => { setPendingRoute(r); navigate('/connexion'); }}>
        {activeRide() ? 'Une séance est déjà en cours' : 'Rouler sur cette route'}
      </button>
      {sessions && <AttemptsCard kind="route" attempts={routeAttempts(r.id, sessions)} />}
      <h2>Nom de la route</h2>
      <div class="row">
        <input value={name ?? r.name} onInput={(e) => setName(e.currentTarget.value)} aria-label="Nom de la route" />
        <button disabled={name == null || !name.trim() || name === r.name} onClick={async () => {
          await db.saveRoute({ ...r, name: name!.trim() });
          setName(null);
          reload();
        }}>Renommer</button>
      </div>
      <ConfirmButton class="block text-danger" confirmLabel="Appuie encore pour supprimer" onConfirm={async () => {
        await db.deleteRoute(r.id);
        navigate('/seances');
      }}>Supprimer cette route</ConfirmButton>
      <p class="small muted" style="text-align:center">Les activités déjà faites sur cette route sont conservées.</p>
    </div>
  );
}
