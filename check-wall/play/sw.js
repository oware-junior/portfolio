// Check Wall website cache (served as play/sw.js, scope play/).
//
// The game keeps its files on the device, so opening it again (also from the
// iPhone / Android home screen) needs no downloads at all. Every build gets a
// new VERSION (tool/web/build_site.sh); the browser sees the changed sw.js,
// fetches that build's files in the background, and the next open uses them.
const VERSION = 'c8f1450368d0';
const CACHE = 'checkwall-' + VERSION;
const SCOPE = self.registration.scope;
// Versioned files on Google's CDN: never change, safe to keep.
const IMMUTABLE = [/^https:\/\/www\.gstatic\.com\/firebasejs\/\d/, /^https:\/\/fonts\.gstatic\.com\//];
// Sounds load after the game shows (and Safari wants ranged replies for
// them); the rest is not needed to start.
const SKIP = /\.(wav|m4a|mp3|symbols|map)$|\/version\.json$|\/NOTICES$|service_worker\.js$|\/sw\.js$/;

function immutable(url) {
  return IMMUTABLE.some((r) => r.test(url));
}

function ours(url) {
  if (immutable(url)) return true;
  return url.startsWith(SCOPE) && !SKIP.test(new URL(url).pathname);
}

// Pages are stored without their ?room=CODE part (the page reads it itself).
function keyFor(url) {
  return url.split('#')[0].split('?')[0];
}

// Straight from the server (skipping every cache in between), so a new
// build never keeps an old file.
async function fresh(url) {
  if (immutable(url)) return fetch(url, { mode: 'cors' });
  return fetch(url + (url.includes('?') ? '&' : '?') + 'v=' + VERSION, { cache: 'reload' });
}

async function store(cache, url) {
  if (!ours(url) || (await cache.match(keyFor(url)))) return;
  try {
    const res = await fresh(url);
    if (res.ok && !res.redirected) await cache.put(keyFor(url), res);
  } catch (_) {
    // Offline or blocked: it is fetched again when the game needs it.
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Same files the last version kept, from this build.
    for (const name of await caches.keys()) {
      if (name === CACHE || !name.startsWith('checkwall-')) continue;
      const old = await caches.open(name);
      const reqs = await old.keys();
      await Promise.all(reqs.map(async (req) => {
        if (immutable(req.url)) {
          const res = await old.match(req);
          if (res) await cache.put(req, res);
        } else {
          await store(cache, req.url);
        }
      }));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name !== CACHE && name.startsWith('checkwall-')) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

// The pages send what they loaded before this cache was running (first visit).
self.addEventListener('message', (event) => {
  const urls = event.data && event.data.cacheUrls;
  if (!Array.isArray(urls)) return;
  event.waitUntil(caches.open(CACHE).then((cache) => Promise.all(urls.map((u) => store(cache, u)))));
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range') || !ours(req.url)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = keyFor(req.url);
    const hit = await cache.match(key);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && !res.redirected && res.type !== 'opaque') cache.put(key, res.clone()).catch(() => {});
    return res;
  })());
});
