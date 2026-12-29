// Keeps the last copy of the site so it opens without internet. Pages always come from the network first, so a new
// version shows at once; files with a hash in their name never change and come from the copy.
const CACHE = "biomantra-3";

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/", "/photos/tree.webp", "/photos/tree-small.webp", "/photos/tree-depth.webp", "/photos/tree-tall.webp", "/photos/tree-tall-depth.webp", "/manifest.webmanifest"])).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;
  if (e.request.mode === "navigate") {
    e.respondWith(fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put("/", copy))); }
      return r;
    }).catch(() => caches.match("/", { ignoreVary: true })));
  } else if (/^\/(assets|photos)\//.test(url.pathname)) {
    e.respondWith(caches.match(e.request, { ignoreVary: true }).then((hit) => hit ?? fetch(e.request).then((r) => {
      if (r.status === 200 && !/text\/html/.test(r.headers.get("content-type") ?? "")) { // a page in place of a missing file is not kept
        const copy = r.clone();
        e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy)));
      }
      return r;
    })));
  }
});
