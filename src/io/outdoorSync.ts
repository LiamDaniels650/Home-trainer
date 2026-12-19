import * as db from './db';
import { canReadActivities, ensureFreshToken, fetchOutdoorRides, isStravaConnected } from './strava';

/** Import automatique au plus toutes les 6 h. */
export const SYNC_EVERY_MS = 6 * 3600 * 1000;
const DAY_S = 86400;
/** premier import : 90 derniers jours */
const FIRST_DAYS = 90;
/** les imports suivants relisent une semaine avant la dernière sortie connue (sorties envoyées en retard depuis la montre) */
const OVERLAP_DAYS = 7;

export type SyncResult =
  | { status: 'off' }
  | { status: 'no-read' }
  | { status: 'skip' }
  | { status: 'ok'; added: number; total: number }
  | { status: 'error'; message: string };

let running: Promise<SyncResult> | null = null;

/** Importe les sorties dehors depuis Strava. Sans `force`, ne fait rien si le dernier import a moins de 6 h. */
export function syncOutdoor(force = false, now = Date.now()): Promise<SyncResult> {
  if (!running) running = run(force, now).finally(() => { running = null; });
  return running;
}

async function run(force: boolean, now: number): Promise<SyncResult> {
  let st = await db.getSettings();
  if (!isStravaConnected(st)) return { status: 'off' };
  if (!canReadActivities(st)) return { status: 'no-read' };
  if (!force && now - (await db.getOutdoorSyncAt()) < SYNC_EVERY_MS) return { status: 'skip' };
  try {
    const fresh = await ensureFreshToken(st);
    if (fresh !== st) await db.saveSettings((st = fresh));
    const known = await db.listOutdoor();
    const nowS = now / 1000;
    const after = known.length
      ? Math.max(nowS - FIRST_DAYS * DAY_S, Date.parse(known[0].startedAt) / 1000 - OVERLAP_DAYS * DAY_S)
      : nowS - FIRST_DAYS * DAY_S;
    const rides = await fetchOutdoorRides(st, after);
    const ids = new Set(known.map((r) => r.id));
    await db.saveOutdoor(rides);
    await db.setOutdoorSyncAt(now);
    return { status: 'ok', added: rides.filter((r) => !ids.has(r.id)).length, total: known.length + rides.filter((r) => !ids.has(r.id)).length };
  } catch (e) {
    return { status: 'error', message: (e as Error).message };
  }
}
