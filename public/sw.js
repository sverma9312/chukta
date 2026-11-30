// Chukta Service Worker for Offline-First PWA support
const CACHE_NAME = "chukta-shell-v2";

// Essential app shell assets to precache immediately on install
// Note: We use "/" because Cloudflare redirects /index.html with 307 to "/"
const PRECACHE_ASSETS = [
  "/",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/icon-180.png",
  "/icon-192.png",
  "/icon-512.png",
];

// Install: precache app shell safely (individual try/catch so redirect or missing icon never breaks install)
self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then(async (cache) => {
        for (const url of PRECACHE_ASSETS) {
          try {
            const res = await fetch(url);
            if (res.ok) {
              await cache.put(url, res);
            }
          } catch (e) {
            console.warn("Failed to precache asset:", url, e);
          }
        }
      })
      .then(() => self.skipWaiting()),
  );
});

// Activate: clean up outdated caches and claim clients immediately
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

// Fetch strategy
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests (POST, PUT, DELETE are handled by the app's IndexedDB outbox)
  if (request.method !== "GET") return;

  // 1. API requests: network-only (app handles offline fallbacks via IndexedDB)
  if (url.pathname.startsWith("/api/")) {
    return;
  }

  // 2. Navigation requests (SPA routes like /groups, /expense/new, /activity, /account, /login):
  // Network-first with cache fallback to "/" so offline navigation works seamlessly on any route!
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Cache successful navigation responses so "/" is always warm
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("/", clone));
          }
          return response;
        })
        .catch(async () => {
          const cached = (await caches.match("/")) || (await caches.match("/index.html"));
          if (cached) return cached;
          return new Response(
            `<!doctype html><html><head><meta charset="utf-8"><title>Chukta Offline</title><meta name="viewport" content="width=device-width, initial-scale=1.0"></head><body style="font-family:sans-serif;text-align:center;padding:40px;background:#f6f5f1;color:#16152b"><h2>Chukta Offline</h2><p>Please connect to the internet once to load the app.</p><button onclick="location.reload()" style="padding:10px 20px;border-radius:20px;background:#3e3db3;color:#fff;border:none;font-weight:bold;cursor:pointer">Reload</button></body></html>`,
            { headers: { "Content-Type": "text/html" } },
          );
        }),
    );
    return;
  }

  // 3. Static assets (/assets/*, fonts, images, icons):
  // Cache-first strategy: if cached return, else fetch and store in cache
  if (
    url.pathname.startsWith("/assets/") ||
    url.pathname.endsWith(".woff2") ||
    url.pathname.endsWith(".svg") ||
    url.pathname.endsWith(".png") ||
    url.pathname.endsWith(".css") ||
    url.pathname.endsWith(".js")
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.status === 200) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      }),
    );
    return;
  }

  // 4. Stale-while-revalidate for everything else
  event.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return networkResponse;
        })
        .catch(() => cached);
      return cached || fetchPromise;
    }),
  );
});
