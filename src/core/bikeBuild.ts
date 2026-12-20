/** Séances vélo du coach construites à la durée choisie : on raccourcit le volume, jamais l'intensité. */
import type { Workout, WorkoutStep } from './types';
import { PRESETS } from './workout';

export type BikeType = 'seuil' | 'force' | 'sursous' | 'vo2' | 'sweetspot' | 'tempo-long' | 'accel' | 'longue' | 'endurance' | 'recup' | 'ramp';
export type Category = 'montee' | 'plat' | 'longue' | 'bonus';

interface Intervals { pct: number; restPct: number; reps: [number, number][]; nMin: number; nMax: number }
export interface BikeTypeInfo { name: string; category: Category; what: string; intervals?: Intervals }

export const BIKE_TYPES: Record<BikeType, BikeTypeInfo> = {
  seuil: { name: 'Seuil', category: 'montee', what: 'Efforts longs juste sous ta FTP : la base pour tenir dans les cols.', intervals: { pct: 97, restPct: 55, reps: [[20, 5], [15, 5], [12, 4], [10, 3], [8, 3]], nMin: 2, nMax: 3 } },
  force: { name: 'Force (cadence 60-70)', category: 'montee', what: 'Manette dure et cadence basse, comme dans une pente raide : de la force dans les jambes.', intervals: { pct: 88, restPct: 55, reps: [[12, 4], [10, 4], [8, 3], [6, 3]], nMin: 2, nMax: 4 } },
  sursous: { name: 'Sur-sous', category: 'montee', what: 'Alternance 2 min au-dessus et 2 min sous le seuil : relances et changements de pente.', intervals: { pct: 105, restPct: 55, reps: [[12, 4], [8, 3]], nMin: 2, nMax: 3 } },
  vo2: { name: 'VO2 max', category: 'montee', what: 'Efforts courts et intenses : le moteur pour les montées sèches.', intervals: { pct: 115, restPct: 50, reps: [[4, 4], [3, 3], [2, 2]], nMin: 4, nMax: 6 } },
  sweetspot: { name: 'Sweet spot', category: 'plat', what: 'Longs blocs à 90 % : tenir une vitesse élevée longtemps.', intervals: { pct: 90, restPct: 55, reps: [[20, 5], [15, 5], [12, 4], [10, 4], [8, 3]], nMin: 2, nMax: 3 } },
  'tempo-long': { name: 'Tempo long', category: 'plat', what: 'Rythme soutenu et régulier, comme un long faux-plat ou un relais.', intervals: { pct: 82, restPct: 55, reps: [[30, 5], [20, 5], [15, 4], [12, 3], [10, 3]], nMin: 2, nMax: 3 } },
  accel: { name: 'Accélérations', category: 'plat', what: 'Relances d\'une minute à fond : prendre de la vitesse et la garder.', intervals: { pct: 120, restPct: 60, reps: [[1, 3], [1, 2]], nMin: 6, nMax: 10 } },
  longue: { name: 'Sortie longue', category: 'longue', what: 'Endurance avec quelques blocs de tempo : le fond qui sert partout.' },
  endurance: { name: 'Endurance', category: 'bonus', what: 'Facile : tu dois pouvoir parler en pédalant.' },
  recup: { name: 'Récupération', category: 'bonus', what: 'Très facile, pour faire tourner les jambes.' },
  ramp: { name: 'Test de FTP (rampe)', category: 'montee', what: 'Calibration : la puissance monte chaque minute jusqu\'à ce que tu ne puisses plus suivre.' },
};

export const DURATIONS = [30, 45, 60, 75, 90, 120];

const s = (min: number, kind: WorkoutStep['kind'], pct: number): WorkoutStep => ({ durationS: Math.round(min * 60), kind, pct });

export function fmtMinutes(m: number): string {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r}` : `${h} h`;
}

/** Bloc principal d'efforts : la plus longue répétition qui permet le minimum de répétitions. */
function intervals(t: BikeType, iv: Intervals, M: number, light: boolean, cap?: number): { steps: WorkoutStep[]; used: number; short: boolean } {
  const nMax = light ? Math.max(iv.nMin, iv.nMax - 1) : iv.nMax;
  let pick: { w: number; r: number; n: number } | null = null;
  if (cap == null) {
    for (const [w, r] of iv.reps) {
      const n = Math.min(nMax, Math.floor((M + r) / (w + r)));
      if (n >= iv.nMin) { pick = { w, r, n }; break; }
    }
  } else {
    // palier : le plus grand temps d'effort sous le plafond (à égalité, la répétition la plus longue)
    const fits: { w: number; r: number; n: number }[] = [];
    for (const [w, r] of iv.reps) for (let n = iv.nMin; n <= nMax; n++) if (n * w + (n - 1) * r <= M) fits.push({ w, r, n });
    const under = fits.filter((f) => f.n * f.w <= cap);
    const pool = under.length ? under : fits.filter((f) => f.n === iv.nMin);
    for (const f of pool) {
      const better = !pick || (under.length ? f.n * f.w > pick.n * pick.w : f.n * f.w < pick.n * pick.w) || (f.n * f.w === pick.n * pick.w && f.w > pick.w);
      if (better) pick = f;
    }
  }
  const short = !pick;
  if (!pick) {
    const [w, r] = iv.reps[iv.reps.length - 1];
    pick = { w, r, n: Math.max(1, Math.floor((M + r) / (w + r))) };
  }
  const { w, r, n } = pick;
  const steps: WorkoutStep[] = [];
  for (let i = 0; i < n; i++) {
    if (i > 0) steps.push(s(r, 'rest', iv.restPct));
    if (t === 'sursous') for (let k = 0; k < w / 4; k++) steps.push(s(2, 'work', 105), s(2, 'work', 90));
    else steps.push({ ...s(w, 'work', iv.pct), ...(t === 'force' ? { lowCadence: true } : {}) });
  }
  return { steps, used: n * w + (n - 1) * r, short };
}

/** Séance du type demandé, d'une durée totale de `minutes` (le test de FTP garde sa durée). */
/** Temps d'effort maximal (min) d'un palier : base × 1,12^(palier − 1). */
export const STAGE_BASE: Partial<Record<BikeType, number>> = { seuil: 24, force: 24, sursous: 16, vo2: 12, sweetspot: 30, 'tempo-long': 30, accel: 6 };
export const MAX_STAGE = 8;
export function stageCap(type: BikeType, stage: number): number {
  return Math.round((STAGE_BASE[type] ?? 0) * 1.12 ** (stage - 1));
}

export function buildBikeWorkout(type: BikeType, minutes: number, light = false, stage?: number): Workout & { short: boolean; stage?: number; cap?: number } {
  if (type === 'ramp') return { ...PRESETS.find((p) => p.id === 'preset-ftp-ramp')!, short: false };
  const info = BIKE_TYPES[type];
  const cap = stage != null && info.intervals ? stageCap(type, stage) : undefined;
  const W = minutes <= 30 ? 8 : 10, C = minutes <= 30 ? 4 : 5;
  const M = minutes - W - C;
  let main: WorkoutStep[];
  let warm = W, short = false;
  if (info.intervals) {
    const r = intervals(type, info.intervals, M, light, cap);
    short = r.short;
    const left = M - r.used;
    const extra = Math.min(5, left);
    warm += extra;
    main = [...r.steps, ...(left - extra > 0 ? [s(left - extra, 'work', 65)] : [])];
  } else if (type === 'longue') {
    const blocks = light ? 0 : Math.min(3, Math.floor(minutes / 40));
    const easy = (M - blocks * 10) / (blocks + 1);
    main = [s(easy, 'work', 65)];
    for (let i = 0; i < blocks; i++) main.push(s(10, 'work', 80), s(easy, 'work', 65));
  } else {
    main = [s(M, 'work', type === 'recup' ? 55 : 65)];
  }
  const steps = [s(warm, 'warmup', 55), ...main, s(C, 'cooldown', 50)];
  // arrondis à la seconde : le total doit tomber juste
  const diff = minutes * 60 - steps.reduce((a, x) => a + x.durationS, 0);
  steps[0] = { ...steps[0], durationS: steps[0].durationS + diff };
  return { id: `coach-${type}`, name: `${info.name} ${fmtMinutes(minutes)}`, steps, short, ...(cap != null ? { stage, cap } : {}) };
}

const PRESET_CATEGORY: Record<string, Category> = {
  'preset-seuil': 'montee', 'preset-vo2': 'montee', 'preset-ftp-ramp': 'montee', 'preset-pyramide': 'montee',
  'preset-sweetspot': 'plat', 'preset-tempo': 'plat',
  'preset-endurance-longue': 'longue',
  'preset-endurance': 'bonus', 'preset-recup': 'bonus', 'preset-decouverte': 'bonus',
};

/** Catégorie d'une séance guidée (séances du coach et séances prêtes à l'emploi), null si inconnue. */
export function categoryOfWorkoutId(id?: string): Category | null {
  if (!id) return null;
  if (id.startsWith('coach-')) return BIKE_TYPES[id.slice(6) as BikeType]?.category ?? null;
  return PRESET_CATEGORY[id] ?? null;
}
