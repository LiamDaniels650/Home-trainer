import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { navigate } from '../app';
import { feelingLabel } from '../core/review';
import { LEVELS, STRENGTH_DURATIONS, STRENGTH_SESSIONS, buildBlocks, buildBlocksFor, exercise, suggestLevel, totalS, type Level, type StrengthLog, type StrengthSession } from '../core/strength';
import { StrengthRun } from '../core/strengthRun';
import * as db from '../io/db';
import { speak, stopSpeech, unlockSpeech } from '../io/speech';
import { keepAwake, releaseAwake } from '../io/wakelock';
import { ConfirmButton } from './ConfirmButton';
import { fmtDay, fmtDuration, fmtHM } from './format';
import { useAsync } from './hooks';
import { Icon } from './Icon';
import { Back, Stat } from './kit';

const LEVEL_NAMES: Record<Level, string> = { 1: 'Débutant', 2: 'Moyen', 3: 'Avancé' };
const find = (id: string) => STRENGTH_SESSIONS.find((s) => s.id === id);
const MIN_SAVE_S = 180;

/** Onglet « Renfo » de l'écran Séances. */
export function StrengthSection() {
  const [logs] = useAsync(() => db.listStrength());
  if (!logs) return null;
  return (
    <>
      <p class="small muted">Sans matériel, de 10 à 30 minutes, à la durée que tu choisis. Le minuteur et la voix te guident : pas besoin de toucher le téléphone.</p>
      {STRENGTH_SESSIONS.map((s) => {
        const lvl = suggestLevel(s.id, logs);
        const n = logs.filter((l) => l.sessionId === s.id).length;
        return (
          <a class="card activity" href={'#/renfo/' + s.id}>
            <div class="row"><span class="list-title">{s.name}</span><span class="muted small" style="white-space:nowrap">{fmtHM(totalS(buildBlocks(s, lvl)))}</span></div>
            <div class="small muted" style="margin-top:4px">{s.description}</div>
            <div class="small" style="margin-top:6px">{s.exercises.length} exercices · niveau {lvl} ({LEVEL_NAMES[lvl].toLowerCase()}){n ? ` · fait ${n} fois` : ''}</div>
          </a>
        );
      })}
    </>
  );
}

export function StrengthDetail({ id, minutes: initialMin }: { id: string; minutes?: number }) {
  const s = find(id);
  const [logs] = useAsync(() => db.listStrength(), [id]);
  const [level, setLevel] = useState<Level | null>(null);
  const [minutes, setMinutes] = useState<number | undefined>(initialMin);
  if (!s) return <div><Back href="#/seances" label="Séances" /><h1>Séance introuvable</h1></div>;
  if (!logs) return null;
  const suggested = suggestLevel(s.id, logs);
  const lvl = level ?? suggested;
  const blocks = buildBlocksFor(s, lvl, minutes);
  const rounds = Math.max(...blocks.map((b) => b.round));
  const exCount = new Set(blocks.map((b) => b.exId)).size;
  const stretch = s.exercises.every((e) => exercise(e).stretch);
  const mine = logs.filter((l) => l.sessionId === s.id);
  return (
    <div>
      <Back href="#/seances" label="Séances" />
      <h1>{s.name}</h1>
      <p class="muted" style="margin-top:-4px">{s.description}</p>
      {!stretch && (
        <div class="card">
          <span class="card-title">Niveau</span>
          <div class="segmented" role="radiogroup" style="margin-bottom:6px">
            {([1, 2, 3] as Level[]).map((l) => (
              <button role="radio" aria-checked={lvl === l} class={lvl === l ? 'on' : ''} onClick={() => setLevel(l)}>{l}. {LEVEL_NAMES[l]}</button>
            ))}
          </div>
          <div class="small muted">
            {LEVELS[lvl].workS} s d'effort et {LEVELS[lvl].restS} s de repos.
            {lvl === suggested ? (mine.length ? ' Niveau proposé d\'après ton dernier ressenti.' : ' Commence ici, le niveau montera quand ce sera facile.') : ` Niveau proposé : ${suggested}.`}
          </div>
        </div>
      )}
      <div class="card">
        <span class="card-title">Durée</span>
        <div class="segmented" role="radiogroup">
          <button role="radio" aria-checked={!minutes} class={!minutes ? 'on' : ''} onClick={() => setMinutes(undefined)}>Normale</button>
          {STRENGTH_DURATIONS.map((m) => (
            <button role="radio" aria-checked={minutes === m} class={minutes === m ? 'on' : ''} onClick={() => setMinutes(m)}>{m} min</button>
          ))}
        </div>
        <div class="activity-stats">
          <Stat label="Durée" value={fmtHM(totalS(blocks))} />
          <Stat label="Exercices" value={exCount} />
          {!stretch && <Stat label="Tours" value={rounds} />}
        </div>
        {minutes && <div class="small muted" style="margin-top:8px">Même effort et même repos : seul le nombre de tours change.</div>}
      </div>
      <button class="primary block big-cta" onClick={async () => {
        unlockSpeech();
        await keepAwake();
        navigate(`/renfo/${s.id}/go?n=${lvl}${minutes ? `&min=${minutes}` : ''}`);
      }}><Icon name="player-play" size={20} /> Commencer</button>
      <h2>Exercices</h2>
      <div class="card">
        {s.exercises.map((e) => {
          const ex = exercise(e);
          return (
            <div class="exo">
              <div class="list-title">{ex.name}{ex.unilateral ? ' (chaque côté)' : ''}</div>
              <div class="small muted">{ex.how}</div>
            </div>
          );
        })}
      </div>
      {mine.length > 0 && (
        <>
          <h2>Tes séances</h2>
          <div class="card">
            {mine.slice(0, 10).map((l) => (
              <div class="table-row">
                <span style="flex:1">{fmtDay(l.startedAt)}</span>
                <span class="small muted">niv. {l.level}{l.completed ? '' : ', écourtée'}</span>
                <span class="num" style="width:60px;text-align:right">{fmtHM(l.durationS)}</span>
                <span class="small muted" style="width:44px;text-align:right">{l.feeling ? `${l.feeling}/10` : ''}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/** Lecteur : minuteur, voix, pause, passer ; ressenti à la fin. */
export function StrengthPlayer({ id, level, minutes }: { id: string; level: Level; minutes?: number }) {
  const s = find(id);
  const [settings] = useAsync(() => db.getSettings());
  const blocks = useMemo(() => (s ? buildBlocksFor(s, level, minutes) : []), [id, level]);
  const run = useRef<StrengthRun | null>(null);
  const startedAt = useRef(new Date().toISOString());
  const [now, setNow] = useState(Date.now());
  const [ended, setEnded] = useState<{ durationS: number; completed: boolean } | null>(null);
  const voice = settings?.voiceOn ?? true;

  useEffect(() => {
    if (!s || !settings) return;
    run.current ??= new StrengthRun(blocks, Date.now());
    const timer = setInterval(() => {
      const t = Date.now();
      const r = run.current!;
      const said = r.tick(t);
      if (voice) said.forEach(speak);
      setNow(t);
      if (r.done(t)) { clearInterval(timer); setEnded({ durationS: Math.round(r.activeS(t)), completed: true }); releaseAwake(); }
    }, 250);
    return () => clearInterval(timer);
  }, [settings]);
  useEffect(() => () => { stopSpeech(); releaseAwake(); }, []);

  if (!s) return <div><Back href="#/seances" label="Séances" /><h1>Séance introuvable</h1></div>;
  if (ended) return <StrengthEnd session={s} level={level} startedAt={startedAt.current} {...ended} />;
  const r = run.current;
  if (!r) return null;
  const pos = r.position(now);
  if (!pos) return null;
  const ex = exercise(pos.block.exId);
  const nextWork = blocks.slice(pos.index + 1).find((b) => b.kind === 'work');
  const rounds = Math.max(...blocks.map((b) => b.round));
  const elapsed = r.elapsed(now), total = totalS(blocks);
  const rest = pos.block.kind === 'rest';

  return (
    <div class="strength-player">
      <div class="row small muted">
        <span>{s.name}{rounds > 1 ? ` · tour ${pos.block.round} / ${rounds}` : ''}</span>
        <span class="num">{fmtDuration(Math.floor(elapsed))} / {fmtDuration(total)}</span>
      </div>
      <div class="sp-progress"><div style={`width:${(100 * elapsed) / total}%`} /></div>
      <div class={'sp-phase' + (rest ? ' rest' : '')}>{rest ? 'Repos' : 'Effort'}</div>
      <div class="sp-name">{rest ? `Ensuite : ${ex.name}` : ex.name}{pos.block.side ? <small> côté {pos.block.side}</small> : null}</div>
      <div class={'sp-time num' + (rest ? ' rest' : '')}>{pos.remainingS}</div>
      <div class="sp-cue">{ex.cue}</div>
      <div class="small muted sp-how">{ex.how}</div>
      {!rest && nextWork && <div class="small" style="text-align:center;margin-top:8px">Ensuite : {exercise(nextWork.exId).name}{nextWork.side ? `, côté ${nextWork.side}` : ''}</div>}
      <div class="grid2" style="margin-top:16px">
        <button class="block" onClick={() => { const t = Date.now(); if (r.paused) r.resume(t); else { r.pause(t); stopSpeech(); } setNow(t); }}>
          <Icon name={r.paused ? 'player-play' : 'player-pause'} size={18} /> {r.paused ? 'Reprendre' : 'Pause'}
        </button>
        <button class="block" onClick={() => { const t = Date.now(); stopSpeech(); r.skip(t); setNow(t); }}><Icon name="chevron-right" size={18} /> Passer</button>
      </div>
      <ConfirmButton class="block" confirmLabel="Confirmer l'arrêt" onConfirm={() => {
        const t = Date.now();
        r.pause(t);
        stopSpeech();
        releaseAwake();
        const done = Math.round(r.activeS(t));
        if (done >= MIN_SAVE_S) setEnded({ durationS: done, completed: false });
        else navigate('/renfo/' + s.id);
      }}><Icon name="player-stop" size={18} /> Arrêter</ConfirmButton>
    </div>
  );
}

function StrengthEnd({ session, level, startedAt, durationS, completed }: { session: StrengthSession; level: Level; startedAt: string; durationS: number; completed: boolean }) {
  const [feeling, setFeeling] = useState<number | undefined>();
  const [busy, setBusy] = useState(false);
  return (
    <div>
      <h1>{completed ? 'Bravo !' : 'Séance écourtée'}</h1>
      <div class="card review">
        <span class="card-title">{session.name}</span>
        <div class="activity-stats"><Stat label="Durée" value={fmtHM(durationS)} /><Stat label="Niveau" value={level} /></div>
        <label>Ressenti {feeling ? <b>: {feeling}/10, {feelingLabel(feeling)}</b> : '(1 très facile, 10 épuisant)'}</label>
        <div class="feel" role="radiogroup" aria-label="Ressenti">
          {Array.from({ length: 10 }, (_, i) => i + 1).map((v) => (
            <button role="radio" aria-checked={feeling === v} class={feeling === v ? 'on' : ''} onClick={() => setFeeling(v)}>{v}</button>
          ))}
        </div>
        <div class="small muted" style="margin-top:8px">Facile (5 ou moins) : le niveau montera la prochaine fois. Très dur (9 ou plus) : il baissera.</div>
        <button class="primary block" disabled={busy} onClick={async () => {
          setBusy(true);
          const log: StrengthLog = { id: `renfo-${Date.parse(startedAt)}`, sessionId: session.id, name: session.name, level, startedAt, durationS, completed, ...(feeling ? { feeling } : {}) };
          await db.saveStrength(log);
          navigate('/coach');
        }}><Icon name="check" size={18} /> Enregistrer</button>
      </div>
    </div>
  );
}
