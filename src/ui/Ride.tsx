import { useEffect, useState } from 'preact/hooks';
import { navigate } from '../app';
import { hrZone, powerZone, POWER_ZONE_NAMES, ZONE_NAMES } from '../core/zones';
import * as db from '../io/db';
import { fmtDuration, fmtKm, fmtNum } from './format';
import { useAsync } from './hooks';
import { activeRide, finishRide } from './ride';
import { ConfirmButton } from './ConfirmButton';
import { Icon } from './Icon';
import { KIND_LABELS, powerStatus, speedForPower, targetWatts } from '../core/workout';
import { WorkoutProfile } from './WorkoutProfile';
import type { RideView } from './ride';
import { unlockAudio } from '../io/audio';
import { getSensors } from '../io/ble';
import { gradeAt, positionAt, remainingGain } from '../core/gpx';
import type { Route, RouteState } from '../core/types';
import { RouteProfile, RouteTrace } from './RouteViews';

function gradeColor(g: number): string {
  if (g < 2) return 'var(--z2)';
  if (g < 5) return 'var(--z3)';
  if (g < 8) return 'var(--z4)';
  return 'var(--z5)';
}

function RoutePanel({ route, rs, level, advice, onSetLevel }:
  { route: Route; rs: RouteState; level: number; advice: number; onSetLevel: (n: number) => void }) {
  if (rs.done) {
    return <div class="card wk"><b>{route.name} : route terminée</b><div class="small muted">{fmtKm(route.distanceM)} km bouclés. L'enregistrement continue en roue libre. Touche « Terminer » quand tu veux.</div></div>;
  }
  const grade = gradeAt(route, rs.distM);
  const here = positionAt(route, rs.distM);
  return (
    <div class="card wk">
      <div class="wk-top">
        <span class="wk-name" style={`color:${gradeColor(grade)}`}>{fmtNum(grade)} %</span>
        {advice !== level
          ? <button class="primary mini" onClick={() => onSetLevel(advice)}>Passe au niveau {advice}</button>
          : <span class="small st-ok" style="font-weight:600;display:inline-flex;gap:4px;align-items:center"><Icon name="check" size={16} stroke={2.4} />Niveau {level}</span>}
      </div>
      <div style="margin-top:6px"><RouteProfile points={route.points} pos={rs.distM} height={60} /></div>
      <div style="display:flex;gap:10px;align-items:center;margin-top:6px">
        <div style="flex:1" class="small">
          <div class="row"><span class="muted">Parcouru</span><b>{fmtKm(rs.distM)} / {fmtKm(route.distanceM)} km</b></div>
          <div class="row"><span class="muted">D+ restant</span><b>{Math.round(remainingGain(route, rs.distM))} m</b></div>
          <div class="row"><span class="muted">Altitude</span><b>{Math.round(here.ele)} m</b></div>
          <div class="row"><span class="muted">Vitesse route</span><b>{fmtNum(rs.v * 3.6)} km/h</b></div>
        </div>
        <RouteTrace points={route.points} pos={here} size={86} />
      </div>
    </div>
  );
}

function WorkoutPanel({ v, steps, name, isRamp }: { v: RideView; steps: import('../core/types').WorkoutStep[]; name: string; isRamp?: boolean }) {
  if (v.workoutDone) {
    return <div class="card wk"><b>{name} : séance terminée</b><div class="small muted">L'enregistrement continue en roue libre. Touche « Terminer » quand tu veux.</div></div>;
  }
  const pos = v.step;
  if (!pos) return null;
  const target = targetWatts(pos.step.pct, v.ftp);
  const lvl = v.stepLevel ?? v.level;
  const speed = speedForPower(target, lvl, v.calib, v.offsetN);
  const status = v.power > 0 ? powerStatus(v.power, target) : 'low';
  const hint = v.paused || v.autoPaused ? 'En pause' : status === 'ok' ? 'Dans la cible' : status === 'low' ? 'Accélère' : 'Ralentis';
  return (
    <div class="card wk">
      <div class="wk-top">
        <span class="wk-name">{KIND_LABELS[pos.step.kind]} <span class="muted small">{pos.index + 1}/{steps.length}</span></span>
        <span class="wk-count">{fmtDuration(pos.remainingS)}</span>
      </div>
      <div class="wk-target">
        <span>Cible <b>{target} W</b> <span class="muted small">{pos.step.pct}% FTP</span></span>
        <span>Vise <b>{fmtNum(speed)}</b> km/h</span>
      </div>
      {(v.stepLevel != null || pos.step.lowCadence) && (
        <div class={'wk-level small' + (lvl !== v.level ? ' change' : '')}>
          {v.stepLevel != null && (lvl !== v.level ? <>Passe la manette sur <b>{lvl}</b></> : <>Manette : <b>{lvl}</b></>)}
          {pos.step.lowCadence && <span>{v.stepLevel != null ? ' · ' : ''}Cadence basse, 60 à 70</span>}
        </div>
      )}
      <div class={'small ' + (v.paused || v.autoPaused ? 'muted' : 'st-' + status)} style="margin-top:4px;font-weight:600">{hint}{!(v.paused || v.autoPaused) && ` (${v.power} W)`}</div>
      <div style="margin-top:8px"><WorkoutProfile steps={steps} current={pos.index} height={30} /></div>
      {isRamp && pos.step.kind === 'work' && pos.step.durationS === 60 && (
        <div class="small muted" style="margin-top:6px">Tu ne tiens plus la cible ? Pédale tranquillement quelques minutes, puis touche « Terminer » : ta FTP est calculée sur ta meilleure minute.</div>
      )}
      {pos.next && <div class="small muted" style="margin-top:6px">Ensuite : {KIND_LABELS[pos.next.kind]} {fmtDuration(pos.next.durationS)} à {targetWatts(pos.next.pct, v.ftp)} W</div>}
    </div>
  );
}

export function Ride() {
  const ride = activeRide();
  const [, force] = useState(0);
  const [error, setError] = useState('');
  const [settings] = useAsync(() => db.getSettings());
  useEffect(() => {
    if (!ride) { navigate('/'); return; }
    return ride.subscribe(() => force((n) => n + 1));
  }, [ride]);
  // écran de séance toujours sombre : lisible de loin, moins d'éblouissement, moins de batterie
  useEffect(() => {
    document.documentElement.classList.add('cockpit');
    return () => document.documentElement.classList.remove('cockpit');
  }, []);
  if (!ride) return null;
  const v = ride.view();
  const zone = v.hr != null && settings ? hrZone(v.hr, settings.hrMax) : null;
  const status = v.paused ? 'En pause' : v.autoPaused ? 'Pause auto (roue arrêtée)' : null;
  const pz = v.power > 0 ? powerZone(v.power, v.ftp) : null;

  const sensorChip = (label: string, st: string) => (
    <span class="chip"><span class={'dot ' + st} />{label}</span>
  );

  return (
    <div class="ride">
      <div class="ride-top">
        <div style="display:flex;gap:12px">
          {sensorChip('Vitesse', v.speedState)}
          {v.hrState !== 'deconnecte' && sensorChip('Cardio', v.hrState)}
          {getSensors().state('cadence') !== 'deconnecte' && sensorChip('Cadence', getSensors().state('cadence'))}
        </div>
        <div>
          <div class="ride-time" aria-label="Temps de séance">{fmtDuration(v.elapsedS)}</div>
          {status && <span class="ride-status">{status}</span>}
        </div>
      </div>
      {(v.speedState === 'reconnexion' || v.hrState === 'reconnexion') && (
        <div class="banner small">Reconnexion {v.speedState === 'reconnexion' ? 'du capteur de vitesse' : 'de la ceinture'} en cours. L'enregistrement continue.</div>
      )}
      {ride.recorder.route && ride.recorder.routeState && settings && (
        <RoutePanel route={ride.recorder.route} rs={ride.recorder.routeState} level={v.level} advice={v.routeAdvice ?? v.level}
          onSetLevel={(n) => { unlockAudio(); ride.setLevel(n); }} />
      )}
      {ride.recorder.workout && <WorkoutPanel v={v} steps={ride.recorder.workout.steps} name={ride.recorder.workout.name} isRamp={ride.recorder.workout.id === 'preset-ftp-ramp'} />}
      <div class="ride-hero" style={`--zc:${pz != null ? `var(--p${pz + 1})` : 'var(--ink-3)'}`}>
        <div class="l">Puissance estimée</div>
        <div class="v">{v.power}<small>W</small></div>
        <div class="zone-strip" aria-label={pz != null ? POWER_ZONE_NAMES[pz] : 'Roue arrêtée'}>
          {POWER_ZONE_NAMES.map((_, i) => <i class={i === pz ? 'on' : ''} style={`--c:var(--p${i + 1})`} />)}
        </div>
        <div class="zone-name">{pz != null ? POWER_ZONE_NAMES[pz] : 'Roue arrêtée'}</div>
      </div>
      <div class="metrics">
        <div class="stat big">
          <div class="v" style="color:var(--speed)">{fmtNum(v.speed)}<small>km/h</small></div>
          <div class="l">{v.cadence != null ? `Vitesse, ${v.cadence} tr/min` : 'Vitesse'}</div>
        </div>
        <div class="stat big"><div class="v">{fmtKm(v.distanceM)}<small>km</small></div><div class="l">Distance</div></div>
        <div class="stat big">
          <div class="v" style={`color:${zone != null ? `var(--z${zone + 1})` : 'var(--hr)'}`}>{v.hr ?? '–'}{v.hr != null && <small>bpm</small>}</div>
          <div class="l" style={v.hrContactLost ? 'color:var(--warn)' : ''}>{v.hrContactLost ? 'Contact perdu : humidifie les électrodes' : zone != null ? ZONE_NAMES[zone] : v.hrState === 'deconnecte' ? 'Cardio non connectée' : 'Fréquence cardiaque'}</div>
        </div>
        <div class="stat big level">
          <div class="l">Niveau de la manette</div>
          <div class="row">
            <button aria-label="Niveau moins" onClick={() => { unlockAudio(); ride.setLevel(v.level - 1); }} disabled={v.level <= 1}><Icon name="minus" size={20} /></button>
            <div class="v">{v.level}</div>
            <button aria-label="Niveau plus" onClick={() => { unlockAudio(); ride.setLevel(v.level + 1); }} disabled={v.level >= 8}><Icon name="plus" size={20} /></button>
          </div>
        </div>
      </div>
      <div class="ride-actions">
        <button onClick={() => { unlockAudio(); ride.togglePause(); }}>
          <Icon name={v.paused ? 'player-play' : 'player-pause'} size={20} />{v.paused ? 'Reprendre' : 'Pause'}
        </button>
        <ConfirmButton class="danger" confirmLabel="Confirmer la fin" onConfirm={async () => {
          try {
            const s = await finishRide();
            navigate(s ? '/historique/' + s.id : '/');
          } catch (e) {
            setError("La séance n'a pas pu être enregistrée (" + (e as Error).message + '). Elle continue : réessaie « Terminer ».');
          }
        }}>Terminer</ConfirmButton>
      </div>
      {error && <p class="small" style="color:var(--bad)">{error}</p>}
      <a class="btn block" style="border:0;background:none;color:var(--ink-2)" href="#/connexion">Capteurs et étalonnage</a>
    </div>
  );
}
