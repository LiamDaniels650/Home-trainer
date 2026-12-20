import type { LogEntry } from './sensorlog';

export interface CscReading {
  wheelRevs?: number;
  wheelTime?: number;
  crankRevs?: number;
  crankTime?: number;
}

export interface Sample {
  /** secondes de temps actif depuis le début */
  t: number;
  distM: number;
  speed: number;
  hr: number | null;
  power: number;
  level: number;
  /** index de l'étape de la séance guidée */
  step?: number;
  /** cadence (tr/min) si un capteur la fournit */
  cad?: number;
  /** séance sur route : position sur la route (m), vitesse virtuelle (km/h), coordonnées */
  routeDistM?: number;
  vSpeed?: number;
  lat?: number;
  lon?: number;
  ele?: number;
}

export type BestKey = '5' | '60' | '300' | '1200';
export const BEST_KEYS: BestKey[] = ['5', '60', '300', '1200'];

export interface Summary {
  durationS: number;
  distanceM: number;
  avgSpeed: number;
  maxSpeed: number;
  avgHr: number | null;
  maxHr: number | null;
  avgPower: number;
  maxPower: number;
  best: Record<BestKey, number | null>;
  /** secondes passées dans chacune des 5 zones FC */
  hrZonesS: number[];
  /** puissance normalisée (W), null si moins de 30 s */
  np?: number | null;
  /** cadence moyenne en pédalant (tr/min), null sans capteur */
  avgCadence?: number | null;
}

export interface Session {
  id: string;
  startedAt: string;
  samples: Sample[];
  summary: Summary;
  stravaId?: number;
  /** version de la courbe de puissance (2 = tableau officiel Elite) ; absente = ancienne courbe */
  powerModel?: number;
  /** correction du test de roue libre appliquée pendant la séance (N) */
  offsetN?: number;
  /** masse équivalente roue + volant utilisée pour la puissance dynamique (kg) */
  inertiaKg?: number;
  /** FTP au moment de la séance (W) */
  ftp?: number;
  /** séance sur route : passage en « Vélo virtuel » confirmé par Strava */
  stravaVirtual?: boolean;
  workout?: SessionWorkout;
  route?: SessionRoute;
  /** journal des capteurs (connexions, coupures, contact de la ceinture…) */
  sensorLog?: LogEntry[];
  /** séance qui vient d'être terminée : le résumé de fin de séance attend d'être validé */
  pendingReview?: boolean;
  /** ressenti de 1 (très facile) à 10 (épuisant) */
  feeling?: number;
  comment?: string;
}

export interface SessionRoute {
  id: string;
  name: string;
  /** longueur totale de la route */
  distanceM: number;
  gainM: number;
  /** distance parcourue sur la route */
  routeDistM: number;
  gainDoneM: number;
  completed: boolean;
}

export interface RouteState {
  /** position sur la route (m) */
  distM: number;
  /** vitesse virtuelle (m/s) */
  v: number;
  done: boolean;
}

export interface SessionWorkout {
  /** identifiant de la séance guidée (ex. preset-ftp-ramp) */
  id?: string;
  name: string;
  ftp: number;
  steps: WorkoutStep[];
  results: StepResult[];
}

export interface Draft {
  id: string;
  startedAt: string;
  level: number;
  calib: number;
  hrMax: number;
  autoPause: boolean;
  paused: boolean;
  samples: Sample[];
  workout?: Workout;
  ftp?: number;
  route?: Route;
  massKg?: number;
  routeState?: RouteState;
  powerModel?: number;
  offsetN?: number;
  inertiaKg?: number;
  sensorLog?: LogEntry[];
}

export interface Totals {
  count: number;
  durationS: number;
  distanceM: number;
}

export type StepKind = 'warmup' | 'work' | 'rest' | 'cooldown';

export interface WorkoutStep {
  durationS: number;
  kind: StepKind;
  /** cible en % de la FTP */
  pct: number;
  /** effort à cadence basse (60-70 tr/min), manette dure */
  lowCadence?: boolean;
}

export interface Workout {
  id: string;
  name: string;
  steps: WorkoutStep[];
  builtin?: boolean;
}

export interface StepResult {
  durationS: number;
  avgPower: number | null;
  avgHr: number | null;
}

export interface RoutePoint {
  lat: number;
  lon: number;
  ele: number;
  /** distance cumulée depuis le départ (m) */
  d: number;
}

export interface Route {
  id: string;
  name: string;
  points: RoutePoint[];
  distanceM: number;
  gainM: number;
  hasElevation: boolean;
}
