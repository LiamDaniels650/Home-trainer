import { useState } from 'preact/hooks';
import { summarizeSensorLog, type LogEntry, type LogKind } from '../core/sensorlog';
import { fmtDuration } from './format';
import { Icon } from './Icon';

const NAMES: Record<LogKind, string> = { hr: 'Ceinture cardio', speed: 'Capteur de vitesse', cadence: 'Capteur de cadence' };
const ICONS: Record<LogKind, string> = { hr: 'heart', speed: 'gauge', cadence: 'refresh' };

function label(e: LogEntry): string {
  const d = e.detail ?? {};
  switch (e.type) {
    case 'connecte': return 'Connecté';
    case 'coupure': return d.cause === 'silence' ? `Plus de données depuis ${d.silenceS ?? '?'} s : l'app relance la connexion` : 'Liaison coupée par le capteur ou l\'iPhone';
    case 'echec': return `Reconnexion échouée${d.message ? ` (${d.message})` : ''}`;
    case 'reconnecte': return `Reconnecté après ${d.apresS ?? '?'} s`;
    case 'arret': return 'Déconnecté depuis l\'app';
    case 'trou': return `Aucun message pendant ${d.dureeS ?? '?'} s`;
    case 'contact_perdu': return 'Contact avec la peau perdu';
    case 'contact_ok': return 'Contact avec la peau retrouvé';
    case 'fc_zero': return 'La ceinture envoie 0 bpm';
  }
}

function plural(n: number, one: string, many: string) { return `${n} ${n > 1 ? many : one}`; }

/** Diagnostic des capteurs d'une séance, à partir du journal. */
export function SensorLogCard({ log }: { log: LogEntry[] }) {
  const [open, setOpen] = useState(false);
  const kinds = (['hr', 'speed', 'cadence'] as LogKind[]).filter((k) => log.some((e) => e.kind === k));
  if (!kinds.length) return null;
  return (
    <div class="card">
      <span class="card-title">Capteurs</span>
      {kinds.map((k) => {
        const s = summarizeSensorLog(log, k);
        const facts = [
          s.coupuresAppareil + s.silences ? plural(s.coupuresAppareil + s.silences, 'coupure', 'coupures') : '',
          s.trous ? plural(s.trous, 'message manquant', 'messages manquants') : '',
          s.plusLongTrouS ? `plus longue interruption ${s.plusLongTrouS} s` : '',
          s.contactPerdu ? `contact perdu ${s.contactPerdu} fois` : '',
          s.fcZero ? `0 bpm ${s.fcZero} fois` : '',
        ].filter(Boolean);
        return (
          <div class="list-row" style="align-items:flex-start">
            <span class={'avatar' + (s.cause === 'aucune' ? ' on' : '')} style={s.cause === 'aucune' ? '' : 'color:var(--warn)'}>
              <Icon name={s.cause === 'aucune' ? ICONS[k] : 'alert-triangle'} size={20} />
            </span>
            <div style="flex:1;min-width:0">
              <div class="list-title">{NAMES[k]}</div>
              {facts.length > 0 && <div class="small muted">{facts.join(', ')}</div>}
              <div class="small" style="margin-top:2px">{s.verdict}</div>
            </div>
          </div>
        );
      })}
      <button class="link" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? 'Masquer le journal' : 'Voir le journal détaillé'}</button>
      {open && (
        <div>
          {log.map((e) => (
            <div class="table-row small">
              <span class="num muted" style="width:52px">{fmtDuration(e.at)}</span>
              <span style="width:22px" class="muted"><Icon name={ICONS[e.kind]} size={16} /></span>
              <span style="flex:1">{label(e)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
