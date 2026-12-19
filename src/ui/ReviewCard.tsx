import { useState } from 'preact/hooks';
import { brokenRecords, feelingLabel, previousComparable } from '../core/review';
import { sessionLoad } from '../core/stats';
import type { Session } from '../core/types';
import * as db from '../io/db';
import { isStravaConnected } from '../io/strava';
import { fmtDay, fmtDuration, fmtNum } from './format';
import { Icon } from './Icon';
import { sendToStrava } from './StravaActions';

const BEST_NAMES = { '5': '5 s', '60': '1 min', '300': '5 min', '1200': '20 min' } as const;

/** Écart affiché avec son signe ; vert si mieux (plus haut, sauf pour la FC). */
function Delta({ now, before, unit, lowerIsBetter }: { now: number | null | undefined; before: number | null | undefined; unit: string; lowerIsBetter?: boolean }) {
  if (now == null || before == null) return <span class="muted">–</span>;
  const d = Math.round((now - before) * 10) / 10;
  if (d === 0) return <span class="muted">=</span>;
  const good = lowerIsBetter ? d < 0 : d > 0;
  return <span style={`color:var(${good ? '--ok' : '--warn'});font-weight:600`}>{d > 0 ? '+' : ''}{fmtNum(d)} {unit}</span>;
}

/** Résumé de fin de séance : records, charge, comparaison, ressenti. Disparaît une fois validé. */
export function ReviewCard({ session, all, settings, onDone }: { session: Session; all: Session[]; settings: db.Settings; onDone: () => void }) {
  const [feeling, setFeeling] = useState<number | undefined>(session.feeling);
  const [comment, setComment] = useState(session.comment ?? '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const records = brokenRecords(session, all);
  const prev = previousComparable(session, all);
  const ftp = session.ftp ?? settings.ftp;
  const load = sessionLoad(session, ftp);
  const auto = !!settings.stravaAuto && isStravaConnected(settings) && !session.stravaId;
  const m = session.summary, pm = prev?.summary;
  const kind = session.route ? 'la même route' : session.workout ? 'la même séance' : 'une séance libre de durée proche';
  const routeKmh = (s: Session) => (s.route && s.summary.durationS > 0 ? (s.route.routeDistM / s.summary.durationS) * 3.6 : null);

  async function validate() {
    setBusy(true);
    setErr('');
    const reviewed: Session = { ...session, pendingReview: false, feeling, comment: comment.trim() || undefined };
    await db.saveSession(reviewed);
    if (auto) {
      try {
        const r = await sendToStrava(reviewed);
        if (r.virtualError) setErr(r.virtualError);
      } catch (e) {
        setErr(`Résumé enregistré, mais l'envoi sur Strava a échoué : ${(e as Error).message}`);
        setBusy(false);
        onDone();
        return;
      }
    }
    setBusy(false);
    onDone();
  }

  return (
    <div class="card review">
      <span class="card-title">Résumé de la séance</span>

      {records.length > 0 && (
        <div class="review-records">
          {records.map((r) => (
            <div class="list-row" style="padding:6px 0">
              <span class="avatar on"><Icon name="trophy" size={18} /></span>
              <span class="list-title">Record sur {BEST_NAMES[r.key]} : <span class="num">{r.watts} W</span></span>
              <span class="small muted">avant {r.previous} W</span>
            </div>
          ))}
        </div>
      )}

      <div class="small" style="margin:6px 0 10px">
        Charge <b class="num">{load}</b>
        {load >= 150 ? ', grosse séance : récupère bien.' : load >= 80 ? ', séance solide.' : load >= 40 ? ', séance modérée.' : ', séance légère.'}
      </div>

      {prev && pm ? (
        <div>
          <div class="small muted">Comparé à {kind}, {fmtDay(prev.startedAt)} :</div>
          <table class="compare">
            <tbody>
              <tr><td>Durée</td><td class="num">{fmtDuration(m.durationS)}</td><td><Delta now={m.durationS / 60} before={pm.durationS / 60} unit="min" /></td></tr>
              <tr><td>Puissance moy.</td><td class="num">{m.avgPower} W</td><td><Delta now={m.avgPower} before={pm.avgPower} unit="W" /></td></tr>
              {m.np != null && <tr><td>Puiss. normalisée</td><td class="num">{m.np} W</td><td><Delta now={m.np} before={pm.np} unit="W" /></td></tr>}
              {m.avgHr != null && <tr><td>FC moy.</td><td class="num">{m.avgHr} bpm</td><td><Delta now={m.avgHr} before={pm.avgHr} unit="bpm" lowerIsBetter={m.avgPower >= pm.avgPower} /></td></tr>}
              {session.route && <tr><td>Vitesse sur la route</td><td class="num">{fmtNum(routeKmh(session) ?? 0)} km/h</td><td><Delta now={routeKmh(session)} before={routeKmh(prev)} unit="km/h" /></td></tr>}
            </tbody>
          </table>
        </div>
      ) : (
        <div class="small muted">Première fois que tu fais {kind === 'une séance libre de durée proche' ? 'une séance libre de cette durée' : kind.replace('la même', 'cette')} : la prochaine sera comparée à celle-ci.</div>
      )}

      <label>Ressenti {feeling ? <b>: {feeling}/10, {feelingLabel(feeling)}</b> : '(1 très facile, 10 épuisant)'}</label>
      <div class="feel" role="radiogroup" aria-label="Ressenti">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
          <button role="radio" aria-checked={feeling === v} class={feeling === v ? 'on' : ''} onClick={() => setFeeling(v)}>{v}</button>
        ))}
      </div>
      <label>Commentaire</label>
      <textarea rows={2} placeholder="Sensations, jambes, sommeil…" value={comment} onInput={(e) => setComment(e.currentTarget.value)} />

      <button class="primary block" disabled={busy} onClick={validate}>
        {busy ? 'Envoi sur Strava…' : auto ? <><Icon name="upload" size={18} /> Valider et envoyer sur Strava</> : <><Icon name="check" size={18} /> Valider</>}
      </button>
      {err && <p class="small" style="color:var(--bad);margin:8px 0 0">{err}</p>}
    </div>
  );
}
