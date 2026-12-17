export type SkinContact = 'ok' | 'perdu' | 'inconnu';

/**
 * Décode la caractéristique Heart Rate Measurement (0x2A37).
 * Drapeaux : bit 0 = FC sur 16 bits ; bit 2 = la ceinture sait détecter le contact ; bit 1 = contact détecté.
 */
export function parseHrFull(dv: DataView): { bpm: number; contact: SkinContact } {
  const flags = dv.getUint8(0);
  const bpm = flags & 0x01 ? dv.getUint16(1, true) : dv.getUint8(1);
  const contact: SkinContact = flags & 0x04 ? (flags & 0x02 ? 'ok' : 'perdu') : 'inconnu';
  return { bpm, contact };
}

export function parseHr(dv: DataView): number {
  return parseHrFull(dv).bpm;
}
