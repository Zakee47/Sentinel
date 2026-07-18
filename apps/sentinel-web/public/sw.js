/* eMed Sentinel service worker (P1-6): cache-first for OpenMed model weights
   (local /models/** and Hugging Face Hub fetches) so the pipeline works offline
   after one prefetch. App shell: network-first with cache fallback. */

const MODEL_CACHE = "sentinel-models-v1";
const SHELL_CACHE = "sentinel-shell-v1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(SHELL_CACHE).then((c) => c.addAll(["/manifest.webmanifest"])));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => ![MODEL_CACHE, SHELL_CACHE].includes(k))
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

function isModelRequest(url) {
  return (
    url.pathname.startsWith("/models/") ||
    url.hostname === "huggingface.co" ||
    url.hostname.endsWith(".hf.co")
  );
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET") return;

  if (isModelRequest(url)) {
    // Cache-first: model weights are immutable per version.
    event.respondWith(
      caches.open(MODEL_CACHE).then(async (cache) => {
        const hit = await cache.match(event.request);
        if (hit) return hit;
        const res = await fetch(event.request);
        if (res.ok) cache.put(event.request, res.clone());
        return res;
      }),
    );
    return;
  }

  if (url.origin === self.location.origin) {
    // Network-first shell with offline fallback.
    event.respondWith(
      caches.open(SHELL_CACHE).then(async (cache) => {
        try {
          const res = await fetch(event.request);
          if (res.ok) cache.put(event.request, res.clone());
          return res;
        } catch {
          const hit = await cache.match(event.request);
          if (hit) return hit;
          throw new Error("offline and not cached");
        }
      }),
    );
  }
});
