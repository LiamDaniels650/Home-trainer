import { personalRecords, weeklyTotals } from '../core/stats';
import type { Session } from '../core/types';
import * as db from '../io/db';
import { fmtHM, fmtKm } from './format';
import { Icon } from './Icon';
import { Stat } from './kit';
import { useAsync } from './hooks';

const LABELS = { '5': '5 secondes', '60': '1 minute', '300': '5 minutes', '1200': '20 minutes' } as const;

/** Durée par semaine sur les 8 dernières semaines (barres). */
function WeeksChart({ sessions }: { sessions: Session[] }) {
  const now = new Date();
  const weeks = Array.from({ length: 8 }, (_, i) => {
    // dimanche de la semaine visée : la semaine entière (lundi → dimanche) est comptée
    const sunday = new Date(now); sunday.setDate(now.getDate() - 7 * (7 - i) + (6 - ((now.getDay() + 6) % 7)));
    const monday = new Date(sunday); monday.setDate(sunday.getDate() - 6);
    return { t: weeklyTotals(sessions.filter((s) => new Date(s.startedAt) <= endOfDay(sunday)), sunday).week, monday };
  });
  const max = Math.max(3600, ...weeks.map((w) => w.t.durationS));
  const avg = weeks.slice(0, 7).reduce((a, w) => a + w.t.durationS, 0) / 7;
  return (
    <div class="card">
      <div class="row" style="align-items:baseline"><span class="list-title">8 dernières semaines</span><span class="small muted">Moyenne {fmtHM(avg)} par semaine</span></div>
      <div class="weeks">
        {weeks.map((w, i) => (
          <div class={'wk-col' + (i === 7 ? ' now' : '')}>
            <span class="wk-val">{w.t.durationS ? fmtHM(w.t.durationS) : ''}</span>
            <div class="wk-bar" style={`height:${w.t.durationS ? Math.max(4, (100 * w.t.durationS) / max) : 0}%`} />
            <span class="wk-lab">{i === 7 ? 'Cette sem.' : w.monday.toLocaleDateString('fr-FR', { day: 'numeric', month: 'numeric' })}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function endOfDay(d: Date) { const e = new Date(d); e.setHours(23, 59, 59, 999); return e; }

export function Progress() {
  const [sessions] = useAsync(() => db.listSessions());
  const [settings] = useAsync(() => db.getSettings());
  if (!sessions || !settings) return null;
  const { week, month } = weeklyTotals(sessions, new Date());
  const rec = personalRecords(sessions);
  const all = sessions.reduce((a, s) => ({ d: a.d + s.summary.distanceM, t: a.t + s.summary.durationS }), { d: 0, t: 0 });
  return (
    <div>
      <div class="row">
        <h1>Profil</h1>
        <a href="#/parametres" class="icon-link" aria-label="Réglages"><Icon name="settings" size={26} /></a>
      </div>
      <div class="card">
        <div class="activity-stats">
          <Stat label="FTP" value={settings.ftp} unit="W" color="var(--power)" />
          <Stat label="Activités" value={sessions.length} />
          <Stat label="Au total" value={fmtKm(all.d, 0)} unit="km" />
          <Stat label="Temps" value={fmtHM(all.t)} />
        </div>
      </div>
      <div class="card">
        <span class="card-title">Cette semaine</span>
        <div class="activity-stats">
          <Stat label="Activités" value={week.count} />
          <Stat label="Durée" value={fmtHM(week.durationS)} />
          <Stat label="Distance" value={fmtKm(week.distanceM, 1)} unit="km" />
        </div>
      </div>
      <div class="card">
        <span class="card-title">Ce mois-ci</span>
        <div class="activity-stats">
          <Stat label="Activités" value={month.count} />
          <Stat label="Durée" value={fmtHM(month.durationS)} />
          <Stat label="Distance" value={fmtKm(month.distanceM, 1)} unit="km" />
        </div>
      </div>
      <WeeksChart sessions={sessions} />
      <h2>Records de puissance</h2>
      <div class="card">
        {(Object.keys(LABELS) as (keyof typeof LABELS)[]).map((k) => (
          rec[k] ? (
            <a class="list-row link-row" href={'#/historique/' + rec[k]!.sessionId}>
              <span class="avatar on"><Icon name="trophy" size={18} /></span>
              <span style="flex:1" class="list-title">{LABELS[k]}</span>
              <span class="num" style="font-size:22px;font-weight:700;color:var(--ink)">{rec[k]!.watts}<span class="unit">W</span></span>
              <Icon name="chevron-right" size={18} class="muted" />
            </a>
          ) : (
            <div class="list-row">
              <span class="avatar"><Icon name="trophy" size={18} /></span>
              <span style="flex:1" class="list-title">{LABELS[k]}</span>
              <span class="muted">Pas encore</span>
            </div>
          )
        ))}
      </div>
      <p class="small muted" style="text-align:center">Puissances estimées à partir de la courbe Elite du Novo Force.</p>
    </div>
  );
}
