import { useEffect, useState } from 'preact/hooks';
import { Connect } from './ui/Connect';
import { History } from './ui/History';
import { Home } from './ui/Home';
import { Progress } from './ui/Progress';
import { SessionDetail } from './ui/SessionDetail';
import { SettingsScreen } from './ui/Settings';
import { WorkoutDetail, WorkoutList } from './ui/Workouts';
import { WorkoutEditor } from './ui/WorkoutEditor';
import { RouteDetail } from './ui/Routes';
import { Rolldown } from './ui/Rolldown';
import { Diagnostic } from './ui/Diagnostic';
import { StravaActions } from './ui/StravaActions';
import * as db from './io/db';
import { handleOAuthRedirect } from './io/strava';
import { Icon } from './ui/Icon';
import { Ride } from './ui/Ride';
import { StrengthDetail, StrengthPlayer } from './ui/Strength';
import { Coach } from './ui/Coach';
import { AiChat } from './ui/Ai';

export function navigate(path: string): void {
  location.hash = '#' + path;
}

function currentPath(): string {
  return location.hash.replace(/^#/, '') || '/';
}

export function useRoute(): string {
  const [path, setPath] = useState(currentPath());
  useEffect(() => {
    const on = () => setPath(currentPath());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  return path;
}

/** Onglets : chemin, libellé, icône, autres chemins qui allument l'onglet. */
const TABS: [string, string, string, string[]][] = [
  ['/', 'Accueil', 'home', ['/coach', '/coach/ia']],
  ['/seances', 'Séances', 'target-arrow', ['/routes', '/renfo']],
  ['/connexion', 'Rouler', 'bike', ['/seance', '/etalonnage', '/diagnostic']],
  ['/historique', 'Activités', 'list-details', []],
  ['/progression', 'Profil', 'chart-line', ['/parametres']],
];

function isOn(path: string, p: string, also: string[]): boolean {
  if (p === '/') return path === '/' || also.some((x) => path === x);
  return [p, ...also].some((x) => path === x || path.startsWith(x + '/') || path.startsWith(x + '?'));
}

function Screen({ path, notice }: { path: string; notice: string }) {
  if (path === '/connexion') return <Connect />;
  if (path === '/seance') return <Ride />;
  if (path === '/') return <Home />;
  if (path === '/historique') return <History />;
  if (path.startsWith('/historique/')) return <SessionDetail id={decodeURIComponent(path.slice(12))} actions={(s, reload) => <StravaActions session={s} reload={reload} />} />;
  if (path === '/progression') return <Progress />;
  if (path === '/seances') return <WorkoutList />;
  if (path.startsWith('/seances/nouvelle')) {
    const from = new URLSearchParams(path.split('?')[1] ?? '').get('from') ?? undefined;
    return <WorkoutEditor key={path} fromId={from} />;
  }
  if (path.startsWith('/seances/modifier/')) return <WorkoutEditor key={path} editId={decodeURIComponent(path.slice(18))} />;
  if (path.startsWith('/routes/')) return <RouteDetail id={decodeURIComponent(path.slice(8))} />;
  if (path.startsWith('/seances/')) return <WorkoutDetail id={decodeURIComponent(path.slice(9))} />;
  if (path.startsWith('/renfo/')) {
    const [rest, q] = path.slice(7).split('?');
    const [id, go] = rest.split('/');
    if (go === 'go') {
      const n = Number(new URLSearchParams(q ?? '').get('n'));
      return <StrengthPlayer key={path} id={decodeURIComponent(id)} level={(n === 2 || n === 3 ? n : 1) as 1 | 2 | 3} minutes={minParam(q)} />;
    }
    return <StrengthDetail key={path} id={decodeURIComponent(id)} minutes={minParam(q)} />;
  }
  if (path === '/coach') return <Coach />;
  if (path === '/coach/ia') return <AiChat />;
  if (path === '/etalonnage') return <Rolldown />;
  if (path === '/diagnostic') return <Diagnostic />;
  if (path === '/parametres') return <SettingsScreen notice={notice} />;
  return <div><h1>Page introuvable</h1><a href="#/">Accueil</a></div>;
}

/** Retour de Strava après autorisation (?code=…). */
function useStravaRedirect(): [boolean, string] {
  const [state, setState] = useState<[boolean, string]>([!location.search.includes('code=') && !location.search.includes('error='), '']);
  useEffect(() => {
    if (state[0]) return;
    (async () => {
      let notice = '';
      try {
        const r = await handleOAuthRedirect(await db.getSettings(), location.href);
        if (r) {
          await db.saveSettings(r.settings);
          history.replaceState(null, '', r.cleanUrl.split('#')[0] + '#/parametres');
          notice = 'Strava est connecté.';
        }
      } catch (e) {
        history.replaceState(null, '', location.pathname + '#/parametres');
        notice = (e as Error).message;
      }
      setState([true, notice]);
      dispatchEvent(new HashChangeEvent('hashchange'));
    })();
  }, []);
  return state;
}

export function App() {
  const [ready, notice] = useStravaRedirect();
  const path = useRoute();
  if (!ready) return <main><p class="muted">Connexion à Strava…</p></main>;
  const inRide = path === '/seance' || /^\/renfo\/[^/]+\/go/.test(path);
  return (
    <div class="app">
      <main class={inRide ? 'no-tabs' : ''}><Screen path={path} notice={notice} /></main>
      {!inRide && (
        <nav class="tabs" aria-label="Navigation">
          {TABS.map(([p, label, icon, also]) => (
            <a href={'#' + p} class={(p === '/connexion' ? 'go ' : '') + (isOn(path, p, also) ? 'on' : '')} aria-current={isOn(path, p, also) ? 'page' : undefined}>
              {p === '/connexion' ? <span class="round"><Icon name={icon} size={26} stroke={2} /></span> : <Icon name={icon} size={24} />}
              <span>{label}</span>
            </a>
          ))}
        </nav>
      )}
    </div>
  );
}

/** Durée de renfo choisie (`?min=15`), si elle fait partie des durées proposées. */
function minParam(q?: string): number | undefined {
  const m = Number(new URLSearchParams(q ?? '').get('min'));
  return [10, 15, 20, 30].includes(m) ? m : undefined;
}
