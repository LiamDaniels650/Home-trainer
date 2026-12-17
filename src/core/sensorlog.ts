/** Journal des capteurs : ce qui s'est passé pendant la séance, pour distinguer un souci de matériel d'un souci de l'app. */
export type LogKind = 'speed' | 'hr' | 'cadence';
export type LogType =
  | 'connecte' // première connexion réussie
  | 'coupure' // liaison perdue : cause « appareil » (le capteur ou l'iPhone a coupé) ou « silence » (l'app a relancé)
  | 'echec' // tentative de reconnexion échouée
  | 'reconnecte' // liaison rétablie, après une coupure de apresS secondes
  | 'arret' // déconnexion demandée
  | 'trou' // messages manquants sans coupure (dureeS)
  | 'contact_perdu' // la ceinture signale que les électrodes ne touchent plus la peau
  | 'contact_ok'
  | 'fc_zero'; // la ceinture envoie 0 bpm

export interface LogEntry {
  /** secondes depuis le début de la séance (temps réel, pauses comprises) */
  at: number;
  kind: LogKind;
  type: LogType;
  detail?: { cause?: 'appareil' | 'silence'; silenceS?: number; apresS?: number; message?: string; dureeS?: number };
}

export interface SensorSummary {
  coupuresAppareil: number;
  silences: number;
  echecs: number;
  trous: number;
  plusLongTrouS: number;
  contactPerdu: number;
  fcZero: number;
  /** cause la plus probable : matériel (ceinture, contact, réception) ou app (reconnexion trop longue) */
  cause: 'aucune' | 'materiel' | 'app';
  verdict: string;
}

export function summarizeSensorLog(log: LogEntry[], kind: LogKind): SensorSummary {
  const ev = log.filter((e) => e.kind === kind);
  const count = (t: LogType, f?: (e: LogEntry) => boolean) => ev.filter((e) => e.type === t && (!f || f(e))).length;
  const coupuresAppareil = count('coupure', (e) => e.detail?.cause === 'appareil');
  const silences = count('coupure', (e) => e.detail?.cause === 'silence');
  const echecs = count('echec');
  const trous = count('trou');
  const contactPerdu = count('contact_perdu');
  const fcZero = count('fc_zero');
  const longReconnect = ev.filter((e) => e.type === 'reconnecte').map((e) => e.detail?.apresS ?? 0);
  const plusLongTrouS = Math.max(0, ...longReconnect, ...ev.filter((e) => e.type === 'trou').map((e) => e.detail?.dureeS ?? 0));

  let cause: SensorSummary['cause'] = 'aucune';
  let verdict = 'Aucun problème détecté.';
  if (contactPerdu || fcZero) {
    cause = 'materiel';
    verdict = 'La ceinture a signalé une perte de contact avec la peau : électrodes sèches ou sangle trop lâche. Humidifie les électrodes et resserre la sangle.';
  } else if (coupuresAppareil) {
    cause = 'materiel';
    verdict = 'La liaison Bluetooth a été coupée par la ceinture ou par l\'iPhone : pile faible, ceinture trop loin, ou interférences. Essaie une pile neuve.';
  } else if (silences && plusLongTrouS > 15) {
    cause = 'app';
    verdict = `La ceinture s'est tue un moment, puis l'app a relancé la connexion, qui a pris jusqu'à ${plusLongTrouS} s. La relance de l'app a pu allonger la coupure.`;
  } else if (silences) {
    cause = 'materiel';
    verdict = "La ceinture a cessé d'envoyer des données quelques secondes, puis l'app l'a reconnectée rapidement.";
  } else if (trous) {
    cause = 'materiel';
    verdict = 'Des messages de la ceinture sont arrivés en retard ou ont manqué, sans coupure : réception Bluetooth faible ou ceinture qui faiblit.';
  }
  return { coupuresAppareil, silences, echecs, trous, plusLongTrouS, contactPerdu, fcZero, cause, verdict };
}

/**
 * Analyse les messages de la ceinture au fil de l'eau : messages en retard (trou), perte et retour du contact de peau,
 * séries à 0 bpm. Une coupure Bluetooth est notée par la liaison ; on n'y ajoute pas de trou.
 */
export class HrWatch {
  private lastAt = 0;
  private contact: 'ok' | 'perdu' | 'inconnu' = 'inconnu';
  private zero = false;
  private suspended = false;

  packet(bpm: number, contact: 'ok' | 'perdu' | 'inconnu', nowMs: number): { type: LogType; detail?: LogEntry['detail'] }[] {
    const out: { type: LogType; detail?: LogEntry['detail'] }[] = [];
    if (this.lastAt && !this.suspended && nowMs - this.lastAt > 3000) out.push({ type: 'trou', detail: { dureeS: Math.round((nowMs - this.lastAt) / 1000) } });
    this.lastAt = nowMs;
    this.suspended = false;
    if (contact === 'perdu' && this.contact !== 'perdu') out.push({ type: 'contact_perdu' });
    if (contact === 'ok' && this.contact === 'perdu') out.push({ type: 'contact_ok' });
    this.contact = contact;
    if (bpm === 0 && contact !== 'perdu' && !this.zero) out.push({ type: 'fc_zero' });
    this.zero = bpm === 0;
    return out;
  }

  link(type: LogType): void {
    if (type === 'coupure') this.suspended = true;
    if (type === 'connecte' || type === 'reconnecte') { this.suspended = true; this.lastAt = 0; }
  }
}
