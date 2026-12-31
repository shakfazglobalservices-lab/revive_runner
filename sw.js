// Bump the version when files change
const CACHE = 'revived-runner-v31';
const FILES = ['./', 'index.html', 'game.js', 'env.js', 'robot.js', 'model.js', 'gltf-loader.js', 'models/runner.glb', 'models/runner-2.glb', 'models/runner-3.glb', 'models/env/asteroid.glb', 'models/env/space-station.glb', 'models/env/space-tower.glb', 'models/env/track-section.glb', 'models/thumb-1.jpg', 'models/thumb-2.jpg', 'models/thumb-3.jpg', 'tiers.js', 'home.js', 'home.css', 'ui/runner.webp','ui/gems.webp','ui/store.webp','ui/friends.webp','ui/daily.webp','ui/arena.webp','ui/achievements.webp','ui/settings.webp','ui/missions.webp','ui/start.webp', 'artifacts.js', 'icons.js', 'loader.js', 'babylon.js', 'supabase.js', 'cloud.js', 'live.js', 'install.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'favicon.ico', 'splash.jpg'];
const NETWORK_FIRST = new Set(['/', '/index.html', '/game.js', '/env.js', '/robot.js', '/model.js', '/tiers.js', '/home.js', '/home.css', '/artifacts.js', '/icons.js', '/loader.js', '/manifest.webmanifest', '/cloud.js', '/live.js', '/install.js', '/sw.js']);
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  // Never cache or intercept calls to the database
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const path = new URL(e.request.url).pathname;
  if (NETWORK_FIRST.has(path)) {
    e.respondWith(fetch(e.request, { cache: 'no-store' }).then(r => {
      if (r.ok) caches.open(CACHE).then(c => c.put(e.request, r.clone()));
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
