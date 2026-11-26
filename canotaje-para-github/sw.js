/* sw.js — permite abrir la app instalada aun con mala señal. Primero busca en la red y, si falla, usa lo guardado. */
const V = "canotaje-v4";
const SHELL = ["./", "index.html", "css/styles.css", "js/config.js", "js/api-supabase.js", "js/backend.js", "js/library.js", "js/garmin.js", "js/app.js", "icons/icon-192.png", "icons/icon-512.png", "icons/icon.svg", "manifest.webmanifest"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request;
  if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  e.respondWith(fetch(r).then(res => { const copy = res.clone(); caches.open(V).then(c => c.put(r, copy)); return res; })
    .catch(() => caches.match(r).then(m => m || caches.match("index.html"))));
});
