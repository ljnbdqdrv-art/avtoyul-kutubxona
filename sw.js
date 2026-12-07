/* Avtoyul Kutubxona — oflayn ishlash (Service Worker)
 * - Sahifa: avval internetdan, internet bo'lmasa saqlangan nusxadan.
 * - Tailwind, Chart.js, shriftlar, QR kutubxonalari: saqlangan nusxadan (tez ochiladi).
 * - Ochiq katalog (Supabase "public" qatori): avval internetdan, bo'lmasa saqlanganidan.
 * - Xodim so'rovlari, yozish (POST/DELETE), kirish (auth) va shaxsiy ma'lumotlar HECH QACHON saqlanmaydi.
 */
const VERSION = 'avtoyul-v6-1';
const PAGE_CACHE = VERSION + '-page';
const ASSET_CACHE = VERSION + '-assets';
const DATA_CACHE = VERSION + '-data';
const CORE = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const ASSET_HOSTS = ['cdn.tailwindcss.com', 'cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(PAGE_CACHE)
      .then((c) => Promise.all(CORE.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => null))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isPublicCatalog(url) {
  return url.hostname.endsWith('.supabase.co') &&
    url.pathname === '/rest/v1/kutubxona_state' &&
    (url.searchParams.get('id') === 'eq.public' || url.searchParams.get('id') === 'like.rev_*');
}

async function networkFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  try {
    const resp = await fetch(request);
    if (resp && resp.ok) cache.put(request, resp.clone());
    return resp;
  } catch (e) {
    const hit = await cache.match(request, { ignoreSearch: cacheName === PAGE_CACHE });
    if (hit) return hit;
    if (cacheName === PAGE_CACHE) {
      const fallback = await cache.match('./index.html') || await cache.match('./');
      if (fallback) return fallback;
    }
    throw e;
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(ASSET_CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const resp = await fetch(request);
  if (resp && (resp.ok || resp.type === 'opaque')) cache.put(request, resp.clone());
  return resp;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Sahifaning o'zi
  if (req.mode === 'navigate' && url.origin === self.location.origin) {
    event.respondWith(networkFirst(req, PAGE_CACHE));
    return;
  }
  // Saytning o'z fayllari (ikonkalar, manifest)
  if (url.origin === self.location.origin) {
    event.respondWith(cacheFirst(req));
    return;
  }
  // Tashqi kutubxonalar va shriftlar
  if (ASSET_HOSTS.includes(url.hostname)) {
    event.respondWith(cacheFirst(req));
    return;
  }
  // Faqat ochiq katalog va izohlar — xodim tokeni bilan yuborilgan so'rovlar saqlanmaydi
  if (isPublicCatalog(url) && !req.headers.get('authorization')) {
    event.respondWith(networkFirst(req, DATA_CACHE));
    return;
  }
  // Qolgan hamma narsa (auth, RPC, xodim ma'lumotlari, fayllar) — odatdagidek, saqlanmaydi
});
