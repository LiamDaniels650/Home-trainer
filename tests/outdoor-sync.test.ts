import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import * as db from '../src/io/db';
import { SYNC_EVERY_MS, syncOutdoor } from '../src/io/outdoorSync';

const NOW = Date.parse('2026-12-19T12:00:00Z');
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const ride = (id: number, start: string) => ({ id, name: `S${id}`, sport_type: 'Ride', start_date: start, moving_time: 3600, distance: 30000, total_elevation_gain: 100 });
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(async () => {
  await db._closeForTests();
  globalThis.indexedDB = new IDBFactory();
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

const connect = (scopes: string[]) => db.saveSettings({ ...db.DEFAULT_SETTINGS, strava: { clientId: '1', clientSecret: 's', accessToken: 'tok', refreshToken: 'r', expiresAt: NOW / 1000 + 9999, scopes } });

test('Strava non connecté ou sans droit de lecture : rien', async () => {
  expect(await syncOutdoor(true, NOW)).toEqual({ status: 'off' });
  await connect(['activity:write']);
  expect(await syncOutdoor(true, NOW)).toEqual({ status: 'no-read' });
  expect(fetchMock).not.toHaveBeenCalled();
});

test('premier import sur 90 jours, puis pas avant 6 h, puis depuis la dernière sortie', async () => {
  vi.spyOn(Date, 'now').mockReturnValue(NOW);
  await connect(['activity:write', 'activity:read_all']);
  fetchMock.mockResolvedValueOnce(json([ride(1, '2026-12-10T08:00:00Z'), ride(2, '2026-12-14T08:00:00Z')]));
  expect(await syncOutdoor(false, NOW)).toEqual({ status: 'ok', added: 2, total: 2 });
  expect(fetchMock.mock.calls[0][0]).toContain(`after=${NOW / 1000 - 90 * 86400}`);
  expect((await db.listOutdoor()).map((r) => r.id)).toEqual([2, 1]);

  expect(await syncOutdoor(false, NOW + 3600_000)).toEqual({ status: 'skip' });

  fetchMock.mockResolvedValueOnce(json([ride(2, '2026-12-14T08:00:00Z'), ride(3, '2026-12-20T08:00:00Z')]));
  expect(await syncOutdoor(false, NOW + SYNC_EVERY_MS)).toEqual({ status: 'ok', added: 1, total: 3 });
  expect(fetchMock.mock.calls[1][0]).toContain(`after=${Date.parse('2026-12-14T08:00:00Z') / 1000 - 7 * 86400}`);
  vi.restoreAllMocks();
});

test('erreur Strava : message, la date du dernier import ne bouge pas', async () => {
  await connect(['activity:read_all', 'activity:write']);
  fetchMock.mockResolvedValueOnce(json({}, 500));
  const r = await syncOutdoor(true, NOW);
  expect(r.status).toBe('error');
  expect(await db.getOutdoorSyncAt()).toBe(0);
});
