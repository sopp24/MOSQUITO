const CACHE_NAME = "mosquito-shell-v27";

/* Le « cœur » (page, scripts et styles de l’application) vient du réseau d’abord, revalidé à chaque fois : ces fichiers
   se répondent entre eux (imports, identifiants du HTML) et doivent toujours être de la même version.
   Le reste (carte, police, icônes) change rarement : cache d’abord, mis à jour en arrière-plan. */
const CORE = [
  "./", "./index.html", "./styles.css", "./app.js", "./data.js", "./logic.js", "./basemap.js",
  "./sopp-gate.js", "./sopp-home-float.js", "./manifest.webmanifest"
];
const STATIC = [
  "./icon.svg", "./favicon.svg", "./favicon.ico",
  "./assets/icons/apple-touch-icon.png", "./assets/icons/icon-192.png", "./assets/icons/icon-512.png",
  "./assets/fonts/space-grotesk-latin.woff2",
  "./assets/vendor/maplibre/maplibre-gl.css",
  "./assets/vendor/maplibre/maplibre-gl.js",
  "./assets/vendor/dark-matter/style.json",
  "./assets/vendor/dark-matter/circle-11.svg",
  "./assets/vendor/dark-matter/oneway.svg"
];
const SHELL = [...CORE, ...STATIC];

const isCore = url => {
  if (url.pathname.includes("/assets/")) return false;
  return /(\/|\.html|\.js|\.css|\.webmanifest)$/.test(url.pathname);
};

self.addEventListener("install", event => {
  // « reload » : on ignore le cache HTTP du navigateur, pour ne pas figer une version vieille de quelques minutes.
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => Promise.all(SHELL.map(url => fetch(new Request(url, { cache: "reload" })).then(response => { if (!response.ok) throw new Error(url); return cache.put(url, response); }))))
      .then(() => self.skipWaiting())
  );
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
      fetch(request, { cache: "no-cache" })
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put("./index.html", copy)));
          }
          return response;
        })
        .catch(() => caches.match("./index.html").then(cached => cached || caches.match("./")))
    );
    return;
  }

  // Scripts, styles et manifeste : réseau d’abord (revalidé), cache en secours hors ligne.
  if (isCore(url)) {
    event.respondWith(
      fetch(request, { cache: "no-cache" })
        .then(response => {
          if (response.ok) {
            const copy = response.clone();
            event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.put(request, copy)));
          }
          return response;
        })
        .catch(() => caches.match(request, { ignoreSearch: true }))
    );
    return;
  }

  // Ressources stables : réponse immédiate depuis le cache, mise à jour en arrière-plan.
  event.respondWith(
    caches.open(CACHE_NAME).then(cache =>
      cache.match(request).then(cached => {
        const refresh = fetch(request)
          .then(response => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          })
          .catch(() => cached);
        if (cached) { event.waitUntil(refresh.catch(() => {})); return cached; }
        return refresh;
      })
    )
  );
});
