import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access, stat } from "node:fs/promises";
import { DAYS } from "../data.js";
import { parseMinutes, dayText } from "../logic.js";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");
const [source, html, css, serviceWorker] = await Promise.all([
  read("app.js"), read("index.html"), read("styles.css"), read("service-worker.js")
]);

test("les quatre journées existent (arrivée le jeudi) et chaque étape a un identifiant stable et unique", () => {
  assert.deepEqual(DAYS.map(day => day.date), ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]);
  assert.deepEqual(DAYS.map(day => day.id), ["thu", "fri", "sat", "sun"]);
  const ids = DAYS.flatMap(day => day.stops.map(stop => stop.id));
  assert.equal(new Set(ids).size, ids.length);
});

test("le programme de chaque journée est chronologique, avec des durées valides", () => {
  for (const day of DAYS) {
    let previous = -1;
    for (const stop of day.stops) {
      const start = parseMinutes(stop.start), end = parseMinutes(stop.end);
      if (start !== null) {
        assert.ok(start >= previous, day.name + " : « " + stop.title + " » est hors ordre");
        previous = start;
      }
      if (start !== null && end !== null) assert.ok(end > start, day.name + " : « " + stop.title + " » a une durée invalide");
    }
  }
});

test("le samedi soir suit le parcours des illuminations, de la Tour Eiffel à l’île Saint-Louis, puis dîner sans lieu", () => {
  const saturday = DAYS.find(day => day.id === "sat");
  const ids = saturday.stops.map(stop => stop.id);
  const tail = ["sat-champs", "sat-eiffel", "sat-montaigne", "sat-concorde", "sat-faubourg", "sat-haussmann", "sat-transfer", "sat-notredame", "sat-ile-saint-louis", "sat-dinner"];
  assert.deepEqual(ids.slice(ids.indexOf("sat-champs")), tail);
  for (const gone of ["sat-samaritaine", "sat-louvre", "sat-tuileries", "sat-sparkle", "sat-vendome", "sat-rue-paix", "sat-opera-evening", "sat-galeries", "sat-printemps", "sat-drink"]) assert.equal(ids.includes(gone), false, gone);
  assert.equal(saturday.stops.find(stop => stop.id === "sat-transfer").selected, false);
  const dinner = saturday.stops.find(stop => stop.id === "sat-dinner");
  assert.equal(dinner.lat, null);
  assert.equal(dinner.lon, null);
  assert.equal(dinner.title, "Dîner au restaurant");
  assert.equal(saturday.stops.find(stop => stop.id === "sat-eiffel").start, "17:55");
});

test("le métro et la croisière ne sont pas tracés comme de faux trajets à pied", () => {
  assert.equal(DAYS.find(day => day.id === "sat").stops.find(stop => stop.id === "sat-notredame").breakBefore, true);
  assert.equal(DAYS.find(day => day.id === "sun").stops.find(stop => stop.id === "sun-trocadero").breakBefore, true);
});

test("toute étape sélectionnée a des coordonnées valides ; les zones ont un rayon", () => {
  for (const day of DAYS) for (const stop of day.stops) {
    if (stop.selected) {
      assert.ok(Number.isFinite(stop.lat) && Number.isFinite(stop.lon), day.name + " : « " + stop.title + " » n’a pas de coordonnées");
      assert.ok(Math.abs(stop.lat) <= 90 && Math.abs(stop.lon) <= 180);
    }
    if (stop.kind === "zone") assert.ok(stop.radius > 0, "« " + stop.title + " » est une zone sans rayon");
  }
});

test("chaque étape a un titre, une description et un lieu (itinéraire lisible)", () => {
  for (const day of DAYS) for (const stop of day.stops) {
    assert.ok(stop.title && stop.title.length > 2, day.id + "/" + stop.id + " : titre manquant");
    assert.ok(stop.note && stop.note.length > 5, day.id + "/" + stop.id + " : description manquante");
    assert.ok(stop.place, day.id + "/" + stop.id + " : lieu manquant");
  }
});

test("le HTML a des identifiants uniques et tous les sélecteurs de l’application existent", () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, "les id du HTML doivent être uniques");
  const wanted = new Set([...source.matchAll(/\$\(\s*["']#([A-Za-z0-9_-]+)["']/g)].map(match => match[1]));
  const dynamic = new Set([...source.matchAll(/\sid="([A-Za-z0-9_-]+)"/g)].map(match => match[1])); // créés par app.js lui-même
  const missing = [...wanted].filter(id => !ids.includes(id) && !dynamic.has(id));
  assert.deepEqual(missing, [], "chaque sélecteur #id d’app.js doit exister dans index.html");
});

test("les modules, le thème et le gabarit plein écran sont en place", () => {
  assert.ok(/<script[^>]+type="module"[^>]+src="\.\/app\.js"/.test(html), "app.js doit être chargé comme module");
  assert.ok(/<html[^>]+lang="fr"/.test(html), "la page doit être en français");
  assert.ok(/viewport-fit=cover/.test(html), "viewport-fit=cover pour les écrans à encoche");
  assert.ok(/id="map"/.test(html));
  assert.ok(/<div[^>]+id="map"[^>]+class="map"|<div[^>]+class="map"[^>]+id="map"/.test(html), "la carte porte la classe .map");
  assert.ok(/\.map\s*\{[^}]*position:\s*fixed[^}]*inset:\s*0/.test(css), "la carte doit occuper tout l’écran");
  assert.ok(css.includes(':root[data-theme="dark"]'), "thème sombre");
});

test("l’interface est en français : aucun libellé anglais courant dans le HTML visible", () => {
  const text = html.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");
  for (const word of ["Loading", "Settings", "Directions", "Today", "Cancel", "Submit", "Recalculate", "Start day"]) {
    assert.ok(!new RegExp("\\b" + word + "\\b").test(text), "libellé anglais trouvé : " + word);
  }
  for (const label of ["Je lance la journée", "Recalculer", "Agenda", "Itinéraire"]) assert.ok(html.includes(label) || source.includes(label), "libellé manquant : " + label);
});

test("les ressources locales du HTML et du service worker existent", async () => {
  const localRefs = [...html.matchAll(/(?:src|href)="\.\/([^"?#]+)/g)].map(match => match[1]);
  const cachedRefs = [...serviceWorker.matchAll(/"\.\/([^"]+)"/g)].map(match => match[1]);
  const missing = [];
  for (const path of new Set([...localRefs, ...cachedRefs])) {
    try { await access(new URL("../" + path, import.meta.url)); } catch { missing.push(path); }
  }
  assert.deepEqual(missing, [], "chaque ressource locale doit exister");
  for (const file of ["data.js", "logic.js", "app.js", "styles.css"]) assert.ok(serviceWorker.includes('"./' + file + '"'), file + " doit être pré-mis en cache");
});

test("les icônes du manifeste existent, ont la bonne taille et incluent un PNG adaptatif", async () => {
  const manifest = JSON.parse(await read("manifest.webmanifest"));
  const prefix = manifest.scope;
  assert.ok(manifest.icons.some(icon => icon.purpose === "maskable" && icon.type === "image/png"), "un PNG adaptatif est requis");
  assert.ok(manifest.icons.every(icon => !icon.purpose.includes(" ")), "ne pas mélanger les usages d’une icône");
  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith(prefix), icon.src + " doit être dans le périmètre du manifeste");
    const data = await readFile(new URL("../" + icon.src.slice(prefix.length), import.meta.url));
    if (icon.type === "image/png") assert.equal(data.readUInt32BE(16) + "x" + data.readUInt32BE(20), icon.sizes, icon.src + " : taille inattendue");
  }
  const ico = await readFile(new URL("../favicon.ico", import.meta.url));
  assert.equal(ico.readUInt16LE(2), 1, "favicon.ico doit être un fichier ICO");
  assert.ok(ico.readUInt16LE(4) >= 3, "favicon.ico doit contenir plusieurs tailles");
});

test("l’application conserve l’ajout d’étapes personnelles, l’export et le stockage compatible", () => {
  for (const feature of ["openStopDialog", "submitStop", "removeStop", "exportDayCalendar", "customStops:", 'STORAGE_KEY = "spaniel-state-v1"']) {
    assert.ok(source.includes(feature), "fonction manquante : " + feature);
  }
});

test("le GPS est déclenché par l’utilisateur ; la recherche Nominatim est limitée en fréquence", () => {
  assert.ok(source.includes('$("#locate-button").addEventListener("click"'));
  assert.ok(source.includes("lastPersonalGeocodeAt"));
  assert.ok(source.includes("1100 - (Date.now() - lastPersonalGeocodeAt)"));
  assert.ok(!/watchPosition\([^)]*\)\s*;?\s*\n\s*boot/.test(source), "aucun suivi GPS ne doit démarrer sans action de l’utilisateur");
});

test("le suivi GPS, le recalcul manuel et le recalcul automatique sont câblés", () => {
  for (const feature of ["watchPosition", "checkOffRoute", "manualRecalc", 'reason: "auto"', "pickShortestRoute", "#recalc-button", "#offroute-recalc", "#switch-reroute"]) {
    assert.ok(source.includes(feature), "élément manquant : " + feature);
  }
});

test("les gabarits adaptatifs (bureau / mobile) et le mode sombre sont définis", () => {
  assert.equal((css.match(/{/g) || []).length, (css.match(/}/g) || []).length, "feuille de style équilibrée");
  assert.ok(css.includes("@media (min-width: 900px)"), "gabarit bureau");
  assert.ok(css.includes("@media (max-width: 899.98px)"), "gabarit mobile");
  assert.ok(css.includes("prefers-reduced-motion"), "mouvement réduit");
  assert.ok(css.includes("safe-area-inset"), "zones sûres des écrans à encoche");
});

test("le verrou SOPP et le bouton de retour au hub sont conservés", () => {
  assert.ok(html.indexOf("sopp-gate.js") > -1 && html.indexOf("sopp-gate.js") < html.indexOf("styles.css"), "sopp-gate.js doit être chargé en premier");
  assert.ok(html.includes("sopp-home-float.js"));
  assert.ok(source.includes("has-sopp-float"));
});

test("la carte MapLibre, les vues 2D/3D et les fonds de carte sont câblés (plus de Leaflet)", async () => {
  assert.ok(/maplibre-gl\.js/.test(html) && /maplibre-gl\.css/.test(html), "MapLibre doit être chargé");
  assert.ok(!/leaflet/i.test(html + source + serviceWorker), "Leaflet ne doit plus être référencé");
  for (const feature of ["new maplibregl.Map", "setViewMode", "applyBasemap", "navigationBearing", "followCamera", "resetNorth", "setBasemap"]) {
    assert.ok(source.includes(feature), "élément manquant : " + feature);
  }
  for (const id of ["view-top", "view-nav", "compass-button", "layers-button", "layers-pop"]) assert.ok(html.includes('id="' + id + '"'), "id manquant : " + id);
  assert.ok(css.includes(".maplibregl-"), "styles MapLibre");
  for (const file of ["maplibre/maplibre-gl.js", "maplibre/maplibre-gl.css", "dark-matter/style.json"]) {
    await access(new URL("../assets/vendor/" + file, import.meta.url));
  }
  assert.ok(serviceWorker.includes("./basemap.js") && serviceWorker.includes("maplibre-gl.js"), "le service worker met en cache MapLibre et basemap.js");
});

test("la DA de PEPPER est appliquée : palette, police et dégradé corail ; le logo et la disposition sont inchangés", () => {
  for (const token of ["#090a0c", "#121417", "#ed78c5", "#f2a66f", "#b4d58a", "#8bd9e8", "#f5b47c", "#ee8f78"]) {
    assert.ok(css.includes(token), "couleur PEPPER absente : " + token);
  }
  assert.ok(/@font-face\s*{[^}]*Space Grotesk/.test(css) && html.includes("space-grotesk-latin.woff2"), "police Space Grotesk (comme PEPPER), hébergée");
  assert.ok(!css.includes("#1a73e8"), "plus de bleu Google Maps");
  assert.ok(html.includes('class="brand-icon"'), "le logo de la marque est conservé");
  assert.ok(css.includes("--panel-w: 408px"), "la largeur du panneau (disposition) est inchangée");
});

test("mode navigation (téléphone) : bandeau « Prochaine activité », carte de l’activité en cours, fonds de carte accessibles", () => {
  for (const id of ["nav-banner", "nav-card"]) assert.ok(html.includes('id="' + id + '"'), "élément manquant : " + id);
  for (const feature of ["navMode", "renderNav", "updateNavLive", "navTravel", 'data-act="nav-off"', 'data-act="nav-on"', "Prochaine activité", "Activité en cours"]) {
    assert.ok(source.includes(feature), "élément manquant : " + feature);
  }
  assert.ok(css.includes("body.nav-mode .panel"), "la liste des étapes est masquée en mode navigation");
  assert.ok(/\.nav-banner\s*\{/.test(css) && /\.nav-card\s*\{/.test(css));
  assert.ok(!/(?<!nav-mode )#layers-button[^{]*\{\s*display:\s*none/.test(css), "le bouton des fonds de carte reste visible sur téléphone");
  assert.ok(["auto", "plan", "satellite"].every(name => html.includes('data-basemap-choice="' + name + '"')), "fonds Auto / Plan / Satellite");
  assert.ok(!html.includes('data-basemap-choice="dark"'), "plus de fond Sombre dans les calques");
  assert.ok(!/transitous/i.test(source + html), "plus de calque ni de service de transports en commun (seul le lien « Ouvrir dans Maps » de l’arrivée à l’hôtel demande un trajet en transports)");
});

test("audit : le téléphone en paysage reprend la disposition bureau (mêmes seuils en CSS et en JS), cibles tactiles et contrastes", () => {
  const query = "(min-width: 640px) and (max-height: 500px)";
  assert.ok(source.includes('"(min-width: 900px), ' + query + '"'), "isDesktop() inclut le paysage téléphone");
  assert.ok(css.includes("@media (min-width: 900px), " + query), "le bloc bureau inclut le paysage téléphone");
  assert.ok(css.includes("@media (max-width: 899.98px) and (not (" + query + "))"), "le bloc mobile exclut le paysage téléphone");
  assert.ok(/@media \(pointer: coarse\)[^{]*\{[^}]*min-height: 44px/.test(css), "cibles tactiles d’au moins 44 px");
  assert.ok(!/\.now-next \.now-badge \{ font-size: 10\.5px/.test(css), "aucun texte sous 11 px");
});

test("modes Carte / Calendrier, météo Open-Meteo, bouton de position et réglages iPhone / Mac", () => {
  for (const id of ["calendar-view", "view-switch", "weather-pop", "cal-grid", "cal-detail", "cal-run", "locate-ico"]) assert.ok(html.includes('id="' + id + '"'), "élément manquant : " + id);
  assert.ok(html.includes('data-app-view="map"') && html.includes('data-app-view="calendar"'), "bascule Carte / Calendrier");
  assert.ok(/appView: "map"/.test(source), "le mode carte est le mode par défaut");
  assert.ok(!source.includes("localStorage.setItem(\"spaniel-appview"), "le mode d’affichage n’est pas mémorisé : la carte reste le défaut");
  for (const feature of ["fetchWeather", "weatherHours", "renderCalendar", "setAppView", "onShortcut", "api.open-meteo.com", "forecast_days", 'dataset.state']) {
    assert.ok(source.includes(feature), "élément manquant : " + feature);
  }
  assert.ok(!/open-meteo\.com\/v1\/forecast[^"]*(apikey|key=)/i.test(source), "aucune clé dans l’appel météo");
  assert.ok(source.includes("off-center") && css.includes('#locate-button[data-state="off-center"]'), "états du bouton de position");
  assert.ok(!source.includes("agenda-dialog"), "l’ancien dialogue d’agenda est remplacé par le mode Calendrier");
  assert.ok(html.includes("apple-mobile-web-app-capable") && html.includes("viewport-fit=cover"), "réglages iPhone (écran d’accueil)");
  assert.ok(css.includes("overscroll-behavior: none") && css.includes("(display-mode: standalone)"), "iOS : pas de rebond, barre d’état");
  assert.ok(css.includes("var(--safe-l)") && css.includes("var(--safe-r)"), "encoche en paysage prise en compte");
  assert.ok(css.includes("@media (min-width: 1600px)"), "grands écrans Mac");
});

test("légèreté : police hébergée (aucun service tiers), icônes allégées, tout est précaché", async () => {
  assert.ok(!/fonts\.(googleapis|gstatic)\.com/.test(html + css + source), "plus de Google Fonts");
  assert.ok(!/DM Sans/.test(css), "plus de police de secours inutilisée");
  assert.ok((await stat(new URL("../assets/fonts/space-grotesk-latin.woff2", import.meta.url))).size < 30000, "police < 30 Ko");
  for (const [icon, max] of [["icon-512.png", 16000], ["icon-192.png", 8000], ["icon-maskable-512.png", 14000], ["apple-touch-icon.png", 8000]]) {
    assert.ok((await stat(new URL("../assets/icons/" + icon, import.meta.url))).size < max, icon + " trop lourd");
  }
  assert.ok(serviceWorker.includes("space-grotesk-latin.woff2"), "la police est précachée (hors ligne)");
  assert.ok(html.includes('rel="preload"') && html.includes('href="https://api.maptiler.com"'), "préchargement police + préconnexion MapTiler");
  assert.ok(!/\bnowStopLine\b/.test(source), "code mort retiré");
});

test("utilisabilité : itinéraire dans Plans / Maps, copie d’adresse, partage, impression, conseils du jour", () => {
  for (const feature of ["maps.apple.com", "google.com/maps/dir", "dirflg", "travelmode", 'data-act="copy"', "navigator.share", "window.print", "dayText(d)", "tip.dataset.days"]) {
    assert.ok(source.includes(feature), "élément manquant : " + feature);
  }
  for (const id of ["share-day", "print-day", "export-day"]) assert.ok(html.includes('id="' + id + '"'), id);
  assert.ok(css.includes("@media print") && css.includes(".stop-actions"), "feuille d’impression");
  assert.ok(/data-days="sat"/.test(html) && /data-days="sun"/.test(html), "conseils rattachés à une journée");
});

test("dayText : titre puis une ligne par étape, étapes sans horaire à la fin", () => {
  const text = dayText({ name: "Samedi 12 décembre", subtitle: "Opéra", stops: [
    { title: "Sans heure", place: "", start: "" },
    { title: "Petit-déjeuner", place: "35 avenue de l’Opéra", start: "10:00", end: "10:45" },
    { title: "Spectacle", place: "", start: "21:00", end: "" }
  ] }).split("\n");
  assert.equal(text[0], "Samedi 12 décembre — Opéra");
  assert.equal(text[2], "10:00–10:45 · Petit-déjeuner — 35 avenue de l’Opéra");
  assert.equal(text[3], "21:00 · Spectacle");
  assert.equal(text[4], "Sans horaire · Sans heure");
});

test("audit (fond) : heure de Paris, GPS sans course, focus clavier, confirmation de fin de journée, .ics à fuseau, cache cohérent", () => {
  assert.ok(/wallClockIn\(\)/.test(source) && !/isoDate\(new Date\(\)\)/.test(source), "l’horloge de l’application suit Paris, pas l’appareil");
  for (const feature of ["gpsGen", "current = () => gen === gpsGen", "smartHost", "onGroupArrows", "requestEndDay", "Touche encore pour terminer", "BEGIN:VTIMEZONE", "TZID=Europe/Paris", "Array.isArray(saved.stops[di])", "geoDistance(pos"]) {
    assert.ok(source.includes(feature), "élément manquant : " + feature);
  }
  assert.ok(/DAYS\[state\.run\.dayIndex\]\.date !== isoDate\(now\(\)\)/.test(source), "une journée oubliée se termine après minuit");
  // service worker : cœur (page, scripts, styles) réseau d’abord et revalidé ; précache sans cache HTTP ; mises à jour attendues
  assert.ok(serviceWorker.includes("const CORE") && serviceWorker.includes('cache: "no-cache"') && serviceWorker.includes('cache: "reload"'), "cœur réseau d’abord, précache à jour");
  assert.ok((serviceWorker.match(/event\.waitUntil/g) || []).length >= 4, "les écritures de cache sont attendues par le worker");
  assert.ok(/mosquito-shell-v\d+/.test(serviceWorker));
});

test("audit (forme) : tracé au premier plan, commandes de la carte sans chevauchement, impression depuis le calendrier", () => {
  assert.ok(/TOP = undefined/.test(source) && (source.match(/\}, TOP\);/g) || []).length === 6, "les six couches du tracé sont ajoutées au-dessus du fond (aucun « before »)");
  assert.ok(/body\[data-sheet="half"\]:not\(\.nav-mode\) \.fabs \.weather-chip\.in-fabs/.test(css) && /body\[data-sheet="half"\] \.fabs \.view-group/.test(css), "feuille à moitié ouverte : commandes réduites");
  assert.ok(/body\.view-calendar \.panel/.test(css.slice(css.indexOf("@media print"))), "l’impression fonctionne aussi depuis le calendrier");
  assert.ok(css.includes(".stop-warn") && source.includes("tightLegs(d.stops, state.mode)"), "trajets serrés signalés");
});

test("chaque étape a une icône de type (manger, visite, balade, hébergement…) définie dans le sprite", async () => {
  const { stopKind } = await import("../logic.js");
  const kinds = new Set();
  for (const day of DAYS) for (const stop of day.stops) {
    const kind = stopKind(stop);
    assert.notEqual(kind, "other", "icône générique pour " + stop.id);
    assert.match(html, new RegExp('id="i-k-' + kind + '"'));
    kinds.add(kind);
  }
  assert.equal(stopKind(DAYS[1].stops.find(s => s.id === "fri-breakfast")), "food");
  assert.equal(stopKind(DAYS[2].stops.find(s => s.id === "sat-champs")), "nature");
  assert.equal(stopKind(DAYS[1].stops.find(s => s.id === "fri-notredame")), "culture");
  assert.equal(stopKind(DAYS[1].stops.find(s => s.id === "fri-hotel-rest")), "stay");
  assert.equal(stopKind({ category: "Ajout personnel" }), "other");
  assert.match(html, /id="i-k-other"/);
  assert.match(source, /ico\("k-" \+ stopKind\(s\)\)/);
});

test("la météo couvre les 24 prochaines heures avec un bilan (température, pluie cumulée, vent)", () => {
  assert.match(source, /const WX_HOURS = 24/);
  assert.match(source, /function weatherStats/);
  for (const field of ["apparent_temperature", "precipitation_probability", "precipitation", "wind_speed_10m"]) assert.ok(source.includes(field), field);
  assert.match(source, /24 PROCHAINES HEURES/);
  assert.match(css, /\.wx-strip \{ display: grid; grid-template-columns: repeat\(6/);
});

test("jeudi 10 : train Bordeaux → Paris, métro puis arrivée à l’hôtel Léonard de Vinci (Paris 11e)", () => {
  const thu = DAYS.find(day => day.id === "thu");
  assert.deepEqual(thu.stops.map(s => s.id), ["thu-train", "thu-arrival", "thu-metro", "thu-hotel"]);
  const train = thu.stops[0];
  assert.equal(train.start, "20:46");
  assert.equal(train.end, "23:22");
  assert.match(train.title + train.place, /Bordeaux/);
  assert.match(train.place, /Montparnasse/);
  const hotelFri = DAYS.find(day => day.id === "fri").stops[0];
  const hotelThu = thu.stops.find(s => s.id === "thu-hotel");
  assert.equal(hotelThu.lat, hotelFri.lat);
  assert.equal(hotelThu.lon, hotelFri.lon);
  assert.match(hotelThu.place, /Léonard de Vinci.*75011/);
  assert.equal(hotelThu.transit, true);
  assert.equal(hotelThu.breakBefore, true);
});

test("l’état enregistré est relu par identifiant de jour (l’ancien format ven / sam / dim reste compatible)", () => {
  assert.match(source, /LEGACY_DAY_IDS = \["fri", "sat", "sun"\]/);
  assert.match(source, /dayIds: DAYS\.map\(d => d\.id\)/);
});

test("dimanche 13 : retour à l’hôtel, métro, arrivée en gare 15 min avant le TGV de 21 h 39", () => {
  const sun = DAYS.find(day => day.id === "sun");
  const ids = sun.stops.map(s => s.id);
  assert.deepEqual(ids.slice(-4), ["sun-hotel-bags", "sun-metro", "sun-station", "sun-train"]);
  const station = sun.stops.find(s => s.id === "sun-station");
  const train = sun.stops.find(s => s.id === "sun-train");
  assert.equal(train.start, "21:39");
  assert.match(train.place, /Montparnasse.*Bordeaux/);
  assert.equal(station.start, "21:24");
  assert.equal(station.end, train.start);
  assert.match(station.place, /Montparnasse/);
  assert.equal(station.transit, true);
  assert.ok(Number.isFinite(station.lat) && Number.isFinite(station.lon));
  const hm = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
  sun.stops.forEach((s, i) => { if (i) assert.ok(hm(s.start) >= hm(sun.stops[i - 1].end) - 0, s.id + " ne chevauche pas l’étape précédente"); });
});

test("guidage : consignes en français, icônes et position sur le trajet", async () => {
  const { compactSteps, stepInstruction, maneuverIcon, locateStep } = await import("../logic.js");
  const mk = (type, modifier, distance, name = "", extra = {}) => ({ name, distance, duration: distance / 1.3, maneuver: { type, modifier, location: [2.35, 48.86], ...extra } });
  const steps = compactSteps({ legs: [{ steps: [mk("depart", "", 120, "Rue A"), mk("turn", "right", 200, "Rue B"), mk("turn", "left", 60, "Rue C"), mk("roundabout", "right", 80, "Place D", { exit: 2 }), mk("arrive", "left", 0, "")] }] });
  assert.equal(steps.length, 5);
  assert.deepEqual(steps.map(s => s.along), [0, 120, 320, 380, 460]);
  assert.equal(stepInstruction(steps[1]), "Tournez à droite");
  assert.equal(stepInstruction(steps[2]), "Tournez à gauche");
  assert.equal(stepInstruction(steps[3]), "Au rond-point, prenez la 2e sortie");
  assert.match(stepInstruction(steps[4]), /arrivé.*à gauche/);
  assert.equal(stepInstruction({ type: "turn", modifier: "uturn" }), "Faites demi-tour");
  assert.equal(stepInstruction({ type: "turn", modifier: "straight" }), "Continuez tout droit");
  assert.equal(stepInstruction({ type: "turn", modifier: "slight right" }), "Tournez légèrement à droite");
  assert.equal(maneuverIcon(steps[1]), "m-right");
  assert.equal(maneuverIcon({ type: "turn", modifier: "sharp left" }), "m-sharp-left");
  assert.equal(maneuverIcon(steps[3]), "m-roundabout");
  assert.equal(maneuverIcon(steps[4]), "m-arrive-left");
  assert.equal(maneuverIcon({ type: "turn", modifier: "uturn" }), "m-uturn");
  const a = locateStep(steps, 30);
  assert.equal(a.step.name, "Rue B"); assert.equal(a.dist, 90); assert.equal(a.then, null);
  const b = locateStep(steps, 300);
  assert.equal(b.step.name, "Rue C"); assert.equal(b.dist, 20); assert.equal(b.then.name, "Place D");
  const c = locateStep(steps, 455);
  assert.equal(c.step.type, "arrive"); assert.equal(c.arrived, true);
  assert.equal(locateStep(steps.slice(0, 1), 10), null);
  assert.equal(locateStep(steps, 5000).step.type, "arrive");
});

test("guidage pas à pas : itinéraire avec étapes, bandeau de manœuvre et barre d’arrivée (téléphone et bureau)", () => {
  assert.match(source, /steps=" \+ steps/);
  assert.match(source, /fetchRoute\(\[plan\.leg\.from, plan\.leg\.to\], \{ cache: false, steps: true \}\)/);
  assert.match(source, /function navGuidance\(\)/);
  assert.match(source, /const navMode = \(\) => state\.run\.active && state\.navUi;/);
  for (const id of ["m-straight", "m-left", "m-right", "m-slight-left", "m-slight-right", "m-sharp-left", "m-sharp-right", "m-uturn", "m-roundabout", "m-arrive"]) assert.ok(html.includes('id="i-' + id + '"'), id);
  assert.match(css, /\.nav-banner\.is-turn \{ background: #0b6b4f/);
  assert.match(css, /\.nav-eta-main strong/);
  assert.match(css, /@media \(min-width: 900px\), \(min-width: 640px\) and \(max-height: 500px\) \{\n  body\.nav-mode \.nav-banner/);
});

test("boussole : cap déduit des capteurs d’orientation (iOS, Android à plat et debout)", async () => {
  const { headingFromOrientation } = await import("../logic.js");
  const near = (a, b) => assert.ok(Math.abs(((a - b + 540) % 360) - 180) < 0.5, a + " ≠ " + b);
  assert.equal(headingFromOrientation(null), null);
  assert.equal(headingFromOrientation({ alpha: 10, beta: 0, gamma: 0, absolute: false }), null, "mesure relative : ignorée");
  near(headingFromOrientation({ webkitCompassHeading: 123 }), 123);
  near(headingFromOrientation({ webkitCompassHeading: 350 }, 90), 80);
  near(headingFromOrientation({ alpha: 0, beta: 0, gamma: 0, absolute: true }), 0);
  near(headingFromOrientation({ alpha: 90, beta: 0, gamma: 0, absolute: true }), 270);
  near(headingFromOrientation({ alpha: 0, beta: 90, gamma: 0, absolute: true }), 0);
  near(headingFromOrientation({ alpha: 90, beta: 90, gamma: 0, absolute: true }), 270);
  near(headingFromOrientation({ alpha: 270, beta: 60, gamma: 0, absolute: true }), 90);
});

test("position en journée lancée : flèche orange et carte qui tourne avec l’utilisateur (boussole)", () => {
  assert.match(source, /function startCompass\(\)/);
  assert.match(source, /requestPermission/);
  assert.match(source, /deviceorientationabsolute/);
  assert.match(source, /if \(compassFresh\(\)\) return compass\.heading;/);
  assert.match(source, /pitchAlignment: "viewport"/);
  assert.match(source, /startCompass\(\); startGps\(\{ fromRun: true/);
  assert.match(css, /\.me-arrow \{[^}]*fill: var\(--me\)/);
  assert.match(css, /\.me-wrap\.is-arrow \.me, \.me-wrap\.is-arrow \.me-cone \{ display: none; \}/);
});
