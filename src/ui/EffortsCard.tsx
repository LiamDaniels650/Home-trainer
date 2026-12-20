import { BIKE_TYPES, stageCap, type BikeType } from '../core/bikeBuild';
import { effortsOf, effortsVerdict, proposedFtp } from '../core/efforts';
import { stageOf, stageStep } from '../core/progression';
import type { Session } from '../core/types';
import * as db from '../io/db';
import { fmtDuration } from './format';

const STATUS = { tenu: 'Tenu', juste: 'Juste', manque: 'Manqué' } as const;

/** Bilan des efforts d'une séance guidée, et effet sur le palier pour une séance du coach. */
export function EffortsCard({ session, all }: { session: Session; all: Session[] }) {
  const e = effortsOf(session);
  if (!e.length) return null;
  const v = effortsVerdict(e);
  const w = session.workout!;
  const type = w.id?.startsWith('coach-') ? (w.id.slice(6) as BikeType) : null;
  const staged = type && BIKE_TYPES[type]?.intervals ? type : null;
  const step = staged ? stageStep(session) : 0;
  // palier après cette séance : séances de ce type jusqu'à celle-ci comprise
  const after = staged ? stageOf(staged, all.filter((s) => s.startedAt <= session.startedAt)) : null;
  const verdict = v.success ? `${v.held} effort${v.held > 1 ? 's' : ''} sur ${v.total} tenus, bravo.`
    : v.failed ? `${v.held} sur ${v.total} tenus : la cible était trop haute aujourd'hui.`
      : `${v.held} sur ${v.total} tenus, les autres de justesse.`;
  return (
    <div class="card">
      <span class="card-title">Bilan des efforts</span>
      <table class="compare efforts">
        <thead><tr><td>Effort</td><td>Cible</td><td>Moyenne</td><td /></tr></thead>
        <tbody>
          {e.map((x, k) => (
            <tr>
              <td>{k + 1}. {fmtDuration(w.steps[x.index].durationS)}</td>
              <td class="num">{x.targetW} W</td>
              <td class="num">{x.avgW != null ? `${x.avgW} W` : '–'}{x.pct != null && <span class="muted"> {x.pct} %</span>}{x.cadence != null && <span class="muted"> · {x.cadence} tr/min</span>}</td>
              <td><span class={'badge eff-' + x.status}>{STATUS[x.status]}{x.heldPct < 90 ? ` (${x.heldPct} %)` : ''}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div class="small" style="margin-top:8px">{verdict}</div>
      {staged && after != null && (
        <div class="small muted" style="margin-top:4px">
          {step > 0 ? `${BIKE_TYPES[staged].name} : palier ${after} atteint, jusqu'à ${stageCap(staged, after)} min d'effort la prochaine fois.`
            : step < 0 ? `${BIKE_TYPES[staged].name} : retour au palier ${after}, pour consolider.`
              : `${BIKE_TYPES[staged].name} : palier ${after} gardé la prochaine fois.`}
        </div>
      )}
    </div>
  );
}

/** Nouvelle FTP proposée quand la séance montre mieux que la FTP actuelle. */
export function FtpProposal({ session, settings, onSaved }: { session: Session; settings: db.Settings; onSaved: () => void }) {
  const ftp = proposedFtp(session, settings.ftp);
  if (ftp == null) return null;
  return (
    <div class="card" style="border-top:3px solid var(--accent)">
      <span class="card-title">Nouvelle FTP ?</span>
      <div class="small">
        Tu as tenu <b>{session.summary.best['1200']} W</b> sur 20 minutes : ta FTP serait d'environ <b>{ftp} W</b> (95 %).
        Ta FTP actuelle est de {settings.ftp} W. Toutes les cibles des séances suivront.
      </div>
      <button class="primary block" onClick={async () => { await db.updateSettings(() => ({ ftp })); onSaved(); }}>Mettre ma FTP à {ftp} W</button>
    </div>
  );
}
