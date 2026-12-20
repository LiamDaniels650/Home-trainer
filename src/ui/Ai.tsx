import { useEffect, useRef, useState } from 'preact/hooks';
import { FREE_ROUTER, WEEK_PROMPT, athleteContext, buildMessages, isFreeModel, sessionPrompt, weekKey, type ChatMessage } from '../core/ai';
import { dayKey } from '../core/metrics';
import { DEFAULT_DAYS, type CoachInput } from '../core/plan';
import { previousComparable } from '../core/review';
import type { Session } from '../core/types';
import * as db from '../io/db';
import { askAi, checkKey } from '../io/openrouter';
import { loadCoach } from './Coach';
import { useAsync } from './hooks';
import { Icon } from './Icon';
import { Back } from './kit';

const DAILY_FREE = 50;
const CHAT_KEEP = 40;

interface Note { text: string; model: string; at: string }

/** Données du coach pour l'IA (même si le plan n'est pas activé). */
async function aiInput(): Promise<{ input: CoachInput; settings: db.Settings }> {
  const { settings, input } = await loadCoach();
  if (input) return { input, settings };
  const [sessions, strength] = await Promise.all([db.listSessions(), db.listStrength()]);
  return { settings, input: { days: settings.coachDays ?? DEFAULT_DAYS, start: new Date(), sessions, outdoor: [], strength, ftp: settings.ftp, away: settings.coachAway ?? [] } };
}

/** Envoie la conversation au modèle gratuit configuré et compte la demande. */
async function ask(history: ChatMessage[], days = 14): Promise<Note> {
  const cfg = await db.getAiConfig();
  const { input, settings } = await aiInput();
  const now = new Date();
  const context = athleteContext(input, settings, now, days);
  const r = await askAi(cfg?.key ?? '', cfg?.model ?? FREE_ROUTER, buildMessages(context, history), {
    onRequest: () => { void db.aiCountToday(dayKey(now), 1); },
  });
  return { text: r.text, model: r.model, at: now.toISOString() };
}

function Paragraphs({ text }: { text: string }) {
  return <>{text.split(/\n{2,}|\n(?=[-•*] )/).map((p) => <p class="ai-text">{p.replace(/\*\*(.+?)\*\*/g, '$1').replace(/^[-•*] /, '• ')}</p>)}</>;
}

function ModelLine({ note }: { note: Note }) {
  return <div class="small muted ai-meta">Généré par {note.model.replace(/:free$/, '')} (gratuit) · à vérifier, ce n'est qu'un avis</div>;
}

/** Bloc « IA » réutilisable : texte en cache, bouton pour le générer ou le refaire. */
function AiBlock({ cacheId, title, button, build, intro }: { cacheId: string; title: string; button: string; intro?: string; build: () => Promise<Note> }) {
  const [cfg] = useAsync(() => db.getAiConfig());
  const [note, setNote] = useState<Note | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { void db.getAiText<Note>(cacheId).then(setNote); }, [cacheId]);
  if (cfg === undefined || note === undefined || !cfg) return null;
  const run = async () => {
    setBusy(true); setErr('');
    try {
      const n = await build();
      await db.saveAiText(cacheId, n);
      setNote(n);
    } catch (e) {
      setErr((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <div class="card ai-card">
      <div class="row" style="align-items:center">
        <span class="card-title" style="margin:0"><Icon name="sparkles" size={18} /> {title}</span>
        {note && !busy && <button class="link mini" onClick={run}>Refaire</button>}
      </div>
      {note ? <><Paragraphs text={note.text} /><ModelLine note={note} /></>
        : <>{intro && <div class="small muted" style="margin-top:4px">{intro}</div>}
          <button class="block" disabled={busy} onClick={run}><Icon name="sparkles" size={18} /> {busy ? 'Le coach réfléchit…' : button}</button></>}
      {busy && note && <div class="small muted">Le coach réfléchit…</div>}
      {err && <p class="small" style="color:var(--bad);margin:8px 0 0">{err}</p>}
    </div>
  );
}

/** Analyse IA d'une séance (sur demande, gardée ensuite). */
export function AiSessionCard({ session, all, ftp }: { session: Session; all: Session[]; ftp: number }) {
  if (session.pendingReview) return null;
  return (
    <AiBlock cacheId={'note:' + session.id} title="Avis du coach IA" button="Analyser la séance"
      intro="Un commentaire sur tes efforts, ta cardio et ton ressenti, avec un conseil pour la prochaine fois."
      build={() => ask([{ role: 'user', content: sessionPrompt(session, ftp, previousComparable(session, all)) }])} />
  );
}

/** Bilan IA de la semaine écoulée (un par semaine). */
export function AiWeekCard() {
  const now = new Date();
  return (
    <AiBlock cacheId={'week:' + weekKey(now)} title={now.getDay() === 1 ? 'Bilan du lundi' : 'Bilan IA de la semaine'} button="Faire le bilan de la semaine"
      intro="Les 7 derniers jours vus par le coach IA, et tes priorités pour la suite."
      build={() => ask([{ role: 'user', content: WEEK_PROMPT }], 7)} />
  );
}

const QUICK = [
  'Je suis fatigué aujourd\'hui, je fais quoi ?',
  'Pourquoi cette séance aujourd\'hui ?',
  'Comment mieux grimper ?',
  'Que manger avant une séance dure ?',
];

/** Conversation avec le coach IA. */
export function AiChat() {
  const [cfg] = useAsync(() => db.getAiConfig());
  const [count, reloadCount] = useAsync(() => db.aiCountToday(dayKey(new Date())));
  const [msgs, setMsgs] = useState<ChatMessage[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { void db.getAiText<ChatMessage[]>('chat').then((m) => setMsgs(m ?? [])); }, []);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs?.length, busy]);
  if (cfg === undefined || msgs === null) return null;
  if (!cfg) {
    return (
      <div>
        <Back href="#/coach" label="Coach" />
        <h1>Coach IA</h1>
        <div class="card"><div class="small">Ajoute d'abord ta clé OpenRouter (gratuite) dans les Réglages, rubrique « Coach IA ».</div>
          <a class="btn primary block" href="#/parametres">Ouvrir les Réglages</a></div>
      </div>
    );
  }
  const send = async (q: string) => {
    const question = q.trim();
    if (!question || busy) return;
    const next = [...msgs, { role: 'user' as const, content: question }];
    setMsgs(next); setText(''); setErr(''); setBusy(true);
    try {
      const r = await ask(next);
      const saved = [...next, { role: 'assistant' as const, content: r.text }].slice(-CHAT_KEEP);
      setMsgs(saved);
      await db.saveAiText('chat', saved);
    } catch (e) {
      setErr((e as Error).message);
      setMsgs(msgs);
      setText(question);
    }
    setBusy(false);
    reloadCount();
  };
  return (
    <div class="chat-screen">
      <Back href="#/coach" label="Coach" />
      <div class="row" style="align-items:baseline">
        <h1 style="margin-bottom:4px">Coach IA</h1>
        <span class="small muted">{count ?? 0}/{DAILY_FREE} aujourd'hui</span>
      </div>
      <div class="small muted" style="margin-bottom:10px">Il connaît ta FTP, ta forme, ton plan et tes 14 derniers jours. Tes questions et ces données partent chez OpenRouter.</div>
      <div class="chat">
        {msgs.length === 0 && <div class="small muted" style="text-align:center;padding:12px 0">Pose une question, ou choisis-en une :</div>}
        {msgs.map((m) => <div class={'bubble ' + (m.role === 'user' ? 'me' : 'ai')}>{m.role === 'user' ? m.content : <Paragraphs text={m.content} />}</div>)}
        {busy && <div class="bubble ai muted">Le coach réfléchit…</div>}
        <div ref={end} />
      </div>
      {msgs.length === 0 && <div class="quick">{QUICK.map((q) => <button class="mini" onClick={() => send(q)}>{q}</button>)}</div>}
      {err && <p class="small" style="color:var(--bad)">{err}</p>}
      <form class="chat-input" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
        <textarea rows={2} value={text} placeholder="Ta question…" onInput={(e) => setText(e.currentTarget.value)} />
        <button class="primary" type="submit" disabled={busy || !text.trim()} aria-label="Envoyer"><Icon name="send" size={20} /></button>
      </form>
      {msgs.length > 0 && <button class="link small" onClick={async () => { await db.saveAiText('chat', null); setMsgs([]); }}>Effacer la conversation</button>}
    </div>
  );
}

/** Lien vers la conversation, affiché quand l'IA est configurée. */
export function AiChatLink() {
  const [cfg] = useAsync(() => db.getAiConfig());
  if (!cfg) return null;
  return (
    <a class="card list-row ai-link" href="#/coach/ia">
      <span class="avatar on"><Icon name="message-circle" size={18} /></span>
      <div style="flex:1"><div class="list-title">Parler au coach IA</div><div class="small muted">Une question sur ton entraînement, ta fatigue, ton plan…</div></div>
      <Icon name="chevron-right" size={18} />
    </a>
  );
}

/** Réglages du coach IA : clé OpenRouter, modèle gratuit, confidentialité. */
export function AiSettings() {
  const [cfg, reload] = useAsync(() => db.getAiConfig());
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (cfg === undefined) return null;
  const model = cfg?.model ?? FREE_ROUTER;
  return (
    <div class="card">
      <div class="small" style="line-height:1.5">
        Analyse de tes séances, bilan du lundi et questions au coach, avec les <b>modèles gratuits</b> d'OpenRouter
        (environ 50 demandes par jour). Crée une clé sur <b>openrouter.ai</b> → Keys, puis colle-la ici.
      </div>
      <label>Clé OpenRouter</label>
      <input type="password" autocomplete="off" key={'k-' + (cfg?.key ? 'set' : 'none')} placeholder={cfg?.key ? '•••••••• (enregistrée)' : 'sk-or-v1-…'} onChange={async (e) => {
        const key = e.currentTarget.value.trim();
        if (!key) return;
        setBusy(true); setMsg(null);
        const r = await checkKey(key);
        setBusy(false);
        if (!r.ok) { setMsg({ ok: false, text: r.message + ' Clé non enregistrée.' }); return; }
        await db.saveAiConfig({ key, model });
        setMsg({ ok: true, text: 'Clé vérifiée et enregistrée sur cet iPhone.' });
        reload();
      }} />
      {busy && <div class="small muted" style="margin-top:6px">Vérification…</div>}
      <label>Modèle</label>
      <input autocapitalize="off" autocomplete="off" spellcheck={false} key={'m-' + model} defaultValue={model} onChange={async (e) => {
        const m = e.currentTarget.value.trim() || FREE_ROUTER;
        if (!isFreeModel(m)) { e.currentTarget.value = model; setMsg({ ok: false, text: 'Seuls les modèles gratuits sont acceptés : openrouter/free, ou un nom finissant par « :free ».' }); return; }
        if (cfg) await db.saveAiConfig({ ...cfg, model: m });
        setMsg({ ok: true, text: 'Modèle enregistré.' });
        reload();
      }} />
      <div class="small muted" style="margin-top:6px">« openrouter/free » choisit tout seul un modèle gratuit disponible. Si celui que tu choisis est saturé, l'app passe automatiquement par lui. Un modèle payant est refusé : rien ne peut t'être facturé.</div>
      {msg && <p class="small" style={`color:${msg.ok ? 'var(--ok)' : 'var(--bad)'};margin:8px 0 0`}>{msg.text}</p>}
      <div class="banner small" style="margin-top:12px">
        <b>Ce qui quitte ton iPhone</b>
        Seulement quand tu touches un bouton IA : tes chiffres d'entraînement (FTP, séances des 14 derniers jours, ressenti, notes) et
        ta question partent chez OpenRouter et le fournisseur du modèle. Certains modèles gratuits gardent ces textes pour s'entraîner :
        tu peux les exclure sur openrouter.ai → Settings → Privacy. La clé reste sur cet iPhone et n'est jamais incluse dans les sauvegardes.
      </div>
      {cfg && <button class="block text-danger" onClick={async () => { await db.saveAiConfig(null); setMsg(null); reload(); }}>Retirer la clé</button>}
    </div>
  );
}
