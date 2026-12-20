import { weeklyTotals, type Timed } from '../core/stats';
import { asTimed, outdoorExtras, extraDaily, strengthExtras, type ExtraLoad } from '../core/outdoor';
import type { Session } from '../core/types';
import * as db from '../io/db';
import { fmtHM, fmtKm, fmtNum } from './format';
import { Icon } from './Icon';
import { Spark, Stat } from './kit';
import { fitnessSeries } from '../core/metrics';
import { dailyLoads, efficiencyTrend } from '../core/stats';
import { useAsync } from './hooks';
import { useMemo } from 'preact/hooks';
import { CURVE_DURATIONS, bestCurve, curveLabel, monthlyBest } from '../core/powercurve';
import { personalRecords } from '../core/stats';
import { wkgLabel } from '../core/climbs';
import { BEST_KEYS, type BestKey } from '../core/types';
import { useState } from 'preact/hooks';


/** Durée par semaine sur les 8 dernières semaines (barres). */
function WeeksChart({ sessions }: { sessions: Timed[] }) {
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
function FitnessCard({ sessions, extras, ftp }: { sessions: Session[]; extras: ExtraLoad[]; ftp: number }) {
  const today = new Date();
  const from = new Date(today); from.setDate(today.getDate() - 89);
  const s = fitnessSeries(extraDaily(dailyLoads(sessions, ftp), extras), from, today);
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
        {extras.length > 0 && ' Les sorties dehors et le renforcement comptent aussi, avec une charge estimée.'}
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

/** Courbe de puissance : record absolu et 90 derniers jours, de 5 s à 1 h. */
function PowerCurveCard({ sessions, kg }: { sessions: Session[]; kg?: number }) {
  const { all, recent } = useMemo(() => {
    const limit = Date.now() - 90 * 86400000;
    return { all: bestCurve(sessions), recent: bestCurve(sessions, (s) => Date.parse(s.startedAt) >= limit) };
  }, [sessions]);
  const idx = all.values.map((v, i) => (v != null ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) {
    return (
      <div class="card">
        <span class="card-title">Courbe de puissance</span>
        <div class="small muted">Elle apparaîtra après ta première activité.</div>
      </div>
    );
  }
  const W = 320, H = 130, n = CURVE_DURATIONS.length;
  const vals = [...all.values, ...recent.values].filter((v) => v != null) as number[];
  const max = Math.max(...vals), min = Math.min(...vals) * 0.85;
  const x = (i: number) => (i / (n - 1)) * W;
  // échelle resserrée sur la plage utile, pour bien voir les écarts
  const y = (v: number) => H - 6 - ((v - min) / Math.max(1, max - min)) * (H - 14);
  const line = (vals: (number | null)[]) => vals.map((v, i) => (v == null ? null : `${x(i).toFixed(1)},${y(v).toFixed(1)}`)).filter(Boolean).join(' ');
  const KEY = [5, 60, 300, 1200, 3600];
  return (
    <div class="card">
      <span class="card-title">Courbe de puissance</span>
      <div class="legend small"><span><i style="background:var(--power)" />90 derniers jours</span><span><i style="background:var(--ink-3)" />Record absolu</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="none" style="display:block;margin-top:6px" aria-label="Courbe de puissance">
        <polyline points={line(all.values)} fill="none" stroke="var(--ink-3)" stroke-width="1.5" stroke-dasharray="4 3" vector-effect="non-scaling-stroke" />
        <polyline points={line(recent.values)} fill="none" stroke="var(--power)" stroke-width="2.4" vector-effect="non-scaling-stroke" />
      </svg>
      <div class="row small muted" style="font-size:11px">{CURVE_DURATIONS.map((d) => <span>{curveLabel(d)}</span>)}</div>
      <div style="margin-top:8px">
        {KEY.map((d) => {
          const i = CURVE_DURATIONS.indexOf(d);
          const rec = all.values[i], id = all.ids[i], last = recent.values[i];
          return rec == null ? (
            <div class="list-row"><span class="avatar"><Icon name="trophy" size={18} /></span><span class="list-title" style="flex:1">{curveLabel(d)}</span><span class="muted">Pas encore</span></div>
          ) : (
            <a class="list-row link-row" href={'#/historique/' + id}>
              <span class="avatar on"><Icon name="trophy" size={18} /></span>
              <div style="flex:1"><div class="list-title">{curveLabel(d)}</div>{last != null && last !== rec && <div class="small muted">90 derniers jours : {last} W</div>}</div>
              <span style="text-align:right">
                <span class="num" style="font-size:22px;font-weight:700;color:var(--ink)">{rec}<span class="unit">W</span></span>
                {kg ? <span class="small muted" style="display:block">{fmtNum(rec / kg, 1)} W/kg</span> : null}
              </span>
              <Icon name="chevron-right" size={18} class="muted" />
            </a>
          );
        })}
      </div>
    </div>
  );
}

/** Watts par kilo : le chiffre qui compte en montée. */
function WkgCard({ sessions, ftp, kg }: { sessions: Session[]; ftp: number; kg?: number }) {
  if (!kg) {
    return (
      <div class="card">
        <span class="card-title">Watts par kilo</span>
        <div class="small muted">En montée, c'est la puissance rapportée à ton poids qui compte. <a href="#/parametres">Indique ton poids</a> pour la voir.</div>
      </div>
    );
  }
  const rec = personalRecords(sessions);
  const wkg = ftp / kg;
  return (
    <div class="card">
      <span class="card-title">Watts par kilo</span>
      <div class="activity-stats">
        <Stat label="Au seuil (FTP)" value={fmtNum(wkg, 2)} unit="W/kg" color="var(--power)" />
        <Stat label="Record 5 min" value={rec['300'] ? fmtNum(rec['300'].watts / kg, 1) : '–'} unit={rec['300'] ? 'W/kg' : undefined} />
        <Stat label="Record 20 min" value={rec['1200'] ? fmtNum(rec['1200'].watts / kg, 1) : '–'} unit={rec['1200'] ? 'W/kg' : undefined} />
      </div>
      <div class="small muted" style="margin-top:8px">Repère au seuil : {wkgLabel(wkg)} ({ftp} W pour {fmtNum(kg, 1)} kg). Moins de 2,5 loisir, 2,5 à 3,2 bon niveau, 3,2 à 4 très bon, plus de 4 compétition.</div>
    </div>
  );
}

const KEY_NAMES: Record<BestKey, string> = { '5': '5 s', '60': '1 min', '300': '5 min', '1200': '20 min' };
const MONTHS = ['jan', 'fév', 'mar', 'avr', 'mai', 'juin', 'juil', 'aoû', 'sep', 'oct', 'nov', 'déc'];

/** Meilleure puissance de chaque mois, sur 12 mois, pour une durée choisie. */
function RecordsTrendCard({ sessions }: { sessions: Session[] }) {
  const [key, setKey] = useState<BestKey>('1200');
  const months = useMemo(() => monthlyBest(sessions, key, new Date()), [sessions, key]);
  const vals = months.map((m) => m.watts ?? 0);
  const max = Math.max(1, ...vals);
  const first = months.findIndex((m) => m.watts != null);
  return (
    <div class="card">
      <span class="card-title">Progression des records</span>
      <div class="segmented" role="radiogroup">
        {BEST_KEYS.map((k) => <button role="radio" aria-checked={k === key} class={k === key ? 'on' : ''} onClick={() => setKey(k)}>{KEY_NAMES[k]}</button>)}
      </div>
      {first < 0 ? <div class="small muted">Pas encore de donnée sur {KEY_NAMES[key]}.</div> : (
        <div class="months">
          {months.map((m) => (
            <div class="mb">
              <span class="num small">{m.watts ?? ''}</span>
              <div class="mb-track"><div class="mb-fill" style={`height:${m.watts ? Math.max(6, (100 * m.watts) / max) : 0}%`} /></div>
              <span>{MONTHS[Number(m.month.slice(5)) - 1]}</span>
            </div>
          ))}
        </div>
      )}
      <div class="small muted" style="margin-top:6px">Meilleure puissance sur {KEY_NAMES[key]} de chaque mois.</div>
    </div>
  );
}

function endOfDay(d: Date) { const e = new Date(d); e.setHours(23, 59, 59, 999); return e; }

export function Progress() {
  const [sessions] = useAsync(() => db.listSessions());
  const [outdoor] = useAsync(() => db.listOutdoor());
  const [strength] = useAsync(() => db.listStrength());
  const [settings] = useAsync(() => db.getSettings());
  if (!sessions || !settings || !outdoor || !strength) return null;
  const timed: Timed[] = [...sessions, ...outdoor.map(asTimed), ...strength.map((l) => ({ startedAt: l.startedAt, summary: { durationS: l.durationS, distanceM: 0 } }))];
  const extras = [...outdoorExtras(outdoor, settings.ftp, settings.hrMax), ...strengthExtras(strength)];
  const { week, month } = weeklyTotals(timed, new Date());
  const all = timed.reduce((a, s) => ({ d: a.d + s.summary.distanceM, t: a.t + s.summary.durationS }), { d: 0, t: 0 });
  return (
    <div>
      <div class="row">
        <h1>Profil</h1>
        <a href="#/parametres" class="icon-link" aria-label="Réglages"><Icon name="settings" size={26} /></a>
      </div>
      <div class="card">
        <div class="activity-stats">
          <Stat label="FTP" value={settings.ftp} unit="W" color="var(--power)" />
          <Stat label="Activités" value={timed.length} />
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
      <FitnessCard sessions={sessions} extras={extras} ftp={settings.ftp} />
      <WeeksChart sessions={timed} />
      <EfficiencyCard sessions={sessions} ftp={settings.ftp} />
      <WkgCard sessions={sessions} ftp={settings.ftp} kg={settings.riderKg} />
      <PowerCurveCard sessions={sessions} kg={settings.riderKg} />
      <RecordsTrendCard sessions={sessions} />
      <p class="small muted" style="text-align:center">Puissances estimées à partir de la courbe Elite du Novo Force.</p>
    </div>
  );
}
