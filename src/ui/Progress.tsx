import { personalRecords, weeklyTotals } from '../core/stats';
import type { Session } from '../core/types';
import * as db from '../io/db';
import { fmtHM, fmtKm, fmtNum } from './format';
import { Icon } from './Icon';
import { Spark, Stat } from './kit';
import { fitnessSeries } from '../core/metrics';
import { dailyLoads, efficiencyTrend } from '../core/stats';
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

/** Forme, fatigue et fraîcheur sur les 90 derniers jours. */
function FitnessCard({ sessions, ftp }: { sessions: Session[]; ftp: number }) {
  const today = new Date();
  const from = new Date(today); from.setDate(today.getDate() - 89);
  const s = fitnessSeries(dailyLoads(sessions, ftp), from, today);
  const last = s[s.length - 1];
  const W = 320, H = 110;
  const max = Math.max(20, ...s.map((d) => Math.max(d.ctl, d.atl)));
  const x = (i: number) => (i / (s.length - 1)) * W;
  const y = (v: number) => H - 4 - (v / max) * (H - 10);
  const line = (k: 'ctl' | 'atl') => s.map((d, i) => `${x(i).toFixed(1)},${y(d[k]).toFixed(1)}`).join(' ');
  const fresh = last.tsb > 5 ? 'Frais : bon moment pour un effort important.' : last.tsb < -20 ? 'Beaucoup de fatigue : prévois de la récupération.' : last.tsb < -5 ? "En pleine charge d'entraînement." : 'Équilibré.';
  return (
    <div class="card">
      <span class="card-title">Forme</span>
      <div class="activity-stats">
        <Stat label="Forme" value={Math.round(last.ctl)} color="var(--speed)" />
        <Stat label="Fatigue" value={Math.round(last.atl)} color="var(--hr)" />
        <Stat label="Fraîcheur" value={(last.tsb > 0 ? '+' : '') + Math.round(last.tsb)} color={last.tsb >= 0 ? 'var(--ok)' : 'var(--warn)'} />
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" style="display:block;margin-top:10px" aria-label="Forme et fatigue sur 90 jours">
        <polyline points={line('atl')} fill="none" stroke="var(--hr)" stroke-width="1.5" opacity="0.8" vector-effect="non-scaling-stroke" />
        <polygon points={`0,${H} ${line('ctl')} ${W},${H}`} fill="var(--speed)" opacity="0.12" />
        <polyline points={line('ctl')} fill="none" stroke="var(--speed)" stroke-width="2.2" vector-effect="non-scaling-stroke" />
      </svg>
      <div class="row small muted"><span>Il y a 3 mois</span><span>Aujourd'hui</span></div>
      <p class="small" style="margin:10px 0 0">{fresh}</p>
      <p class="small muted" style="margin:6px 0 0">
        La forme suit ta charge d'entraînement sur 6 semaines, la fatigue sur 7 jours. La fraîcheur est leur différence.
      </p>
    </div>
  );
}

/** Efficacité cardio (watts par pulsation) des dernières séances d'endurance. */
function EfficiencyCard({ sessions, ftp }: { sessions: Session[]; ftp: number }) {
  const t = efficiencyTrend(sessions, ftp);
  if (t.length < 2) {
    return (
      <div class="card">
        <span class="card-title">Efficacité cardio</span>
        <div class="small muted">Disponible après 2 séances d'endurance d'au moins 20 minutes avec la ceinture cardio.</div>
      </div>
    );
  }
  const first = t[0].ef, last = t[t.length - 1].ef;
  const change = ((last - first) / first) * 100;
  return (
    <div class="card">
      <div class="row" style="align-items:baseline">
        <span class="list-title">Efficacité cardio</span>
        <span class="small" style={`color:${change >= 0 ? 'var(--ok)' : 'var(--warn)'};font-weight:600`}>{change >= 0 ? '+' : ''}{fmtNum(change, 0)} % sur {t.length} séances</span>
      </div>
      <div class="activity-stats" style="margin:8px 0">
        <Stat label="Dernière" value={fmtNum(last, 2)} unit="W/bpm" />
      </div>
      <Spark values={t.map((p) => p.ef)} color="var(--ele)" />
      <div class="small muted" style="margin-top:6px">Watts produits par battement de cœur sur tes séances d'endurance. Si ça monte, ton endurance progresse.</div>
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
      <FitnessCard sessions={sessions} ftp={settings.ftp} />
      <WeeksChart sessions={sessions} />
      <EfficiencyCard sessions={sessions} ftp={settings.ftp} />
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
