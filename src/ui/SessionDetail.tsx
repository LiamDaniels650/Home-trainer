import { useMemo } from 'preact/hooks';
import { navigate } from '../app';
import { POWER_ZONE_NAMES, ZONE_NAMES, powerZoneTimes } from '../core/zones';
import * as db from '../io/db';
import { Chart } from './Chart';
import { fmtDay, fmtDuration, fmtKm, fmtNum, sessionTitle } from './format';
import { Back, Stat } from './kit';
import { SensorLogCard } from './SensorLogCard';
import { sessionLoad } from '../core/stats';
import { aerobicEfficiency, ftpFromRamp, intensity } from '../core/metrics';
import { Icon } from './Icon';
import { useAsync } from './hooks';
import type { ComponentChildren } from 'preact';
import { ConfirmButton } from './ConfirmButton';
import { KIND_LABELS, targetWatts } from '../core/workout';
import { pctColor } from './WorkoutProfile';
import { RouteProfile, RouteTrace } from './RouteViews';
import { ReviewCard } from './ReviewCard';
import { EffortsCard, FtpProposal } from './EffortsCard';
import { feelingLabel } from '../core/review';
import { AiSessionCard } from './Ai';

const BEST_LABELS = { '5': '5 s', '60': '1 min', '300': '5 min', '1200': '20 min' } as const;

export function SessionDetail({ id, actions }: { id: string; actions?: (s: import('../core/types').Session, reload: () => void) => ComponentChildren }) {
  const [session, reload] = useAsync(() => db.getSession(id), [id]);
  const [settings, reloadSettings] = useAsync(() => db.getSettings());
  const [all] = useAsync(() => db.listSessions(), [id]);
  const series = useMemo(() => session && {
    x: session.samples.map((s) => s.t),
    speed: session.samples.map((s) => s.speed),
    hr: session.samples.map((s) => s.hr),
    power: session.samples.map((s) => s.power),
  }, [session]);
  if (session === undefined) return null;
  if (!session || !series) return <div><Back href="#/historique" label="Activités" /><h1>Activité introuvable</h1></div>;
  const m = session.summary;
  const zoneTotal = m.hrZonesS.reduce((a, b) => a + b, 0);
  const ftp = session.ftp ?? settings?.ftp ?? 200;
  const np = m.np ?? null;
  const load = sessionLoad(session, ftp);
  const ef = np != null ? aerobicEfficiency(np, m.avgHr) : null;
  const rampFtp = session.workout?.id === 'preset-ftp-ramp' && m.best['60'] != null ? ftpFromRamp(m.best['60']) : null;

  return (
    <div>
      <Back href="#/historique" label="Activités" />
      {session.pendingReview && all && settings && <ReviewCard session={session} all={all} settings={settings} onDone={reload} />}
      <div class="card" style="margin-top:8px">
        <div class="activity-head">
          <span class="avatar"><Icon name={session.route ? 'route' : session.workout ? 'target-arrow' : 'bike'} size={20} /></span>
          <div>
            <div class="activity-meta">{fmtDay(session.startedAt)}</div>
            <div class="activity-meta">{session.route ? 'Route virtuelle' : session.workout ? 'Séance guidée' : 'Séance libre'}, Elite Novo Force</div>
          </div>
        </div>
        <h1 style="margin:12px 0 14px">{sessionTitle(session)}</h1>
        <div class="stats-grid">
          <Stat label="Distance" value={fmtKm(m.distanceM)} unit="km" />
          <Stat label="Durée" value={fmtDuration(m.durationS)} />
          <Stat label="Vitesse moy." value={fmtNum(m.avgSpeed)} unit="km/h" />
          <Stat label="Puissance moy." value={m.avgPower} unit="W" color="var(--power)" />
          <Stat label="Puissance max" value={m.maxPower} unit="W" />
          <Stat label="Énergie" value={Math.round((m.avgPower * m.durationS) / 1000)} unit="kJ" />
          <Stat label="Puiss. normalisée" value={np ?? '–'} unit={np != null ? 'W' : undefined} />
          <Stat label="Intensité" value={np != null ? fmtNum(intensity(np, ftp), 2) : '–'} />
          <Stat label="Charge" value={load} />
          <Stat label="FC moy." value={m.avgHr ?? '–'} unit={m.avgHr != null ? 'bpm' : undefined} color="var(--hr)" />
          <Stat label="FC max" value={m.maxHr ?? '–'} unit={m.maxHr != null ? 'bpm' : undefined} />
          <Stat label="Vitesse max" value={fmtNum(m.maxSpeed)} unit="km/h" />
          {m.avgCadence != null && <Stat label="Cadence moy." value={m.avgCadence} unit="tr/min" />}
          {ef != null && <Stat label="Efficacité" value={fmtNum(ef, 2)} unit="W/bpm" />}
        </div>
        {(session.feeling || session.comment) && !session.pendingReview && (
          <div class="small feeling-line">
            {session.feeling ? <b>Ressenti {session.feeling}/10, {feelingLabel(session.feeling)}. </b> : null}
            {session.comment}
          </div>
        )}
        <div class="small muted" style="margin-top:10px">Intensité et charge calculées avec une FTP de {ftp} W. Une charge de 100 correspond à une heure à fond sur ta FTP.</div>
      </div>

      {rampFtp != null && settings && (
        <div class="card" style="border-top:3px solid var(--accent)">
          <span class="card-title">Résultat du test : FTP de {rampFtp} W</span>
          <div class="small muted">75 % de ta meilleure minute ({m.best['60']} W). Ta FTP actuelle est de {settings.ftp} W.</div>
          {rampFtp !== settings.ftp
            ? <button class="primary block" onClick={async () => { await db.saveSettings({ ...settings, ftp: rampFtp }); reloadSettings(); }}>Mettre ma FTP à {rampFtp} W</button>
            : <div class="small" style="color:var(--ok);margin-top:8px">C'est déjà ta FTP.</div>}
        </div>
      )}

      {all && <EffortsCard session={session} all={all} />}
      {all && <AiSessionCard session={session} all={all} ftp={ftp} />}
      {settings && <FtpProposal session={session} settings={settings} onSaved={reloadSettings} />}

      {actions?.(session, reload)}

      {session.route && (() => {
        const rp = session.samples.filter((p) => p.routeDistM != null && p.lat != null && p.lon != null && p.ele != null)
          .map((p) => ({ d: p.routeDistM!, ele: p.ele!, lat: p.lat!, lon: p.lon! }));
        const rt = session.route!;
        return (
          <div class="card">
            <div class="row"><span class="list-title">{rt.name}</span>{rt.completed && <span class="badge">Route terminée</span>}</div>
            <div class="activity-stats" style="margin:10px 0 12px">
              <Stat label="Sur la route" value={fmtKm(rt.routeDistM)} unit="km" />
              <Stat label="Dénivelé" value={Math.round(rt.gainDoneM)} unit="m" color="var(--ele)" />
              <Stat label="Parcourue" value={Math.round((100 * rt.routeDistM) / rt.distanceM)} unit="%" />
            </div>
            {rp.length >= 2 && <>
              <RouteProfile points={rp} height={70} />
              <div style="display:flex;justify-content:center;margin-top:8px"><RouteTrace points={rp} size={160} /></div>
            </>}
            <div class="small muted" style="margin-top:8px">La distance en haut ({fmtKm(m.distanceM)} km) est celle mesurée par ton capteur de roue.</div>
          </div>
        );
      })()}

      {session.workout && (
        <div class="card">
          <div class="row" style="margin-bottom:6px"><span class="list-title">Étapes</span><span class="small muted">FTP {session.workout.ftp} W</span></div>
          <div class="row small muted" style="padding:4px 0"><span style="flex:1">Étape</span><span style="width:52px;text-align:right">Durée</span><span style="width:58px;text-align:right">Cible</span><span style="width:58px;text-align:right">Réalisé</span><span style="width:40px;text-align:right">FC</span></div>
          {session.workout.steps.map((st, i) => {
            const r = session.workout!.results[i];
            const target = targetWatts(st.pct, session.workout!.ftp);
            const ratio = r?.avgPower != null ? r.avgPower / target : null;
            const cls = ratio == null ? 'muted' : ratio < 0.95 ? 'st-low' : ratio > 1.05 ? 'st-high' : 'st-ok';
            return (
              <div class="row small" style={`padding:5px 0;border-top:1px solid var(--line);opacity:${r?.durationS ? 1 : 0.4}`}>
                <span style="flex:1"><span class="dot" style={`background:${pctColor(st.pct)}`} />{KIND_LABELS[st.kind]}</span>
                <span style="width:52px;text-align:right">{fmtDuration(r?.durationS ?? 0)}</span>
                <span style="width:58px;text-align:right">{target} W</span>
                <span class={cls} style="width:58px;text-align:right;font-weight:600">{r?.avgPower ?? '–'}{r?.avgPower != null && ' W'}</span>
                <span style="width:40px;text-align:right">{r?.avgHr ?? '–'}</span>
              </div>
            );
          })}
        </div>
      )}

      <Chart title="Puissance estimée (lissée 5 s)" unit="W" x={series.x} y={series.power} token="--power" smoothS={5} />
      {m.avgHr != null && <Chart title="Fréquence cardiaque" unit="bpm" x={series.x} y={series.hr} token="--hr" />}
      <Chart title="Vitesse" unit="km/h" x={series.x} y={series.speed} token="--speed" decimals={1} />

      {session.sensorLog && <SensorLogCard log={session.sensorLog} />}

      {(() => {
        const pz = powerZoneTimes(session.samples.map((p) => p.power), ftp);
        const total = pz.reduce((a, b) => a + b, 0);
        if (!total) return null;
        return (
          <div class="card">
            <div class="row" style="align-items:baseline"><span class="list-title">Zones de puissance</span><span class="small muted">FTP {ftp} W</span></div>
            {pz.map((s, i) => (
              <div class="row small" style="margin:6px 0">
                <span style="width:120px">{POWER_ZONE_NAMES[i]}</span>
                <span style="flex:1;background:var(--surface-2);border-radius:4px;height:10px;overflow:hidden">
                  <span style={`display:block;height:100%;width:${(100 * s) / total}%;background:var(--p${i + 1})`} />
                </span>
                <span class="num" style="width:52px;text-align:right">{fmtDuration(s)}</span>
              </div>
            ))}
          </div>
        );
      })()}

      {zoneTotal > 0 && (
        <div class="card">
          <span class="card-title">Zones cardio</span>
          {m.hrZonesS.map((s, i) => (
            <div class="row small" style="margin:6px 0">
              <span style="width:110px">{ZONE_NAMES[i]}</span>
              <span style="flex:1;background:var(--surface-2);border-radius:4px;height:10px;overflow:hidden">
                <span style={`display:block;height:100%;width:${(100 * s) / zoneTotal}%;background:var(--z${i + 1})`} />
              </span>
              <span class="num" style="width:52px;text-align:right">{fmtDuration(s)}</span>
            </div>
          ))}
        </div>
      )}

      <div class="card">
        <span class="card-title">Meilleures puissances</span>
        <div class="grid2" style="grid-template-columns:repeat(4,1fr)">
          {(Object.keys(BEST_LABELS) as (keyof typeof BEST_LABELS)[]).map((k) => (
            <Stat label={BEST_LABELS[k]} value={m.best[k] ?? '–'} unit={m.best[k] != null ? 'W' : undefined} />
          ))}
        </div>
      </div>

      <ConfirmButton class="block text-danger" confirmLabel="Appuie encore pour supprimer définitivement" onConfirm={async () => {
        await db.deleteSession(session.id);
        navigate('/historique');
      }}>Supprimer l'activité</ConfirmButton>
    </div>
  );
}
