const CACHE_NAME = "mosquito-shell-v15";
const SHELL = [
  "./", "./index.html", "./styles.css", "./app.js", "./data.js", "./logic.js", "./basemap.js",
  "./icon.svg", "./favicon.svg", "./favicon.ico", "./manifest.webmanifest",
  "./assets/icons/apple-touch-icon.png", "./assets/icons/icon-192.png", "./assets/icons/icon-512.png",
  "./sopp-gate.js", "./sopp-home-float.js",
  "./assets/fonts/space-grotesk-latin.woff2",
  "./assets/vendor/maplibre/maplibre-gl.css",
  "./assets/vendor/maplibre/maplibre-gl.js",
  "./assets/vendor/dark-matter/style.json",
  "./assets/vendor/dark-matter/circle-11.svg",
  "./assets/vendor/dark-matter/oneway.svg"
];

self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => (key.startsWith("spaniel-") || key.startsWith("mosquito-")) && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // tuiles, routage et géocodage : toujours en ligne

  // Pages : le réseau d’abord (version à jour), le cache en secours hors ligne.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put("./index.html", copy));
          }
          return response;
        })
        .catch(() => caches.match("./index.html").then(cached => cached || caches.match("./")))
    );
    return;
  }

  // Ressources : réponse immédiate depuis le cache, mise à jour en arrière-plan (la prochaine ouverture est à jour).
  event.respondWith(
    caches.open(CACHE_NAME).then(cache =>
      cache.match(request).then(cached => {
        const refresh = fetch(request)
          .then(response => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => cached);
        return cached || refresh;
      })
    )
  );
});
