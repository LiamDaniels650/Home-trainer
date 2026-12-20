/** Appels à OpenRouter, modèles gratuits uniquement. La clé reste dans l'appareil (IndexedDB). */
import { FREE_ROUTER, cleanAnswer, isFreeModel, type ChatMessage } from '../core/ai';

const API = 'https://openrouter.ai/api/v1';

export type AiErrorKind = 'cle' | 'quota' | 'reseau' | 'indisponible' | 'modele';

export class AiError extends Error {
  constructor(message: string, readonly kind: AiErrorKind) { super(message); }
}

type Fetch = typeof fetch;

export interface AskOptions {
  fetchFn?: Fetch;
  /** appelé à chaque requête envoyée (compteur du jour) */
  onRequest?: () => void;
  signal?: AbortSignal;
  /** pause avant un nouvel essai (remplaçable dans les tests) */
  sleep?: (ms: number) => Promise<void>;
}

const QUOTA_DAY = "Limite du jour atteinte pour les modèles gratuits (50 demandes par jour sans crédits). Ça repart demain.";
const BUSY = 'Les modèles gratuits sont saturés en ce moment. Réessaie dans une minute.';

async function post(fetchFn: Fetch, key: string, model: string, messages: ChatMessage[], signal?: AbortSignal): Promise<Response> {
  try {
    return await fetchFn(`${API}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages, temperature: 0.6, max_tokens: 1500 }),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new AiError("Impossible de joindre OpenRouter. Vérifie ta connexion internet.", 'reseau');
  }
}

/**
 * Pose la question au modèle choisi ; s'il est saturé ou indisponible, passe au routeur gratuit d'OpenRouter.
 * Refuse tout modèle payant.
 */
export async function askAi(key: string, model: string, messages: ChatMessage[], o: AskOptions = {}): Promise<{ text: string; model: string }> {
  if (!key.trim()) throw new AiError('Ajoute ta clé OpenRouter dans les Réglages.', 'cle');
  if (!isFreeModel(model)) throw new AiError('Seuls les modèles gratuits (nom finissant par « :free ») sont autorisés.', 'modele');
  const fetchFn = o.fetchFn ?? fetch.bind(globalThis);
  // modèle choisi puis routeur gratuit ; avec le routeur seul, un second essai après une courte pause
  const candidates = model.trim() === FREE_ROUTER ? [FREE_ROUTER, FREE_ROUTER] : [model.trim(), FREE_ROUTER];
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let last: AiError = new AiError(BUSY, 'indisponible');
  for (const [k, m] of candidates.entries()) {
    if (k > 0 && last.kind === 'indisponible') await sleep(1500);
    o.onRequest?.();
    const res = await post(fetchFn, key.trim(), m, messages, o.signal);
    const data = await res.json().catch(() => null) as { choices?: { message?: { content?: string | null } }[]; model?: string; error?: { message?: string; code?: number } } | null;
    if (res.status === 401 || res.status === 403) throw new AiError('Clé OpenRouter refusée. Vérifie-la dans les Réglages (ou crée-en une nouvelle).', 'cle');
    if (res.status === 402) throw new AiError('OpenRouter demande des crédits pour cette requête : garde un modèle gratuit.', 'modele');
    if (res.status === 429) {
      const msg = (data?.error?.message ?? '').toLowerCase();
      if (msg.includes('per-day') || msg.includes('per day') || msg.includes('daily')) throw new AiError(QUOTA_DAY, 'quota');
      last = new AiError(BUSY, 'indisponible');
      continue;
    }
    if (!res.ok) { last = new AiError(`OpenRouter ne répond pas correctement (${res.status}). Réessaie plus tard.`, 'indisponible'); continue; }
    const text = cleanAnswer(data?.choices?.[0]?.message?.content ?? '');
    if (!text) { last = new AiError("Le modèle n'a rien répondu. Réessaie.", 'indisponible'); continue; }
    return { text, model: data?.model ?? m };
  }
  throw last;
}

/** Vérifie la clé sans consommer de demande. */
export async function checkKey(key: string, fetchFn: Fetch = fetch.bind(globalThis)): Promise<{ ok: true; freeTier?: boolean } | { ok: false; message: string }> {
  try {
    const res = await fetchFn(`${API}/key`, { headers: { Authorization: `Bearer ${key.trim()}` } });
    if (res.status === 401 || res.status === 403) return { ok: false, message: 'Clé refusée par OpenRouter.' };
    if (!res.ok) return { ok: false, message: `OpenRouter a répondu ${res.status}.` };
    const d = await res.json().catch(() => null) as { data?: { is_free_tier?: boolean } } | null;
    return { ok: true, freeTier: d?.data?.is_free_tier };
  } catch {
    return { ok: false, message: 'Impossible de joindre OpenRouter.' };
  }
}
