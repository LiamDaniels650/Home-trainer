/** Sorties vélo dehors importées de Strava : seulement ce qu'il faut pour la charge d'entraînement. */
import { dayKey, trainingLoad } from './metrics';
import { strengthLoad, type StrengthLog } from './strength';

export interface OutdoorRide {
  /** identifiant de l'activité Strava */
  id: number;
  name: string;
  /** début (ISO, UTC) */
  startedAt: string;
  /** temps en mouvement (s) */
  durationS: number;
  distanceM: number;
  gainM: number;
  avgHr: number | null;
  maxHr: number | null;
  /** puissance normalisée d'un vrai capteur de puissance, sinon null */
  np: number | null;
  sportType: string;
}

/** Types Strava retenus comme sorties vélo dehors. */
export const OUTDOOR_TYPES = ['Ride', 'MountainBikeRide', 'GravelRide', 'EBikeRide', 'EMountainBikeRide'];

/** Activité telle que renvoyée par la liste des activités Strava (champs utiles). */
export interface StravaActivity {
  id: number;
  name?: string;
  type?: string;
  sport_type?: string;
  start_date?: string;
  moving_time?: number;
  distance?: number;
  total_elevation_gain?: number;
  average_heartrate?: number;
  max_heartrate?: number;
  has_heartrate?: boolean;
  device_watts?: boolean;
  weighted_average_watts?: number;
  trainer?: boolean;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Sortie dehors d'après une activité Strava ; null si ce n'est pas du vélo dehors (home trainer, course…). */
export function fromStrava(a: StravaActivity): OutdoorRide | null {
  const type = a.sport_type ?? a.type ?? '';
  if (!OUTDOOR_TYPES.includes(type) || a.trainer) return null;
  if (!num(a.id) || !a.start_date || Number.isNaN(Date.parse(a.start_date)) || !num(a.moving_time) || a.moving_time <= 0) return null;
  const hr = a.has_heartrate !== false && num(a.average_heartrate) && a.average_heartrate > 0;
  return {
    id: a.id,
    name: a.name?.trim() || 'Sortie vélo',
    startedAt: new Date(a.start_date).toISOString(),
    durationS: Math.round(a.moving_time),
    distanceM: num(a.distance) ? a.distance : 0,
    gainM: num(a.total_elevation_gain) ? a.total_elevation_gain : 0,
    avgHr: hr ? Math.round(a.average_heartrate!) : null,
    maxHr: hr && num(a.max_heartrate) ? Math.round(a.max_heartrate) : null,
    np: a.device_watts && num(a.weighted_average_watts) && a.weighted_average_watts > 0 ? Math.round(a.weighted_average_watts) : null,
    sportType: type,
  };
}

/**
 * Intensité estimée (1 = FTP) : capteur de puissance, sinon FC moyenne rapportée au seuil (90 % de la FC max),
 * sinon d'après le dénivelé (0,65, + 0,02 par tranche de 10 m de D+ par km, au plus 0,85).
 */
export function outdoorIntensity(r: OutdoorRide, ftp: number, hrMax: number): number {
  if (r.np != null && ftp > 0) return r.np / ftp;
  if (r.avgHr != null && hrMax > 0) return Math.min(1.2, r.avgHr / (0.9 * hrMax));
  const perKm = r.distanceM > 0 ? r.gainM / (r.distanceM / 1000) : 0;
  return Math.min(0.85, 0.65 + 0.02 * Math.floor(perKm / 10));
}

/** Charge d'entraînement estimée d'une sortie dehors (même échelle que les séances : 100 = 1 h à la FTP). */
export function outdoorLoad(r: OutdoorRide, ftp: number, hrMax: number): number {
  return trainingLoad(r.durationS, outdoorIntensity(r, ftp, hrMax) * 100, 100);
}

/** D'où vient l'estimation, pour l'afficher. */
export function loadSource(r: OutdoorRide): 'puissance' | 'cardio' | 'dénivelé' {
  return r.np != null ? 'puissance' : r.avgHr != null ? 'cardio' : 'dénivelé';
}

/** Ajoute les charges des sorties dehors aux charges quotidiennes (nouvelle carte, l'originale n'est pas modifiée). */
export function addOutdoorLoads(daily: Map<string, number>, rides: OutdoorRide[], ftp: number, hrMax: number): Map<string, number> {
  const m = new Map(daily);
  for (const r of rides) {
    const k = dayKey(new Date(r.startedAt));
    m.set(k, (m.get(k) ?? 0) + outdoorLoad(r, ftp, hrMax));
  }
  return m;
}

/** Charge d'une activité hors séance enregistrée par l'app, pour la séance du jour et les objectifs. */
export interface ExtraLoad { startedAt: string; durationS: number; load: number; intensity: number }

export function outdoorExtras(rides: OutdoorRide[], ftp: number, hrMax: number): ExtraLoad[] {
  return rides.map((r) => ({ startedAt: r.startedAt, durationS: r.durationS, load: outdoorLoad(r, ftp, hrMax), intensity: outdoorIntensity(r, ftp, hrMax) }));
}

/** Charges quotidiennes des activités extérieures, à ajouter à celles des séances. */
export function extraDaily(daily: Map<string, number>, extras: ExtraLoad[]): Map<string, number> {
  const m = new Map(daily);
  for (const e of extras) {
    const k = dayKey(new Date(e.startedAt));
    m.set(k, (m.get(k) ?? 0) + e.load);
  }
  return m;
}

/** Sortie dehors présentée pour les totaux de la semaine et du mois. */
export function asTimed(r: OutdoorRide): { startedAt: string; summary: { durationS: number; distanceM: number } } {
  return { startedAt: r.startedAt, summary: { durationS: r.durationS, distanceM: r.distanceM } };
}

/** Le renforcement compte dans la forme, la fatigue et les objectifs (intensité 0,6). */
export function strengthExtras(logs: StrengthLog[]): ExtraLoad[] {
  return logs.map((l) => ({ startedAt: l.startedAt, durationS: l.durationS, load: strengthLoad(l.durationS), intensity: 0.6 }));
}
