export function fmtDuration(s: number): string {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60);
  const mm = String(m).padStart(2, '0'), ss = String(sec).padStart(2, '0');
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
export const fmtKm = (m: number, d = 2) => (m / 1000).toFixed(d).replace('.', ',');
export const fmtNum = (n: number, d = 1) => n.toFixed(d).replace('.', ',');
export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Durée lisible : « 42 min », « 1 h 05 ». */
export function fmtHM(s: number): string {
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

/** « Mardi 17 décembre à 18:05 » (le jour seul pour un résumé). */
export function fmtDay(iso: string, withTime = true): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  const s = day.charAt(0).toUpperCase() + day.slice(1);
  return withTime ? `${s} à ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : s;
}

/** Titre d'une séance, à la façon d'une activité : nom de la route ou de la séance guidée, sinon moment de la journée. */
export function sessionTitle(s: { startedAt: string; route?: { name: string }; workout?: { name: string } }): string {
  if (s.route) return s.route.name;
  if (s.workout) return s.workout.name;
  const h = new Date(s.startedAt).getHours();
  return h < 12 ? 'Home trainer du matin' : h < 18 ? "Home trainer de l'après-midi" : 'Home trainer du soir';
}
