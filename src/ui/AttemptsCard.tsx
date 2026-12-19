import { bestAttempt, type Attempt } from '../core/review';
import { fmtDay, fmtNum } from './format';
import { Icon } from './Icon';

/** Petite courbe d'évolution, une valeur par tentative. */
function Trend({ values, color }: { values: number[]; color: string }) {
  if (values.length < 2) return null;
  const W = 320, H = 80;
  const min = Math.min(...values), max = Math.max(...values);
  const span = Math.max(1, max - min);
  const x = (i: number) => 6 + (i / (values.length - 1)) * (W - 12);
  const y = (v: number) => H - 8 - ((v - min) / span) * (H - 16);
  const line = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} style="display:block;margin:6px 0 4px" aria-hidden="true">
      <polyline points={line} fill="none" stroke={color} stroke-width="2" vector-effect="non-scaling-stroke" />
      {values.map((v, i) => <circle cx={x(i)} cy={y(v)} r="3.5" fill={color} />)}
    </svg>
  );
}

/** Tes tentatives sur une séance guidée ou une route : évolution et liste (la plus récente en haut). */
export function AttemptsCard({ attempts, kind }: { attempts: Attempt[]; kind: 'workout' | 'route' }) {
  if (!attempts.length) return null;
  const best = bestAttempt(attempts);
  const route = kind === 'route';
  const value = (a: Attempt) => (route ? a.routeKmh ?? 0 : a.watts);
  const first = value(attempts[0]), last = value(attempts[attempts.length - 1]);
  return (
    <>
      <h2>Ta progression</h2>
      <div class="card">
        <div class="small muted">
          {attempts.length === 1 ? 'Une tentative pour l\'instant.' : `${attempts.length} tentatives. `}
          {attempts.length > 1 && (route
            ? `Vitesse moyenne sur la route : ${fmtNum(first)} → ${fmtNum(last)} km/h.`
            : `Puissance normalisée : ${Math.round(first)} → ${Math.round(last)} W.`)}
        </div>
        <Trend values={attempts.map(value)} color={route ? 'var(--speed)' : 'var(--power)'} />
        {[...attempts].reverse().slice(0, 12).map((a) => (
          <a class="table-row link-row" href={'#/historique/' + a.id}>
            <span style="flex:1">{fmtDay(a.startedAt)}</span>
            {route && <span class="small muted" style="width:72px;text-align:right">{a.completed ? 'terminée' : `${Math.round((a.done ?? 0) * 100)} %`}</span>}
            <span class="num" style="width:78px;text-align:right"><b>{route ? fmtNum(a.routeKmh ?? 0) : a.watts}</b> {route ? 'km/h' : 'W'}</span>
            <span style="width:40px;text-align:right">{best?.id === a.id && attempts.length > 1 ? <Icon name="trophy" size={16} /> : a.feeling ? <span class="small muted">{a.feeling}/10</span> : ''}</span>
          </a>
        ))}
      </div>
    </>
  );
}
