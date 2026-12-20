import { AttemptsCard } from './AttemptsCard';
import { routeAttempts } from '../core/review';
import { useMemo, useState } from 'preact/hooks';
import { climbWatts, findClimbs, rideTimeS } from '../core/climbs';
import { navigate } from '../app';
import { parseGpx } from '../core/gpx';
import type { Route } from '../core/types';
import * as db from '../io/db';
import { ConfirmButton } from './ConfirmButton';
import { fmtDuration, fmtKm, fmtNum } from './format';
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
  const [settings] = useAsync(() => db.getSettings());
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
      {settings && <ClimbsCard route={r} ftp={settings.ftp} massKg={settings.massKg} kg={settings.riderKg} />}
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

/** Montées de la route et temps estimés, d'après ta FTP et ton poids (cycliste + vélo). */
function ClimbsCard({ route, ftp, massKg, kg }: { route: Route; ftp: number; massKg: number; kg?: number }) {
  const climbs = useMemo(() => findClimbs(route), [route]);
  const total = useMemo(() => rideTimeS(route, 0, route.distanceM, 0.7 * ftp, massKg), [route, ftp, massKg]);
  return (
    <div class="card">
      <span class="card-title">Estimation</span>
      <div class="small">Toute la route à {Math.round(0.7 * ftp)} W (endurance, 70 % de ta FTP) : <b>{fmtDuration(Math.round(total))}</b>.</div>
      {climbs.length > 0 && <div class="small muted" style="margin:10px 0 2px">Montées, à l'allure tenable (ta FTP si elle dure moins de 20 min, sinon 90 %) :</div>}
      {climbs.map((c, k) => {
        const est90 = rideTimeS(route, c.startM, c.endM, 0.9 * ftp, massKg);
        const w = climbWatts(ftp, est90);
        const t = w === Math.round(0.9 * ftp) ? est90 : rideTimeS(route, c.startM, c.endM, w, massKg);
        const vam = (c.gainM / t) * 3600;
        return (
          <div class="table-row">
            <span class="avatar on" style="width:28px;height:28px;font-size:13px">{k + 1}</span>
            <span style="flex:1;min-width:0">
              <span style="display:block">km {fmtNum(c.startM / 1000, 1)} → {fmtNum(c.endM / 1000, 1)}</span>
              <span class="small muted">{fmtNum((c.endM - c.startM) / 1000, 1)} km à {fmtNum(c.gradePct, 1)} %, {Math.round(c.gainM)} m D+ · {w} W{kg ? ` (${fmtNum(w / kg, 1)} W/kg)` : ''}</span>
            </span>
            <span style="text-align:right"><b class="num">{fmtDuration(Math.round(t))}</b><span class="small muted" style="display:block">{Math.round(vam)} m/h</span></span>
          </div>
        );
      })}
      {route.hasElevation && !climbs.length && <div class="small muted" style="margin-top:6px">Pas de vraie montée sur cette route (au moins 40 m de dénivelé à 3 % de moyenne).</div>}
      <div class="small muted" style="margin-top:8px">Estimation sans vent ni arrêts, avec {fmtNum(massKg, 1)} kg (toi + vélo, réglable dans Réglages).</div>
    </div>
  );
}
