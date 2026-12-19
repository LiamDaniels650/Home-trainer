import { useState } from 'preact/hooks';
import { toTcx } from '../core/tcx';
import { Icon } from './Icon';
import type { Session } from '../core/types';
import * as db from '../io/db';
import { shareFile } from '../io/files';
import { ensureFreshToken, isStravaConnected, setVirtualRide, uploadSession } from '../io/strava';
import { stravaDescription } from '../core/review';
import { sessionLoad } from '../core/stats';

export function tcxName(s: Session): string {
  return `home-trainer-${s.startedAt.slice(0, 16).replace(/[:T]/g, '-')}.tcx`;
}

/** Strava connecté, jeton rafraîchi si besoin. */
async function freshSettings(): Promise<db.Settings> {
  let st = await db.getSettings();
  if (!isStravaConnected(st)) throw new Error('Strava n\'est pas encore connecté : va dans Réglages → Strava.');
  const f = await ensureFreshToken(st);
  if (f !== st) await db.saveSettings((st = f));
  return st;
}

/**
 * Envoie la séance sur Strava (avec le ressenti et le commentaire en description) et l'enregistre avec son numéro d'activité.
 * Séance sur route : passage en « Vélo virtuel » ; s'il échoue, la séance est quand même envoyée (`virtualError`).
 */
export async function sendToStrava(session: Session): Promise<{ saved: Session; duplicate?: boolean; virtualError?: string }> {
  const st = await freshSettings();
  const desc = stravaDescription(session, sessionLoad(session, st.ftp));
  const { activityId, duplicate } = await uploadSession(session, st, desc);
  let saved: Session = { ...session, stravaId: activityId };
  await db.saveSession(saved);
  if (session.route) {
    try {
      await setVirtualRide(activityId, st);
      saved = { ...saved, stravaVirtual: true };
      await db.saveSession(saved);
    } catch (e) {
      return { saved, duplicate, virtualError: (e as Error).message };
    }
  }
  return { saved, duplicate };
}

export function StravaActions({ session, reload }: { session: Session; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  /** Séance sur route : passage en « Vélo virtuel » (aussi après un doublon, l'opération est sans risque à répéter). */
  async function makeVirtual(st: db.Settings, activityId: number, base: Session): Promise<boolean> {
    try {
      await setVirtualRide(activityId, st);
      await db.saveSession({ ...base, stravaId: activityId, stravaVirtual: true });
      return true;
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
      return false;
    }
  }

  const fresh = freshSettings;

  async function send() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await sendToStrava(session);
      if (r.virtualError) { setMsg({ ok: false, text: r.virtualError }); reload(); return; }
      setMsg({ ok: true, text: (r.duplicate ? 'Cette séance était déjà sur Strava.' : 'Séance envoyée sur Strava.') + (session.route ? ' (Vélo virtuel)' : '') });
      reload();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  async function retryVirtual() {
    setBusy(true);
    setMsg(null);
    try {
      const st = await fresh();
      if (await makeVirtual(st, session.stravaId!, session)) setMsg({ ok: true, text: 'Séance passée en Vélo virtuel.' });
      reload();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div class="card">
      {session.stravaId ? (
        <a class="btn block" style="margin-top:0" href={`https://www.strava.com/activities/${session.stravaId}`} target="_blank" rel="noopener"><Icon name="arrow-up-right" size={18} /> Voir sur Strava</a>
      ) : (
        <button class="primary block" style="margin-top:0" disabled={busy} onClick={send}><Icon name="upload" size={18} /> {busy ? 'Envoi en cours…' : 'Envoyer sur Strava'}</button>
      )}
      {session.route && session.stravaId && !session.stravaVirtual && (
        <button class="block" disabled={busy} onClick={retryVirtual}>Passer en Vélo virtuel sur Strava</button>
      )}
      <button class="block" onClick={() => shareFile(tcxName(session), toTcx(session), 'application/vnd.garmin.tcx+xml')}><Icon name="download" size={18} /> Exporter le fichier .tcx</button>
      {msg && <p class="small" style={`color:${msg.ok ? 'var(--ok)' : 'var(--bad)'};margin:10px 0 0`}>{msg.text}</p>}
    </div>
  );
}
