import { describe, expect, test } from 'vitest';
import { DiagStore, hex } from '../src/io/diag';

const bytes = (a: number[]) => new Uint8Array(a);

describe('diagnostic des capteurs', () => {
  test('octets en hexadécimal', () => { expect(hex(bytes([0x01, 0x0a, 0, 0xff]))).toBe('01 0A 00 FF'); });

  test('capteur de vitesse : compte, débit, dernier message et valeurs décodées', () => {
    const d = new DiagStore(2105);
    for (let i = 0; i <= 10; i++) d.raw('speed', bytes([0x01, i * 4, 0, 0, 0, (i * 1024) & 0xff, (i * 1024) >> 8]), i * 1000);
    const s = d.view('speed', 10000);
    expect(s.count).toBe(11);
    expect(s.ratePerS).toBeCloseTo(1, 1);
    expect(s.lastAgeS).toBe(0);
    expect(s.lastHex).toBe('01 28 00 00 00 00 28');
    expect(s.decoded).toMatch(/40 tours/);
    expect(s.decoded).toMatch(/30,3 km\/h/);
  });

  test('ceinture : FC et contact', () => {
    const d = new DiagStore(2105);
    d.raw('hr', bytes([0x06, 142]), 0);
    expect(d.view('hr', 500).decoded).toBe('142 bpm, contact de peau détecté');
    d.raw('hr', bytes([0x04, 0]), 1000);
    expect(d.view('hr', 1500).decoded).toBe('0 bpm, contact de peau perdu');
  });

  test('capteur muet : conseil adapté', () => {
    const d = new DiagStore(2105);
    d.state('speed', 'connecte', 0);
    expect(d.view('speed', 8000).hint).toMatch(/aucun message/i);
  });

  test('messages reçus mais roue immobile : conseil adapté', () => {
    const d = new DiagStore(2105);
    d.state('speed', 'connecte', 0);
    for (let i = 0; i <= 5; i++) d.raw('speed', bytes([0x01, 7, 0, 0, 0, 0, 4]), i * 1000);
    expect(d.view('speed', 5000).hint).toMatch(/tours n'augmentent pas/i);
  });

  test('événements récents gardés (30 au plus)', () => {
    const d = new DiagStore(2105);
    for (let i = 0; i < 40; i++) d.event('hr', 'echec', i * 1000, { message: 'x' + i });
    const v = d.view('hr', 40000);
    expect(v.events).toHaveLength(30);
    expect(v.events[0].text).toMatch(/x39/);
    expect(v.lastError).toBe('x39');
  });
});
