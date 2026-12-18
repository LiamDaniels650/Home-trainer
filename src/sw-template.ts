/**
 * Source du service worker (hors ligne), générée à la construction avec la liste des fichiers.
 * - Page : réseau d'abord (dernière version publiée), cache si pas de réseau (ou réseau trop lent).
 * - Fichiers de l'app (noms avec empreinte, jamais modifiés) : cache d'abord.
 * - Autres sites (Strava…) : jamais mis en cache.
 */
export function swSource(version: string, files: string[]): string {
  return `// Généré à la construction : ne pas modifier.
const CACHE = 'home-trainer-${version}';
const FILES = ${JSON.stringify(files)};

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('home-trainer-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

function timeout(ms) { return new Promise((_, reject) => setTimeout(() => reject(new Error('délai')), ms)); }

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(
      Promise.race([fetch(req), timeout(4000)])
        .then((res) => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('index.html', copy)); }
          return res;
        })
        .catch(() => caches.match('index.html', { ignoreVary: true }).then((r) => r || caches.match('./', { ignoreVary: true }))),
    );
    return;
  }
  e.respondWith(
    // ignoreVary : le serveur (GitHub Pages) varie selon des en-têtes que les copies en cache n'ont pas ;
    // ces fichiers portent une empreinte dans leur nom et ne changent jamais
    caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    })),
  );
});
`;
}
