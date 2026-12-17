import * as db from '../io/db';
import { useAsync } from './hooks';
import { ActivityCard } from './kit';

export function History() {
  const [sessions] = useAsync(() => db.listSessions());
  if (!sessions) return null;
  return (
    <div>
      <h1>Activités</h1>
      {!sessions.length && (
        <div class="card">
          <span class="card-title">Aucune activité pour l'instant</span>
          <div class="small muted">Tes séances apparaîtront ici. Lance la première avec le bouton Rouler.</div>
          <a class="btn primary block" href="#/connexion">Démarrer une séance</a>
        </div>
      )}
      {sessions.map((s) => <ActivityCard s={s} />)}
    </div>
  );
}
