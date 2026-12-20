import type { ComponentChildren } from 'preact';
import type { Session } from '../core/types';
import type { OutdoorRide } from '../core/outdoor';
import { strengthLoad, type StrengthLog } from '../core/strength';
import { fmtDay, fmtHM, fmtKm, sessionTitle } from './format';
import { Icon } from './Icon';

/** Lien de retour en haut d'un écran. */
export function Back({ href, label }: { href: string; label: string }) {
  return <a class="back" href={href}><Icon name="chevron-left" size={22} />{label}</a>;
}

/** Statistique : libellé discret, valeur en chiffres étroits, unité plus petite. */
export function Stat({ label, value, unit, color }: { label: string; value: ComponentChildren; unit?: string; color?: string }) {
  return (
    <div class="stat">
      <div class="v" style={color ? `color:${color}` : ''}>{value}{unit && <small>{unit}</small>}</div>
      <div class="l">{label}</div>
    </div>
  );
}

/** Mini-courbe (puissance par défaut) d'une séance. */
export function Spark({ values, color = 'var(--power)', height = 34 }: { values: number[]; color?: string; height?: number }) {
  if (values.length < 2) return null;
  const n = Math.min(90, values.length), step = values.length / n;
  const pts: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * step), b = Math.max(a + 1, Math.floor((i + 1) * step));
    pts.push(values.slice(a, b).reduce((x, y) => x + y, 0) / (b - a));
  }
  const max = Math.max(1, ...pts);
  const line = pts.map((v, i) => `${((i / (n - 1)) * 100).toFixed(2)},${(height - 2 - (v / max) * (height - 4)).toFixed(1)}`).join(' ');
  return (
    <svg class="spark" viewBox={`0 0 100 ${height}`} width="100%" height={height} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`0,${height} ${line} 100,${height}`} fill={color} opacity="0.12" />
      <polyline points={line} fill="none" stroke={color} stroke-width="1.5" vector-effect="non-scaling-stroke" />
    </svg>
  );
}

function kindIcon(s: Session): string {
  return s.route ? 'route' : s.workout ? 'target-arrow' : 'bike';
}

/** Une séance dans une liste, présentée comme une activité. */
export function ActivityCard({ s }: { s: Session }) {
  return (
    <a class="card activity" href={'#/historique/' + s.id}>
      <div class="activity-head">
        <span class="avatar"><Icon name={kindIcon(s)} size={20} /></span>
        <div style="flex:1;min-width:0">
          <div class="activity-meta">{fmtDay(s.startedAt)}</div>
          <div class="activity-meta">{s.route ? 'Route virtuelle' : s.workout ? 'Séance guidée' : 'Séance libre'}{s.stravaId ? ', sur Strava' : ''}</div>
        </div>
      </div>
      <div class="activity-title">{sessionTitle(s)}</div>
      <div class="activity-stats">
        <Stat label="Distance" value={fmtKm(s.summary.distanceM, 1)} unit="km" />
        <Stat label="Durée" value={fmtHM(s.summary.durationS)} />
        <Stat label="Puissance moy." value={s.summary.avgPower} unit="W" />
      </div>
      <Spark values={s.samples.map((p) => p.power)} />
    </a>
  );
}

/** Une sortie dehors importée de Strava (pas de détail dans l'app : le lien ouvre Strava). */
export function OutdoorCard({ r, load }: { r: OutdoorRide; load: number }) {
  return (
    <a class="card activity outdoor" href={`https://www.strava.com/activities/${r.id}`} target="_blank" rel="noopener">
      <div class="activity-head">
        <span class="avatar outdoor"><Icon name="mountain" size={20} /></span>
        <div style="flex:1;min-width:0">
          <div class="activity-meta">{fmtDay(r.startedAt)}</div>
          <div class="activity-meta">Sortie dehors, depuis Strava</div>
        </div>
        <Icon name="arrow-up-right" size={18} />
      </div>
      <div class="activity-title">{r.name}</div>
      <div class="activity-stats">
        <Stat label="Distance" value={fmtKm(r.distanceM, 1)} unit="km" />
        <Stat label="Durée" value={fmtHM(r.durationS)} />
        <Stat label="Dénivelé" value={Math.round(r.gainM)} unit="m" />
        <Stat label="Charge" value={load} />
      </div>
    </a>
  );
}

/** Une séance de renforcement faite. */
export function StrengthCard({ l }: { l: StrengthLog }) {
  return (
    <a class="card activity" href={'#/renfo/' + l.sessionId}>
      <div class="activity-head">
        <span class="avatar"><Icon name="stretching" size={20} /></span>
        <div style="flex:1;min-width:0">
          <div class="activity-meta">{fmtDay(l.startedAt)}</div>
          <div class="activity-meta">Renforcement, niveau {l.level}{l.completed ? '' : ', écourté'}</div>
        </div>
      </div>
      <div class="activity-title">{l.name}</div>
      <div class="activity-stats">
        <Stat label="Durée" value={fmtHM(l.durationS)} />
        <Stat label="Charge" value={strengthLoad(l.durationS)} />
        {l.feeling ? <Stat label="Ressenti" value={`${l.feeling}/10`} /> : null}
      </div>
    </a>
  );
}
