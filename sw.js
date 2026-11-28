/* Service Worker — غيّر رقم الإصدار عند كل تحديث ليصل التحديث للأجهزة */
const VERSION = "canteen-v10-2.3.3";
const PRECACHE = ["./", "index.html", "manifest.json", "icon-192.png", "icon-512.png", "icon-maskable-512.png",
  "assets/app.css", "assets/config.js", "assets/roster.enc.js", "assets/export.js", "assets/app.js"];
const OPTIONAL = ["assets/vendor/jsQR.js"];               // يُخزَّن إن وُجد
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
self.addEventListener("fetch", e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET") return;
  if (url.hostname.endsWith("firebasedatabase.app") || url.hostname.endsWith("firebaseio.com")) return;   // لا تُخزَّن بيانات السحابة
  if (url.origin === location.origin) {
    if (req.mode === "navigate") {                          // الصفحة: الشبكة أولاً ثم النسخة المخزّنة
      e.respondWith(fetch(req).then(r => { const cl = r.clone(); caches.open(VERSION).then(c => c.put("index.html", cl)); return r; }).catch(() => caches.match("index.html")));
      return;
    }
    e.respondWith(caches.match(req).then(hit => {            // الملفات: المخزّن أولاً مع تحديث في الخلفية
      const net = fetch(req).then(r => { if (r.ok) { const cl = r.clone(); caches.open(VERSION).then(c => c.put(req, cl)); } return r; }).catch(() => hit);
      return hit || net;
    }));
  } else if (EXTERNAL.test(url.hostname)) {                  // خطوط ومكتبات خارجية: تُخزَّن بعد أول استعمال
    e.respondWith(caches.open(VERSION).then(async c => {
      const hit = await c.match(req);
      const net = fetch(req).then(r => { if (r.ok || r.type === "opaque") c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
  }
});
