/* Service Worker — تحديث تلقائي عند توفر الإنترنت وعمل فوري من الكاش عند انقطاعه */
const VERSION = "canteen-v10-2.3.10";
const PRECACHE = ["./", "index.html", "manifest.json", "icon-192.png", "icon-512.png", "icon-maskable-512.png",
  "assets/app.css", "assets/config.js", "assets/roster.enc.js", "assets/export.js", "assets/app.js"];
const OPTIONAL = ["assets/vendor/jsQR.js"];
const EXTERNAL = /^(fonts\.googleapis\.com|fonts\.gstatic\.com|cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com)$/;

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(PRECACHE);
    await Promise.all(OPTIONAL.map(u => c.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

async function netFirst(req, fallbackKey) {
  const ctrl = new AbortController();
  const tm = setTimeout(() => ctrl.abort(), 2500);
  try {
    const res = await fetch(req, { cache: "no-cache", signal: ctrl.signal });
    clearTimeout(tm);
    if (res && res.ok) {
      const cl = res.clone();
      caches.open(VERSION).then(c => c.put(fallbackKey || req, cl));
      return res;
    }
  } catch (e) { clearTimeout(tm); }
  const hit = await caches.match(fallbackKey || req);
  return hit || fetch(req);
}

self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  if (url.hostname.endsWith("firebasedatabase.app") || url.hostname.endsWith("firebaseio.com")) return;
  if (url.origin === location.origin) {
    if (req.mode === "navigate") {
      e.respondWith(netFirst(req, "index.html"));
      return;
    }
    if (/\.(js|css|html)$/.test(url.pathname)) {
      e.respondWith(netFirst(req));
      return;
    }
    e.respondWith(caches.match(req).then(hit => {
      const net = fetch(req).then(r => { if (r.ok) { const cl = r.clone(); caches.open(VERSION).then(c => c.put(req, cl)); } return r; }).catch(() => hit);
      return hit || net;
    }));
  } else if (EXTERNAL.test(url.hostname)) {
    e.respondWith(caches.open(VERSION).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
  }
});
