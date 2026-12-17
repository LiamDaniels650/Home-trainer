import { expect, test } from 'vitest';
import { parseHr } from '../src/core/hr';
const dv = (bytes: number[]) => new DataView(new Uint8Array(bytes).buffer);
test('FC sur 8 bits', () => { expect(parseHr(dv([0x00, 150]))).toBe(150); });
test('FC sur 16 bits', () => { expect(parseHr(dv([0x01, 0x2c, 0x01]))).toBe(300); });
import { parseHrFull } from '../src/core/hr';
test('contact de peau : non géré, détecté, perdu', () => {
  expect(parseHrFull(dv([0x00, 120]))).toEqual({ bpm: 120, contact: 'inconnu' });
  expect(parseHrFull(dv([0x06, 120]))).toEqual({ bpm: 120, contact: 'ok' });
  expect(parseHrFull(dv([0x04, 0]))).toEqual({ bpm: 0, contact: 'perdu' });
  expect(parseHrFull(dv([0x07, 0x2c, 0x01]))).toEqual({ bpm: 300, contact: 'ok' });
});
