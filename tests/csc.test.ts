import { describe, expect, test } from 'vitest';
import { parseCsc, WheelTracker } from '../src/core/csc';

const dv = (bytes: number[]) => new DataView(new Uint8Array(bytes).buffer);

describe('parseCsc', () => {
  test('décode les données de roue', () => {
    expect(parseCsc(dv([0x01, 0x0a, 0, 0, 0, 0x00, 0x04]))).toEqual({ wheelRevs: 10, wheelTime: 1024 });
  });
  test('décode roue + pédalier', () => {
    expect(parseCsc(dv([0x03, 1, 0, 0, 0, 2, 0, 3, 0, 4, 0]))).toEqual({ wheelRevs: 1, wheelTime: 2, crankRevs: 3, crankTime: 4 });
  });
  test('pédalier seul', () => {
    expect(parseCsc(dv([0x02, 5, 0, 6, 0]))).toEqual({ crankRevs: 5, crankTime: 6 });
  });
});

describe('WheelTracker', () => {
  test('distance et vitesse à partir des tours', () => {
    const t = new WheelTracker(2105);
    t.update(0, 0, 0);
    t.update(4, 1024, 1000);
    expect(t.distanceM()).toBeCloseTo(8.42, 5);
    expect(t.speedKmh(1000)).toBeCloseTo(30.312, 2);
  });
  test('rebouclage du temps uint16', () => {
    const t = new WheelTracker(2105);
    t.update(0, 65024, 0);
    t.update(4, 512, 1000);
    expect(t.speedKmh(1000)).toBeCloseTo(30.312, 2);
  });
  test('rebouclage des tours uint32', () => {
    const t = new WheelTracker(2105);
    t.update(4294967294, 0, 0);
    t.update(2, 1024, 1000);
    expect(t.distanceM()).toBeCloseTo(8.42, 5);
  });
  test('paquet répété : vitesse conservée puis 0 après 3 s', () => {
    const t = new WheelTracker(2105);
    t.update(0, 0, 0);
    t.update(4, 1024, 1000);
    t.update(4, 1024, 2500);
    expect(t.speedKmh(2500)).toBeCloseTo(30.312, 2);
    t.update(4, 1024, 4001);
    expect(t.speedKmh(4001)).toBe(0);
    expect(t.distanceM()).toBeCloseTo(8.42, 5);
  });
  test('reset : le premier paquet suivant sert de référence', () => {
    const t = new WheelTracker(2105);
    t.update(0, 0, 0);
    t.update(4, 1024, 1000);
    t.reset();
    t.update(1000, 5000, 5000);
    expect(t.distanceM()).toBeCloseTo(8.42, 5);
    t.update(1001, 6024, 6000);
    expect(t.distanceM()).toBeCloseTo(8.42 + 2.105, 5);
  });
  test('saut aberrant > 100 tours ignoré', () => {
    const t = new WheelTracker(2105);
    t.update(0, 0, 0);
    t.update(500, 1024, 1000);
    expect(t.distanceM()).toBe(0);
  });
  test('aucune donnée : vitesse 0', () => {
    expect(new WheelTracker(2105).speedKmh(0)).toBe(0);
  });
});

describe('arrêt long', () => {
  test("pas de pic de vitesse après un arrêt d'environ 64 s (rebouclage du temps)", () => {
    const t = new WheelTracker(2105);
    t.update(0, 0, 0);
    t.update(4, 1024, 1000);
    // arrêt de 64,05 s : le temps 16 bits a presque fait un tour complet
    t.update(5, (1024 + 65536 + 51) % 65536, 65050);
    expect(t.speedKmh(65050)).toBeLessThan(60);
    expect(t.distanceM()).toBeCloseTo(5 * 2.105, 5);
    // la vitesse reprend normalement au paquet suivant
    t.update(9, (1024 + 65536 + 51 + 1024) % 65536, 66050);
    expect(t.speedKmh(66050)).toBeCloseTo(30.312, 2);
  });
});

describe('messages perdus et vrais arrêts', () => {
  test('deux messages perdus : la vitesse ne tombe pas à 0', () => {
    const t = new WheelTracker(2105);
    t.update(0, 0, 0);
    t.update(4, 1024, 1000);
    // messages de 2 et 3 s perdus ; le suivant arrive à 4,5 s
    expect(t.speedKmh(3500)).toBeCloseTo(30.312, 2);
    t.update(18, 1024 + 3584, 4500); // 14 tours en 3,5 s
    expect(t.speedKmh(4500)).toBeCloseTo(30.312, 2);
  });
  test('capteur qui se tait : vitesse gardée quelques secondes, puis 0', () => {
    const t = new WheelTracker(2105);
    t.update(0, 0, 0);
    t.update(4, 1024, 1000);
    expect(t.speedKmh(5000)).toBeCloseTo(30.312, 2);
    expect(t.speedKmh(7100)).toBe(0);
  });
  test('capteur qui continue de parler, roue arrêtée : 0 après 3 s', () => {
    const t = new WheelTracker(2105);
    t.update(0, 0, 0);
    t.update(4, 1024, 1000);
    t.update(4, 1024, 2000);
    t.update(4, 1024, 3000);
    t.update(4, 1024, 4100);
    expect(t.speedKmh(4100)).toBe(0);
  });
  test('reprise après un arrêt de 20 s : vitesse calculée tout de suite', () => {
    const t = new WheelTracker(2105);
    t.update(0, 0, 0);
    t.update(4, 1024, 1000);
    t.update(5, 1024 + 20480, 21000); // 1 tour en 20 s
    t.update(9, 1024 + 20480 + 1024, 22000);
    expect(t.speedKmh(22000)).toBeCloseTo(30.312, 2);
  });
});
