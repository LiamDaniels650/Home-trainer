import { describe, expect, test } from 'vitest';
import { summarizeSensorLog, type LogEntry } from '../src/core/sensorlog';

const e = (at: number, kind: LogEntry['kind'], type: LogEntry['type'], detail?: LogEntry['detail']): LogEntry => ({ at, kind, type, ...(detail ? { detail } : {}) });

describe('résumé du journal des capteurs', () => {
  test('aucun incident', () => {
    const s = summarizeSensorLog([e(0, 'hr', 'connecte')], 'hr');
    expect(s).toMatchObject({ coupuresAppareil: 0, silences: 0, trous: 0, plusLongTrouS: 0, contactPerdu: 0 });
    expect(s.verdict).toMatch(/aucun/i);
  });
  test('perte de contact : cause matérielle', () => {
    const s = summarizeSensorLog([e(0, 'hr', 'connecte'), e(30, 'hr', 'contact_perdu'), e(45, 'hr', 'contact_ok'), e(300, 'hr', 'contact_perdu')], 'hr');
    expect(s.contactPerdu).toBe(2);
    expect(s.verdict).toMatch(/contact/i);
    expect(s.cause).toBe('materiel');
  });
  test('coupures Bluetooth côté ceinture : cause matérielle ou réception', () => {
    const s = summarizeSensorLog([e(0, 'hr', 'connecte'), e(100, 'hr', 'coupure', { cause: 'appareil' }), e(104, 'hr', 'reconnecte', { apresS: 4 })], 'hr');
    expect(s).toMatchObject({ coupuresAppareil: 1, plusLongTrouS: 4 });
    expect(s.cause).toBe('materiel');
  });
  test("silences relancés par l'app avec une reconnexion longue : l'app peut aggraver", () => {
    const s = summarizeSensorLog([e(0, 'hr', 'connecte'), e(100, 'hr', 'coupure', { cause: 'silence', silenceS: 9 }), e(100, 'hr', 'echec', { message: 'x' }), e(140, 'hr', 'reconnecte', { apresS: 40 })], 'hr');
    expect(s).toMatchObject({ silences: 1, echecs: 1, plusLongTrouS: 40 });
    expect(s.cause).toBe('app');
  });
  test('trous dans les messages sans coupure', () => {
    const s = summarizeSensorLog([e(0, 'hr', 'connecte'), e(50, 'hr', 'trou', { dureeS: 6 }), e(90, 'hr', 'trou', { dureeS: 12 })], 'hr');
    expect(s).toMatchObject({ trous: 2, plusLongTrouS: 12 });
    expect(s.cause).toBe('materiel');
  });
  test('seuls les événements du capteur demandé comptent', () => {
    expect(summarizeSensorLog([e(10, 'speed', 'coupure', { cause: 'appareil' })], 'hr').coupuresAppareil).toBe(0);
  });
});

import { HrWatch } from '../src/core/sensorlog';

describe('surveillance des messages de la ceinture', () => {
  test('message en retard sans coupure : trou noté avec sa durée', () => {
    const w = new HrWatch();
    expect(w.packet(140, 'ok', 0)).toEqual([]);
    expect(w.packet(141, 'ok', 1000)).toEqual([]);
    expect(w.packet(142, 'ok', 8000)).toEqual([{ type: 'trou', detail: { dureeS: 7 } }]);
  });
  test('pendant une coupure Bluetooth : pas de trou en double', () => {
    const w = new HrWatch();
    w.packet(140, 'ok', 0);
    w.link('coupure');
    w.link('reconnecte');
    expect(w.packet(140, 'ok', 20000)).toEqual([]);
  });
  test('perte puis retour du contact, une seule fois chacun', () => {
    const w = new HrWatch();
    w.packet(140, 'ok', 0);
    expect(w.packet(0, 'perdu', 1000)).toEqual([{ type: 'contact_perdu' }]);
    expect(w.packet(0, 'perdu', 2000)).toEqual([]);
    expect(w.packet(138, 'ok', 3000)).toEqual([{ type: 'contact_ok' }]);
  });
  test('0 bpm sans signal de contact : noté une fois par série', () => {
    const w = new HrWatch();
    w.packet(140, 'inconnu', 0);
    expect(w.packet(0, 'inconnu', 1000)).toEqual([{ type: 'fc_zero' }]);
    expect(w.packet(0, 'inconnu', 2000)).toEqual([]);
    w.packet(130, 'inconnu', 3000);
    expect(w.packet(0, 'inconnu', 4000)).toEqual([{ type: 'fc_zero' }]);
  });
});
