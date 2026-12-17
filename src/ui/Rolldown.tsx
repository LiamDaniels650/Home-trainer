import { useEffect, useRef, useState } from 'preact/hooks';
import { WheelTracker } from '../core/csc';
import {
  ROLLDOWN_FROM_KMH, ROLLDOWN_TO_KMH, ROLLDOWN_WARN_RATIO, analyseRolldown, frictionOffset, offsetWatts, type CscEvent,
} from '../core/rolldown';
import { beep, unlockAudio } from '../io/audio';
import { getSensors } from '../io/ble';
import * as db from '../io/db';
import { keepAwake } from '../io/wakelock';
import { ConfirmButton } from './ConfirmButton';
import { fmtDuration, fmtNum } from './format';
import { useAsync } from './hooks';
import { Back, Stat } from './kit';
import { Icon } from './Icon';
import { activeRide } from './ride';

const LAUNCH_KMH = 35;
const MAX_COAST_S = 30;

type Phase = 'intro' | 'warmup' | 'launch' | 'coast' | 'result';
const WARMUP_S = 600;

/** Texte d'état de l'étalonnage, pour les écrans Capteurs et Réglages. */
export function calibrationStatus(s: db.Settings): string {
  if (!s.rolldown) return "Pas encore d'étalonnage : fais un test de roue libre pour corriger le serrage du rouleau.";
  const w = offsetWatts(s.offsetN, 30);
  const date = new Date(s.rolldown.lastDate ?? s.rolldown.refDate).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  if (!s.rolldown.lastDate) return `Référence enregistrée (${date}). Aucune correction appliquée.`;
  return `Correction en cours : ${w >= 0 ? '+' : ''}${w} W à 30 km/h (test du ${date}).`;
}

export function Rolldown() {
  const [settings, reload] = useAsync(() => db.getSettings());
  const [phase, setPhase] = useState<Phase>('intro');
  const [speed, setSpeed] = useState(0);
  const [runs, setRuns] = useState<number[]>([]);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const events = useRef<CscEvent[]>([]);
  const warmEnd = useRef(0);
  const [warmLeft, setWarmLeft] = useState(0);
  const phaseRef = useRef<Phase>('intro');
  const go = (p: Phase) => { phaseRef.current = p; setPhase(p); };

  const sensors = getSensors();
  const connected = sensors.state('speed') === 'connecte';
  const level = settings?.rolldown?.level ?? 1;

  useEffect(() => {
    if (!settings) return;
    const tracker = new WheelTracker(settings.circumferenceMm);
    let above = 0, coastStart = 0, slow = 0;
    const off = sensors.onCsc((r) => {
      if (r.wheelRevs == null || r.wheelTime == null) return; // données de cadence seules
      tracker.update(r.wheelRevs, r.wheelTime, Date.now());
      if (phaseRef.current === 'launch' || phaseRef.current === 'coast') events.current.push({ revs: r.wheelRevs, time1024: r.wheelTime });
    });
    const timer = setInterval(() => {
      const now = Date.now();
      const v = tracker.speedKmh(now);
      setSpeed(v);
      if (phaseRef.current === 'warmup') {
        const left = Math.max(0, Math.round((warmEnd.current - now) / 1000));
        setWarmLeft(left);
        if (left <= 3 && left > 0) beep(880, 0.12);
        if (left === 0) { beep(1320, 0.5); events.current = []; go('launch'); }
      } else if (phaseRef.current === 'launch') {
        above = v >= LAUNCH_KMH ? above + 1 : 0;
        if (above >= 2) { beep(1320, 0.6); coastStart = now; slow = 0; go('coast'); }
      } else if (phaseRef.current === 'coast') {
        slow = v < ROLLDOWN_TO_KMH - 2 ? slow + 1 : 0;
        if (slow >= 2 || now - coastStart > MAX_COAST_S * 1000) finish();
      }
    }, 1000);
    return () => { off(); clearInterval(timer); };
  }, [settings]);

  function finish() {
    const r = analyseRolldown(events.current, settings!.circumferenceMm);
    events.current = [];
    if (r.ok) { setRuns((x) => [...x, r.durationS]); setError(''); beep(880, 0.2); } else setError(r.reason);
    go('result');
  }

  function warmup() {
    unlockAudio();
    void keepAwake();
    setError('');
    setSaved('');
    warmEnd.current = Date.now() + WARMUP_S * 1000;
    setWarmLeft(WARMUP_S);
    go('warmup');
  }

  function start() {
    unlockAudio();
    void keepAwake();
    events.current = [];
    setError('');
    setSaved('');
    go('launch');
  }

  if (!settings) return null;
  const ref = settings.rolldown;
  const mean = runs.length ? runs.reduce((a, b) => a + b, 0) / runs.length : null;
  const spread = runs.length > 1 ? (Math.max(...runs) - Math.min(...runs)) / (mean as number) : 0;
  const offsetN = ref && mean != null ? frictionOffset(ref.refS, mean, ref.level) : null;
  const ratio = ref && mean != null ? mean / ref.refS - 1 : 0;

  return (
    <div>
      <Back href="#/parametres" label="Réglages" />
      <h1>Étalonnage</h1>
      <div class="card list-row" style="padding:14px 16px">
        <span class={'avatar' + (settings.rolldown ? ' on' : '')}><Icon name="adjustments" size={20} /></span>
        <div class="small" style="flex:1">{calibrationStatus(settings)}</div>
      </div>

      {activeRide() ? (
        <p class="banner small">Termine d'abord la séance en cours.</p>
      ) : phase === 'intro' || (phase === 'result' && !runs.length) ? (
        <>
          <div class="card">
            <span class="card-title">Comment faire</span>
            <ol class="steps">
              <li>Échauffe-toi <b>10 minutes</b> : un pneu froid freine plus.</li>
              <li>Mets la manette du Novo Force sur le <b>niveau {level}</b>{ref ? ' (comme pour ta référence)' : ''}.</li>
              <li>Quand l'app le demande, accélère au-dessus de <b>{LAUNCH_KMH} km/h</b>.</li>
              <li>Au bip, <b>arrête complètement de pédaler</b> et laisse la roue ralentir seule.</li>
            </ol>
            <p class="small muted" style="margin-bottom:0">
              {ref
                ? "L'app compare la roue libre à ta référence et corrige la puissance de tes prochaines séances."
                : 'Ce premier test sert de référence : ton réglage habituel est considéré comme celui d\'Elite.'}
            </p>
          </div>
          {error && <p class="small" style="color:var(--bad)">{error}</p>}
          {!connected && <p class="banner small">Connecte d'abord ton capteur de vitesse : <a href="#/connexion">Capteurs</a>.</p>}
          <button class="primary block" disabled={!connected} onClick={warmup}><Icon name="clock" size={18} /> Échauffement de 10 min, puis test</button>
          <button class="block" disabled={!connected} onClick={start}>Déjà échauffé : démarrer le test</button>
        </>
      ) : phase === 'warmup' ? (
        <div class="card" style="text-align:center;padding-top:22px">
          <div class="small muted">Échauffement, manette sur le niveau {level}</div>
          <div class="ride-big"><div class="v" style="color:var(--ink)">{fmtDuration(warmLeft)}</div><div class="l">avant le test</div></div>
          <div class="activity-stats" style="justify-content:center"><Stat label="Vitesse" value={fmtNum(speed)} unit="km/h" /></div>
          <p class="small muted">Roule à allure tranquille. Au bip, l'app passe au test.</p>
          <button class="block" onClick={() => { events.current = []; go('launch'); }}>Passer l'échauffement</button>
          <button class="link block" onClick={() => go('intro')}>Annuler</button>
        </div>
      ) : phase === 'launch' || phase === 'coast' ? (
        <div class="card" style="text-align:center;padding-top:22px">
          <div class="ride-big"><div class="v" style={phase === 'coast' ? 'color:var(--ink-2)' : ''}>{fmtNum(speed)}</div><div class="l">km/h</div></div>
          {phase === 'launch'
            ? <p style="font-size:20px;font-weight:700">Accélère au-dessus de {LAUNCH_KMH} km/h</p>
            : <p style="font-size:22px;font-weight:800;color:var(--accent)">Arrête de pédaler !<br /><span class="small muted">Laisse la roue ralentir seule…</span></p>}
          <button class="block" onClick={() => { events.current = []; go(runs.length ? 'result' : 'intro'); }}>Annuler</button>
        </div>
      ) : (
        <>
          <div class="card">
            <span class="card-title">Roue libre de {ROLLDOWN_FROM_KMH} à {ROLLDOWN_TO_KMH} km/h</span>
            {runs.map((d, i) => <div class="table-row"><span style="flex:1">Test {i + 1}</span><b class="num">{fmtNum(d, 2)} s</b></div>)}
            {runs.length > 1 && spread > 0.05 && <p class="small" style="color:var(--warn)">Les tests diffèrent de {Math.round(spread * 100)} % : refais-en un pour confirmer.</p>}
            {ref && offsetN != null && (
              <>
                <div class="table-row"><span style="flex:1" class="muted">Référence</span><span class="num muted">{fmtNum(ref.refS, 2)} s</span></div>
                <p style="margin:10px 0 0">
                  {Math.abs(offsetWatts(offsetN, 30)) < 2
                    ? <b>Ton réglage est identique à ta référence.</b>
                    : <b>Ton installation freine {offsetN > 0 ? 'plus' : 'moins'} que d'habitude : {offsetN > 0 ? '+' : ''}{offsetWatts(offsetN, 30)} W à 30 km/h.</b>}
                </p>
                {Math.abs(ratio) > ROLLDOWN_WARN_RATIO && (
                  <p class="small" style="color:var(--warn)">Écart inhabituel ({Math.round(ratio * 100)} %). Vérifie que le capteur est bien en place, la pression du pneu et que le rouleau ne patine pas.</p>
                )}
              </>
            )}
          </div>
          {error && <p class="small" style="color:var(--bad)">{error}</p>}
          {saved && <p class="small" style="color:var(--ok)">{saved}</p>}
          <button class="block" disabled={!connected} onClick={start}><Icon name="refresh" size={18} /> Refaire un test{runs.length === 1 ? ' pour confirmer' : ''}</button>
          {!ref && mean != null && (
            <button class="primary block" onClick={async () => {
              await db.saveSettings({ ...settings, offsetN: 0, rolldown: { refS: mean, level, refDate: new Date().toISOString() } });
              setSaved('Référence enregistrée. Fais un test au début de tes prochaines séances.');
              setRuns([]); go('intro'); reload();
            }}>Enregistrer comme référence</button>
          )}
          {ref && offsetN != null && (
            <button class="primary block" onClick={async () => {
              await db.saveSettings({ ...settings, offsetN, rolldown: { ...ref, lastDate: new Date().toISOString(), lastS: mean! } });
              setSaved('Correction appliquée à tes prochaines séances.');
              setRuns([]); go('intro'); reload();
            }}>Appliquer la correction</button>
          )}
        </>
      )}

      {ref && (
        <ConfirmButton class="block text-danger" style="margin-top:18px" confirmLabel="Appuie encore pour effacer"
          onConfirm={async () => { await db.saveSettings({ ...settings, offsetN: 0, rolldown: undefined }); setRuns([]); go('intro'); reload(); }}>
          Effacer la référence et la correction
        </ConfirmButton>
      )}
    </div>
  );
}
