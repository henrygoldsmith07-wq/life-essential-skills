/* Life Essential Skills service worker: offline-first shell, fresh content.
 *
 * Strategy:
 * - On install, precache the app shell (HTML, CSS, JS, manifest, icons and
 *   the generated learner core) so the dashboard opens with no connectivity.
 * - At runtime, same-origin GET requests are served cache-first and the
 *   network copy refreshes the cache, so guides, chunks and per-item
 *   feedback keep working offline after the first visit.
 * - Navigations that miss both cache and network fall back to the learner
 *   dashboard instead of the browser's offline error page.
 * - The aggregate reference files (assessor/answers.json,
 *   assessor/benchmarks.json) are NEVER cached or served by this worker:
 *   they are excluded from the deploy, and the deny-list below keeps them
 *   out of the cache even if a maintainer build serves them locally.
 * - The daily research digest (/research/data/) changes every morning, so it
 *   is network-first and falls back to the last cached copy offline.
 * - Bumping CACHE below retires the previous cache on activate.
 */
'use strict';

// Bump CACHE whenever any precached file changes, or returning visitors keep
// being served the previous shell from cache-first. SHELL_HASH is checked in
// CI against the files below; update it in the same commit.
// SHELL_HASH: 7e58e155f1016866
const CACHE = 'les-v10';

const PRECACHE = [
  '/',
  '/index.html',
  '/learner/',
  '/learner/index.html',
  '/manifest.webmanifest',
  '/learner/style.css',
  '/learner/product.css',
  '/learner/data.js',
  '/learner/evidence.js',
  '/learner/engine.js',
  '/learner/roadmap.js',
  '/learner/ai-boundary.js',
  '/learner/catalog.js',
  '/learner/ui.js',
  '/learner/roadmap-view.js',
  '/learner/onboarding-view.js',
  '/learner/simulation-view.js',
  '/learner/feedback-view.js',
  '/learner/profile-view.js',
  '/learner/assessor.js',
  '/learner/crypto-backup.js',
  '/learner/profiles.js',
  '/learner/tools.js',
  '/learner/app.js',
  '/learner/favicon.svg',
  '/learner/icon-192.png',
  '/learner/icon-512.png',
  '/START-HERE.md',
  '/research/',
  '/research/index.html',
  '/research/research.css',
  '/research/research.js'
];

// Aggregate solution files must never enter the cache. They are excluded
// from hosting uploads, and this list keeps a local preview honest too.
const NEVER_CACHE = ['assessor/answers.json', 'assessor/benchmarks.json'];

const neverCache = (url) => NEVER_CACHE.some((name) => url.pathname.endsWith('/' + name));

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || neverCache(url)) return;
  if (url.pathname.startsWith('/research/data/')) {
    event.respondWith(
      fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      }).catch(() => caches.match(request).then((hit) => hit || Promise.reject(new Error('offline and not cached'))))
    );
    return;
  }
  event.respondWith(
    caches.match(request, { ignoreSearch: false }).then((hit) => {
      const network = fetch(request).then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      }).catch(() => undefined);
      if (hit) return hit;
      return network.then((response) => {
        if (response) return response;
        if (request.mode === 'navigate') return caches.match('/learner/index.html');
        throw new Error('offline and not cached');
      });
    })
  );
});
