import * as db from '../io/db';
import { useAsync } from './hooks';
import { ActivityCard, OutdoorCard } from './kit';
import { outdoorLoad } from '../core/outdoor';
import { useOutdoorSync } from './outdoor';

export function History() {
  const [data, reload] = useAsync(async () => ({ sessions: await db.listSessions(), outdoor: await db.listOutdoor(), settings: await db.getSettings() }));
  useOutdoorSync(reload);
  if (!data) return null;
  const { sessions, outdoor, settings } = data;
  const items = [
    ...sessions.map((s) => ({ at: s.startedAt, el: <ActivityCard s={s} /> })),
    ...outdoor.map((r) => ({ at: r.startedAt, el: <OutdoorCard r={r} load={outdoorLoad(r, settings.ftp, settings.hrMax)} /> })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return (
    <div>
      <h1>Activités</h1>
      {!items.length && (
        <div class="card">
          <span class="card-title">Aucune activité pour l'instant</span>
          <div class="small muted">Tes séances apparaîtront ici. Lance la première avec le bouton Rouler.</div>
          <a class="btn primary block" href="#/connexion">Démarrer une séance</a>
        </div>
      )}
      {items.map((i) => i.el)}
    </div>
  );
}
