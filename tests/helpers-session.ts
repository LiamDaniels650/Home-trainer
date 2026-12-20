import type { Session, WorkoutStep } from '../src/core/types';

let n = 0;
/** Séance guidée de test : étapes et résultats (moyenne en W, durée tenue en s), avec ressenti éventuel. */
export function guided(o: { day?: number; id?: string; ftp?: number; steps: WorkoutStep[]; results?: { w: number | null; s: number }[]; feeling?: number; best20?: number; cad?: number }): Session {
  const ftp = o.ftp ?? 200;
  const results = (o.results ?? o.steps.map((st) => ({ w: Math.round((st.pct / 100) * ftp), s: st.durationS }))).map((r) => ({ durationS: r.s, avgPower: r.w, avgHr: null }));
  const samples = o.cad != null ? o.steps.map((_, i) => ({ t: i, distM: 0, speed: 30, hr: null, power: 0, level: 3, step: i, cad: o.cad })) : [];
  return {
    id: 'g' + ++n, startedAt: `2026-12-${String(o.day ?? 1).padStart(2, '0')}T18:00:00.000Z`, samples,
    summary: { durationS: 3600, distanceM: 30000, avgSpeed: 30, maxSpeed: 40, avgHr: 140, maxHr: 170, avgPower: 180, maxPower: 400,
      best: { '5': null, '60': null, '300': null, '1200': o.best20 ?? null }, hrZonesS: [0, 0, 0, 0, 0], np: 180 },
    workout: { id: o.id, name: 'Séance', ftp, steps: o.steps, results },
    ...(o.feeling ? { feeling: o.feeling } : {}),
  } as Session;
}
