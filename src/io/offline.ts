/** Mode hors ligne (service worker) : enregistrement et état affiché dans les Réglages. */
export type OfflineStatus = 'actif' | 'installation' | 'non-pris-en-charge' | 'erreur' | 'developpement';

let status: OfflineStatus = 'installation';
let detail = '';
const listeners = new Set<() => void>();
const set = (s: OfflineStatus, d = '') => { status = s; detail = d; listeners.forEach((cb) => cb()); };

export function offlineStatus(): { status: OfflineStatus; detail: string } { return { status, detail }; }
export function onOfflineStatus(cb: () => void): () => void { listeners.add(cb); return () => { listeners.delete(cb); }; }

export function registerOffline(): void {
  if (!import.meta.env.PROD) { set('developpement'); return; }
  if (!('serviceWorker' in navigator)) { set('non-pris-en-charge'); return; }
  navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', { scope: import.meta.env.BASE_URL })
    .then(() => navigator.serviceWorker.ready)
    .then(() => set('actif'))
    .catch((e) => set('erreur', (e as Error)?.message ?? String(e)));
}
