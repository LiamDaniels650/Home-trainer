import { describe, expect, it } from 'vitest';
import { addOutdoorLoads, fromStrava, loadSource, outdoorIntensity, outdoorLoad, type StravaActivity } from '../src/core/outdoor';

const base: StravaActivity = { id: 42, name: 'Sortie du dimanche', sport_type: 'Ride', start_date: '2026-12-13T09:00:00Z', moving_time: 7200, distance: 60000, total_elevation_gain: 300 };

describe('fromStrava', () => {
  it('garde les sorties vélo dehors', () => {
    const r = fromStrava({ ...base, average_heartrate: 140.4, max_heartrate: 171, has_heartrate: true })!;
    expect(r).toMatchObject({ id: 42, name: 'Sortie du dimanche', durationS: 7200, distanceM: 60000, gainM: 300, avgHr: 140, maxHr: 171, np: null, sportType: 'Ride' });
    expect(r.startedAt).toBe('2026-12-13T09:00:00.000Z');
  });
  it('écarte le home trainer, le vélo virtuel et les autres sports', () => {
    expect(fromStrava({ ...base, trainer: true })).toBeNull();
    expect(fromStrava({ ...base, sport_type: 'VirtualRide' })).toBeNull();
    expect(fromStrava({ ...base, sport_type: 'Run' })).toBeNull();
    expect(fromStrava({ ...base, sport_type: undefined, type: 'Ride' })).not.toBeNull();
    expect(fromStrava({ ...base, sport_type: 'GravelRide' })).not.toBeNull();
  });
  it('écarte les activités incomplètes', () => {
    expect(fromStrava({ ...base, moving_time: 0 })).toBeNull();
    expect(fromStrava({ ...base, start_date: 'n/a' })).toBeNull();
  });
  it('ne prend la puissance que d\'un vrai capteur', () => {
    expect(fromStrava({ ...base, device_watts: false, weighted_average_watts: 180 })!.np).toBeNull();
    expect(fromStrava({ ...base, device_watts: true, weighted_average_watts: 180.6 })!.np).toBe(181);
  });
});

describe('charge estimée', () => {
  const ride = fromStrava(base)!;
  it('avec capteur de puissance : charge habituelle', () => {
    const r = { ...ride, np: 150 };
    expect(loadSource(r)).toBe('puissance');
    expect(outdoorIntensity(r, 200, 190)).toBeCloseTo(0.75);
    expect(outdoorLoad(r, 200, 190)).toBe(Math.round(2 * 0.75 ** 2 * 100));
  });
  it('avec cardio : FC moyenne / 90 % de la FC max', () => {
    const r = { ...ride, avgHr: 136.8 };
    expect(loadSource(r)).toBe('cardio');
    expect(outdoorIntensity(r, 200, 190)).toBeCloseTo(0.8);
    expect(outdoorLoad(r, 200, 190)).toBe(128);
  });
  it('sans rien : d\'après le dénivelé, plafonné', () => {
    expect(loadSource(ride)).toBe('dénivelé');
    expect(outdoorIntensity(ride, 200, 190)).toBeCloseTo(0.65); // 5 m/km
    expect(outdoorIntensity({ ...ride, gainM: 1200 }, 200, 190)).toBeCloseTo(0.69); // 20 m/km
    expect(outdoorIntensity({ ...ride, gainM: 6000 }, 200, 190)).toBeCloseTo(0.85);
  });
  it('s\'ajoute aux charges quotidiennes', () => {
    const daily = new Map([['2026-12-13', 50]]);
    const m = addOutdoorLoads(daily, [ride], 200, 190);
    expect(daily.get('2026-12-13')).toBe(50);
    expect(m.get('2026-12-13')).toBe(50 + outdoorLoad(ride, 200, 190));
  });
});
