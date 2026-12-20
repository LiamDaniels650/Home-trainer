import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, test } from 'vitest';
import { FREE_ROUTER, athleteContext, buildMessages, cleanAnswer, isFreeModel, sessionPrompt, weekKey } from '../src/core/ai';
import { askAi, checkKey } from '../src/io/openrouter';
import * as db from '../src/io/db';
import type { CoachInput } from '../src/core/plan';
import type { Session } from '../src/core/types';
import { guided } from './helpers-session';

const at = (mo: number, d: number, h = 18) => new Date(2026, mo - 1, d, h);
function ride(date: Date, np = 150): Session {
  return {
    id: 'x' + date.getTime(), startedAt: date.toISOString(), ftp: 170, samples: [], feeling: 6, comment: 'jambes lourdes',
    summary: { durationS: 3600, distanceM: 30000, avgSpeed: 30, maxSpeed: 40, avgHr: 145, maxHr: 170, avgPower: 140, maxPower: 300,
      best: { '5': 400, '60': 220, '300': null, '1200': null }, hrZonesS: [60, 600, 1200, 600, 60], np },
  } as Session;
}
const input = (o: Partial<CoachInput> = {}): CoachInput => ({ days: [2, 4, 6, 0], start: at(12, 1, 8), sessions: [ride(at(12, 15))], outdoor: [], strength: [], ftp: 170, away: [], ...o });

describe('modèles gratuits seulement', () => {
  test('routeur gratuit et modèles « :free » acceptés, le reste refusé', () => {
    expect(isFreeModel(FREE_ROUTER)).toBe(true);
    expect(isFreeModel('meta-llama/llama-3.3-70b-instruct:free')).toBe(true);
    expect(isFreeModel('openai/gpt-4o')).toBe(false);
    expect(isFreeModel('openrouter/auto')).toBe(false);
    expect(isFreeModel('free')).toBe(false);
  });
});

describe('textes envoyés au modèle', () => {
  test('contexte : profil, forme, conseil du jour et activités récentes', () => {
    const c = athleteContext(input(), { hrMax: 184, riderKg: 70 }, at(12, 17, 9));
    expect(c).toContain('FTP 170 W (2,43 W/kg');
    expect(c).toContain('FC max 184');
    expect(c).toMatch(/Forme \(CTL\) \d+/);
    expect(c).toContain('2026-12-15 · séance libre');
    expect(c).toContain('ressenti 6/10');
    expect(c).toContain('« jambes lourdes »');
    expect(c).toContain("Conseil de l'app aujourd'hui");
  });
  test('activités de plus de 14 jours ignorées', () => {
    const c = athleteContext(input({ sessions: [ride(at(11, 20))] }), { hrMax: 184 }, at(12, 17, 9));
    expect(c).toContain('- aucune');
  });
  test('analyse de séance : efforts et fois précédente', () => {
    const s = guided({ ftp: 170, steps: [{ durationS: 600, kind: 'work', pct: 95 }, { durationS: 300, kind: 'rest', pct: 50 }], results: [{ w: 150, s: 600 }, { w: 90, s: 300 }] });
    const p = sessionPrompt(s, 170, ride(at(12, 1)));
    expect(p).toContain('effort 1 : 162 W → 150 W');
    expect(p).toContain('Fois précédente');
  });
  test('conversation : consignes en tête, derniers échanges seulement', () => {
    const h = Array.from({ length: 20 }, (_, k) => ({ role: (k % 2 ? 'assistant' : 'user') as 'user' | 'assistant', content: String(k) }));
    const m = buildMessages('ctx', h);
    expect(m[0].role).toBe('system');
    expect(m[0].content).toContain('ctx');
    expect(m).toHaveLength(13);
    expect(m.at(-1)!.content).toBe('19');
  });
  test('raisonnement interne retiré', () => {
    expect(cleanAnswer('<think>bla</think>\n Bonne séance.')).toBe('Bonne séance.');
    expect(cleanAnswer('bla bla</think>Ok')).toBe('Ok');
  });
  test('clé de semaine = lundi', () => {
    expect(weekKey(at(12, 20))).toBe('2026-12-14');
    expect(weekKey(at(12, 21))).toBe('2026-12-21');
  });
});

type Reply = { status: number; body: unknown };
function fakeFetch(replies: Reply[]) {
  const calls: { url: string; body: { model: string } }[] = [];
  const fn = (async (url: string, init?: RequestInit) => {
    calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : null });
    const r = replies.shift()!;
    return new Response(JSON.stringify(r.body), { status: r.status });
  }) as unknown as typeof fetch;
  return { fn, calls };
}
const ok = (content: string) => ({ status: 200, body: { model: 'm:free', choices: [{ message: { content } }] } });
const msgs = [{ role: 'user' as const, content: 'salut' }];

describe('OpenRouter', () => {
  test('réponse du modèle choisi', async () => {
    const f = fakeFetch([ok('Salut !')]);
    const r = await askAi('k', 'a/b:free', msgs, { fetchFn: f.fn });
    expect(r.text).toBe('Salut !');
    expect(f.calls[0].body.model).toBe('a/b:free');
  });
  test('routeur gratuit saturé : un second essai après une pause', async () => {
    const f = fakeFetch([{ status: 429, body: { error: { message: 'Rate limit exceeded upstream' } } }, ok('Ok')]);
    const waits: number[] = [];
    expect((await askAi('k', FREE_ROUTER, msgs, { fetchFn: f.fn, sleep: async (ms) => { waits.push(ms); } })).text).toBe('Ok');
    expect(f.calls.map((c) => c.body.model)).toEqual([FREE_ROUTER, FREE_ROUTER]);
    expect(f.calls[0].body).not.toHaveProperty('max_tokens');
    expect(waits).toEqual([1500]);
  });
  test('modèle saturé (429) : passe au routeur gratuit', async () => {
    const f = fakeFetch([{ status: 429, body: { error: { message: 'Rate limit exceeded upstream' } } }, ok('Ok')]);
    let n = 0;
    expect((await askAi('k', 'a/b:free', msgs, { fetchFn: f.fn, onRequest: () => n++, sleep: async () => {} })).text).toBe('Ok');
    expect(f.calls[1].body.model).toBe(FREE_ROUTER);
    expect(n).toBe(2);
  });
  test('limite du jour : message clair, pas de nouvel essai', async () => {
    const f = fakeFetch([{ status: 429, body: { error: { message: 'Rate limit exceeded: free-models-per-day' } } }]);
    await expect(askAi('k', 'a/b:free', msgs, { fetchFn: f.fn })).rejects.toMatchObject({ kind: 'quota' });
    expect(f.calls).toHaveLength(1);
  });
  test('clé refusée', async () => {
    const f = fakeFetch([{ status: 401, body: {} }]);
    await expect(askAi('k', FREE_ROUTER, msgs, { fetchFn: f.fn })).rejects.toMatchObject({ kind: 'cle' });
  });
  test('modèle payant refusé sans appel', async () => {
    const f = fakeFetch([]);
    await expect(askAi('k', 'openai/gpt-4o', msgs, { fetchFn: f.fn })).rejects.toMatchObject({ kind: 'modele' });
    expect(f.calls).toHaveLength(0);
  });
  test('réponse vide partout : erreur', async () => {
    const f = fakeFetch([ok(''), ok('<think>x</think>'), { status: 200, body: { choices: [{ message: { content: null }, finish_reason: 'length' }] } }]);
    await expect(askAi('k', 'a/b:free', msgs, { fetchFn: f.fn, sleep: async () => {} })).rejects.toMatchObject({ kind: 'indisponible', message: expect.stringContaining('fin : length') });
    expect(f.calls).toHaveLength(3);
  });
  test('réponse en morceaux, ou vide puis correcte au nouvel essai', async () => {
    const parts = { status: 200, body: { choices: [{ message: { content: [{ type: 'text', text: 'Bon ' }, { type: 'text', text: 'travail.' }] } }] } };
    expect((await askAi('k', FREE_ROUTER, msgs, { fetchFn: fakeFetch([parts]).fn })).text).toBe('Bon travail.');
    expect((await askAi('k', FREE_ROUTER, msgs, { fetchFn: fakeFetch([ok(''), ok('Ok')]).fn, sleep: async () => {} })).text).toBe('Ok');
  });
  test('vérification de la clé', async () => {
    expect(await checkKey('k', fakeFetch([{ status: 200, body: { data: { is_free_tier: true } } }]).fn)).toEqual({ ok: true, freeTier: true });
    expect((await checkKey('k', fakeFetch([{ status: 401, body: {} }]).fn)).ok).toBe(false);
  });
});

describe('stockage', () => {
  beforeEach(async () => { await db._closeForTests(); globalThis.indexedDB = new IDBFactory(); });
  test('la clé reste hors des sauvegardes exportées', async () => {
    await db.saveAiConfig({ key: 'sk-or-secret', model: FREE_ROUTER });
    expect((await db.getAiConfig())?.key).toBe('sk-or-secret');
    expect(await db.exportAll()).not.toContain('sk-or-secret');
  });
  test("compteur du jour, remis à zéro le lendemain", async () => {
    await db.aiCountToday('2026-12-20', 1);
    expect(await db.aiCountToday('2026-12-20', 1)).toBe(2);
    expect(await db.aiCountToday('2026-12-21')).toBe(0);
  });
  test("l'analyse d'une séance disparaît avec la séance", async () => {
    await db.saveSession(ride(at(12, 15)));
    const id = 'x' + at(12, 15).getTime();
    await db.saveAiText('note:' + id, { text: 'a' });
    await db.deleteSession(id);
    expect(await db.getAiText('note:' + id)).toBeNull();
  });
});
