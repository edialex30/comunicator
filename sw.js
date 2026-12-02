// Service worker: aplicația merge și fără internet după prima deschidere.
// - codul aplicației: întâi de pe rețea (ca să primești ultima versiune), cu rezervă din memorie;
// - MediaPipe și modelul feței (mari, nu se schimbă): direct din memorie.
// O versiune nouă se folosește la următoarea deschidere, niciodată în timp ce el scrie.

const VERSION = '0.7.0';
const SHELL = `comunicator-shell-${VERSION}`;
const ASSETS = 'comunicator-assets-mediapipe-1.2.3';

const SHELL_FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/app.css',
  'js/app.js',
  'js/config.js',
  'js/store.js',
  'js/spelling.js',
  'js/movements.js',
  'js/screens/movements.js',
  'js/screens/answers.js',
  'js/screens/phrase-board.js',
  'js/conversation.js',
  'js/screens/conversation.js',
  'js/screens/measurements.js',
  'js/screens/head-calibration.js',
  'js/screens/writing-settings.js',
  'js/log.js',
  'js/netguard.js',
  'js/audio.js',
  'js/speech.js',
  'js/wakelock.js',
  'js/ui/dom.js',
  'js/ui/toast.js',
  'js/ui/indicator.js',
  'js/ui/warnings.js',
  'js/ui/menu.js',
  'js/ui/preview.js',
  'js/screens/start.js',
  'js/screens/calibration.js',
  'js/screens/test.js',
  'js/screens/writing.js',
  'js/detection/features.js',
  'js/detection/signal.js',
  'js/detection/gestures.js',
  'js/detection/calibrate.js',
  'js/detection/simulator.js',
  'js/detection/pipeline.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

const ASSET_FILES = [
  'vendor/mediapipe/vision_bundle.mjs',
  'vendor/mediapipe/wasm/vision_wasm_internal.js',
  'vendor/mediapipe/wasm/vision_wasm_internal.wasm',
  'models/face_landmarker.task',
];

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const shell = await caches.open(SHELL);
      await shell.addAll(SHELL_FILES.map(u => new Request(u, { cache: 'reload' })));
      const assets = await caches.open(ASSETS);
      await Promise.all(
        ASSET_FILES.map(async u => {
          try {
            if (!(await assets.match(u))) await assets.add(new Request(u, { cache: 'reload' }));
          } catch {
            // se încearcă din nou la prima folosire
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('comunicator-') && key !== SHELL && key !== ASSETS) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/vendor/') || url.pathname.includes('/models/')) {
    event.respondWith(cacheFirst(req));
  } else {
    event.respondWith(networkFirst(req));
  }
});

async function cacheFirst(req) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      v => {
        clearTimeout(t);
        resolve(v);
      },
      e => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

async function networkFirst(req) {
  const cache = await caches.open(SHELL);
  try {
    const netReq = req.mode === 'navigate' ? new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }) : new Request(req, { cache: 'no-cache' });
    const res = await withTimeout(fetch(netReq), 4000);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    const hit = (await cache.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? (await cache.match('index.html')) || (await cache.match('./')) : null);
    if (hit) return hit;
    throw err;
  }
}
