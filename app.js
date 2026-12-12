import { DAYS } from "./data.js";
import {
  parseMinutes, formatClock, formatSpan, formatIn, formatDistance, formatDuration, isoDate, minutesOfDay,
  hasPosition, haversine, projectOnLine, remainingLine, getDayStatus, layoutDayEvents, agendaRange, planRoute,
  pickShortestRoute, estimateRoute, routeCacheKey, checkOffRoute, zoneContaining, resolveTheme, ARRIVAL_RADIUS_M,
  dayText, stopKind, compactSteps, headingFromOrientation, stepInstruction, maneuverIcon, locateStep, tightLegs, wallClockIn, haversine as geoDistance, circlePolygon, navigationBearing, smoothBearing, bearingDeg, haversine as distanceBetween, MIN_TRACK_DISTANCE_M, MIN_MOVING_SPEED_MS
} from "./logic.js";
import {
  BASEMAP_CHOICES, BASEMAP_LABELS, DARK_MATTER_URL, DARK_MATTER_ICONS, BUILDINGS_LAYER_ID, resolveBasemap, maptilerStyleUrl,
  rasterFallbackStyle, fallbackStyle, findBuildingTarget, buildingLayerSpec
} from "./basemap.js";
/* =========================================================================
   MOSQUITO — interface : carte plein écran, itinéraire, agenda, « Je lance la journée »,
   position en direct et recalcul du chemin le plus court.
   Les décisions (activité en cours, plan de trajet, sortie de parcours…) vivent dans logic.js.
   ========================================================================= */

const $ = (selector, root) => (root || document).querySelector(selector);
const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));

const STORAGE_KEY = "spaniel-state-v1";
const ROUTERS = {
  walk: "https://routing.openstreetmap.de/routed-foot/route/v1/driving/",
  bike: "https://routing.openstreetmap.de/routed-bike/route/v1/driving/",
  car: "https://routing.openstreetmap.de/routed-car/route/v1/driving/"
};
const MODE_LABEL = { walk: "à pied", bike: "à vélo", car: "en voiture" };
const MODE_ORDER = ["walk", "bike", "car"];
const REROUTE_MIN_GAP_MS = 15000;
const TICK_MS = 15000;
const SIM_SPEEDS = [1, 60];

const state = {
  dayIndex: 0, mode: "walk", themePref: "auto", theme: "light",
  zonesVisible: true, autoReroute: true, basemapPref: "auto", basemap: "dark", viewMode: "top",
  appView: "map", calRange: "all", view: "itinerary", filter: "all", selectedId: null, sheet: "peek", panelCollapsed: false,
  nowCompact: false, navUi: true, preNavView: null, navTarget: null,
  run: { active: false, dayIndex: 0, sim: null },
  gps: { watchId: null, pending: false, position: null, follow: false, startedByRun: false, pendingManual: false, heading: null, speed: null, previous: null, trail: [] },
  route: { token: 0, busy: false, plan: null, leg: null, segments: [], approx: false, error: false },
  offCount: 0, lastRerouteAt: 0, signature: null,
  map: null, styleReady: false, buildings: false, markers: [], tips: [], hoverPopup: null, userMarker: null, navBearing: null
};
const routeCache = new Map();
const pad2 = n => String(n).padStart(2, "0");
let editingStopId = null;
const SHEET = { peek: 160, half: 420, full: 700 };

/* ------------------------------------------------------------------ utilitaires */

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}
const ico = (name, extra) => '<svg class="ico' + (extra ? " " + extra : "") + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const IS_APPLE = /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const isDesktop = () => window.matchMedia("(min-width: 900px), (min-width: 640px) and (max-height: 500px)").matches;
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const dayColor = index => cssVar("--day-" + (DAYS[index] && DAYS[index].color != null ? DAYS[index].color : index % 3)) || "#ed78c5";
const day = () => DAYS[state.dayIndex];
const hasGeo = stop => hasPosition(stop);

/** Horloge de l’application : l’heure réelle, ou l’heure simulée en mode démonstration. */
function now() {
  const sim = state.run.sim;
  return sim ? new Date(sim.base + (Date.now() - sim.realStart) * sim.speed) : wallClockIn();
}
const nowMin = () => minutesOfDay(now());
const isLiveDay = d => d.date === isoDate(now());
/** Position utilisée pour les trajets (ignorée en simulation : elle n’a aucun rapport avec l’heure simulée). */
const effectivePosition = () => (state.run.sim ? null : state.gps.position);

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("is-visible");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("is-visible"), 3200);
}

/* -------------------------------------------------------------------- stockage */

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      theme: state.themePref, mode: state.mode, dayIndex: state.dayIndex,
      zones: state.zonesVisible, autoReroute: state.autoReroute, basemap: state.basemapPref, view: state.viewMode,
      run: state.run.active && !state.run.sim ? { active: true, dayIndex: state.run.dayIndex } : null,
      dayIds: DAYS.map(d => d.id),
      stops: DAYS.map(d => d.stops.map(s => ({ id: s.id, selected: s.selected, done: !!s.done }))),
      customStops: DAYS.map(d => d.stops.filter(s => s.custom).map(s => ({ ...s })))
    }));
  } catch (error) { /* stockage local facultatif */ }
}

const LEGACY_DAY_IDS = ["fri", "sat", "sun"];

function restoreState() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); } catch (error) { saved = null; }
  if (!saved) return null;
  if (["auto", "dark", "light"].includes(saved.theme)) state.themePref = saved.theme;
  if (MODE_ORDER.includes(saved.mode)) state.mode = saved.mode;
  // Les jours enregistrés sont repérés par leur identifiant ; sans identifiant (ancien format), c’étaient ven / sam / dim.
  const savedIds = Array.isArray(saved.dayIds) ? saved.dayIds : LEGACY_DAY_IDS;
  const rankOf = day => savedIds.indexOf(day.id);
  if (Number.isInteger(saved.dayIndex) && saved.dayIndex >= 0 && saved.dayIndex < savedIds.length) {
    const found = DAYS.findIndex(d => d.id === savedIds[saved.dayIndex]);
    if (found >= 0) state.dayIndex = found;
  }
  if (typeof saved.zones === "boolean") state.zonesVisible = saved.zones;
  if (BASEMAP_CHOICES.includes(saved.basemap)) state.basemapPref = saved.basemap; // l’ancien choix « Sombre » retombe sur Auto
  if (saved.view === "nav" || saved.view === "top") state.viewMode = saved.view;
  if (typeof saved.autoReroute === "boolean") state.autoReroute = saved.autoReroute;
  if (Array.isArray(saved.stops)) {
    DAYS.forEach(d => {
      const di = rankOf(d), savedDay = di >= 0 && Array.isArray(saved.stops[di]) ? saved.stops[di] : [];
      d.stops.forEach(s => {
        const found = savedDay.find(x => x && x.id === s.id);
        if (!found) return;
        if (typeof found.selected === "boolean") s.selected = found.selected;
        if (typeof found.done === "boolean") s.done = found.done;
      });
    });
  }
  if (Array.isArray(saved.customStops)) {
    DAYS.forEach(d => {
      const di = rankOf(d);
      (di >= 0 && Array.isArray(saved.customStops[di]) ? saved.customStops[di] : []).forEach(s => {
        if (!s || typeof s.id !== "string" || d.stops.some(existing => existing.id === s.id)) return;
        const lat = s.lat == null ? NaN : Number(s.lat), lon = s.lon == null ? NaN : Number(s.lon);
        const time = v => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v || "") ? v : "");
        d.stops.push({
          id: s.id, title: String(s.title || "Étape personnelle").slice(0, 100), place: String(s.place || "").slice(0, 180),
          note: String(s.note || "").slice(0, 240), start: time(s.start), end: time(s.end), category: "Ajout personnel", custom: true,
          lat: Number.isFinite(lat) && Math.abs(lat) <= 90 ? lat : null, lon: Number.isFinite(lon) && Math.abs(lon) <= 180 ? lon : null,
          selected: !!s.selected, done: !!s.done
        });
      });
      sortStops(d);
    });
  }
  return saved;
}

function sortStops(d) {
  d.stops.sort((a, b) => (parseMinutes(a.start) ?? 9999) - (parseMinutes(b.start) ?? 9999));
}

/* ----------------------------------------------------------------------- thème */

function systemScheme() {
  if (!window.matchMedia) return null;
  if (window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
  if (window.matchMedia("(prefers-color-scheme: light)").matches) return "light";
  return null;
}

function applyTheme() {
  state.theme = resolveTheme({ pref: state.themePref, system: systemScheme(), minutes: minutesOfDay(new Date()) });
  document.documentElement.dataset.theme = state.theme;
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", state.theme === "dark" ? "#090a0c" : "#f6f0ec");
  applyBasemap();
  syncSettingsUi();
  if (state.map) { renderMarkers(); drawRoute(); }
}

/* ------------------------------------------------------------------------ carte */

const NAV_PITCH = 62;
const NAV_ZOOM = 17;
const STYLE_TIMEOUT_MS = 9000;
const EMPTY_FC = { type: "FeatureCollection", features: [] };
const lonLat = c => [c[1], c[0]];

/** Données des couches dessinées sur la carte (conservées pour être rechargées avec le style). */
const overlay = { zones: EMPTY_FC, route: EMPTY_FC, leg: EMPTY_FC, accuracy: EMPTY_FC };
let styleTimer = 0;
let styleTried = 0;
let darkMatterJson = null;

function showMapError(message) {
  const target = $("#map");
  target.innerHTML = '<div class="map-error"><p>' + esc(message) + '</p><button class="btn btn-tonal" type="button" id="map-retry">Réessayer</button></div>';
  $("#map-retry").addEventListener("click", () => location.reload());
}

function initMap() {
  const target = $("#map");
  if (!window.maplibregl) { showMapError("La carte n’a pas pu être chargée. Vérifie ta connexion internet."); return; }
  state.basemap = resolveBasemap(state.basemapPref, state.theme);
  let map;
  try {
    map = new maplibregl.Map({
      container: target, style: maptilerStyleUrl(state.basemap), center: [2.337, 48.862], zoom: 12.5,
      attributionControl: false, maxPitch: 75, fadeDuration: 120, pitch: state.viewMode === "nav" ? NAV_PITCH : 0
    });
  } catch (error) {
    showMapError("Ta carte nécessite WebGL, qui n’est pas disponible sur cet appareil ou ce navigateur.");
    return;
  }
  state.map = map;
  map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
  // Mobile : crédits repliés (bouton « i ») pour ne pas masquer la carte ni le bouton de recalcul.
  map.once("load", () => { const at = map.getContainer().querySelector(".maplibregl-ctrl-attrib"); if (at && window.matchMedia("(max-width: 899.98px)").matches) at.classList.remove("maplibregl-compact-show"); });
  map.on("style.load", onStyleLoad);
  map.on("styleimagemissing", event => addDarkMatterIcon(event.id));
  map.on("error", event => {
    if (!state.styleReady && event && event.error && !event.sourceId && !event.tile) {
      clearTimeout(styleTimer);
      styleTimer = setTimeout(escalateStyle, 300);
    }
  });
  map.on("move", () => { syncCompass(); updateNavArrow(); });
  map.on("pitchend", event => {
    if (!event.originalEvent) return;
    const nav = map.getPitch() >= 25;
    if (nav !== (state.viewMode === "nav")) setViewMode(nav ? "nav" : "top", { camera: false });
  });
  map.on("dragstart", () => { if (state.gps.follow) { state.gps.follow = false; syncGpsUi(); applyPadding(); } });
  armStyleTimer();
  syncCompass();
}

/* ---- fonds de carte : MapTiler, puis repli (Dark Matter embarqué / OpenFreeMap / Esri / raster) */

function armStyleTimer() {
  clearTimeout(styleTimer);
  styleTimer = setTimeout(() => { if (!state.styleReady) escalateStyle(); }, STYLE_TIMEOUT_MS);
}

async function loadJson(url) {
  if (darkMatterJson && url === DARK_MATTER_URL) return darkMatterJson;
  const response = await fetch(url);
  if (!response.ok) throw new Error("style introuvable");
  const data = await response.json();
  if (url === DARK_MATTER_URL) darkMatterJson = data;
  return data;
}

function escalateStyle() {
  const map = state.map, name = state.basemap;
  if (!map || state.styleReady) return;
  styleTried += 1;
  if (styleTried === 1) fallbackStyle(name, loadJson).then(style => { if (state.map && state.basemap === name && !state.styleReady) { map.setStyle(style, { diff: false }); armStyleTimer(); } });
  else if (styleTried === 2) map.setStyle(rasterFallbackStyle(name), { diff: false });
}

function addDarkMatterIcon(id) {
  const file = DARK_MATTER_ICONS[id], map = state.map;
  if (!file || !map || map.hasImage(id)) return;
  const image = new Image();
  image.onload = () => { try { if (state.map && !state.map.hasImage(id)) state.map.addImage(id, image); } catch (error) { /* ignoré */ } };
  image.src = file;
}

/** (Re)charge le fond de carte voulu si le fond effectif a changé. */
function applyBasemap({ force = false } = {}) {
  const next = resolveBasemap(state.basemapPref, state.theme);
  const changed = next !== state.basemap;
  state.basemap = next;
  syncSettingsUi();
  if (!state.map || (!changed && !force)) return;
  state.styleReady = false; styleTried = 0;
  state.map.setStyle(maptilerStyleUrl(next), { diff: false });
  armStyleTimer();
}

function setBasemapPref(pref) {
  if (!BASEMAP_CHOICES.includes(pref) || pref === state.basemapPref) { setLayersPop(false); return; }
  state.basemapPref = pref;
  saveState();
  applyBasemap();
  drawRoute();
  setLayersPop(false);
  showToast("Fond de carte : " + BASEMAP_LABELS[pref] + (pref === "auto" ? " (" + BASEMAP_LABELS[state.basemap].toLowerCase() + " actuellement)" : "") + ".");
}

function firstSymbolId() {
  const layers = state.map.getStyle().layers || [];
  const symbol = layers.find(layer => layer.type === "symbol");
  return symbol ? symbol.id : undefined;
}

/** Ajoute (ou rajoute après un changement de style) les couches propres à MOSQUITO. */
function onStyleLoad() {
  const map = state.map;
  if (!map) return;
  state.styleReady = true;
  clearTimeout(styleTimer);
  // Zones et précision GPS sous les libellés ; le tracé de l’itinéraire (TOP) au-dessus de tout le fond de carte, libellés et pictos compris.
  const before = firstSymbolId(), dark = state.basemap === "dark", TOP = undefined;
  const casing = dark ? "#0f1318" : "#ffffff";
  try {
    const target = findBuildingTarget(map.getStyle());
    state.buildings = !!target.has3d || !!target.source;
    if (target.source) map.addLayer(buildingLayerSpec(target, dark ? "dark" : "light"), target.beforeId);
    map.addSource("spaniel-zones", { type: "geojson", data: overlay.zones });
    map.addLayer({ id: "spaniel-zones-fill", type: "fill", source: "spaniel-zones", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.14 } }, before);
    map.addLayer({ id: "spaniel-zones-line", type: "line", source: "spaniel-zones", paint: { "line-color": ["get", "color"], "line-width": 1.8, "line-dasharray": [3, 3], "line-opacity": 0.9 } }, before);
    map.addSource("spaniel-route", { type: "geojson", data: overlay.route });
    map.addLayer({ id: "spaniel-route-casing", type: "line", source: "spaniel-route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": casing, "line-width": 9, "line-opacity": 0.9 } }, TOP);
    map.addLayer({ id: "spaniel-route-line", type: "line", source: "spaniel-route", filter: ["!", ["get", "approx"]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": 5, "line-opacity": ["get", "opacity"] } }, TOP);
    map.addLayer({ id: "spaniel-route-approx", type: "line", source: "spaniel-route", filter: ["get", "approx"], layout: { "line-cap": "butt", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": 4, "line-dasharray": [1, 2], "line-opacity": 0.95 } }, TOP);
    map.addSource("spaniel-leg", { type: "geojson", data: overlay.leg });
    map.addLayer({ id: "spaniel-leg-casing", type: "line", source: "spaniel-leg", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": casing, "line-width": 11, "line-opacity": 0.95 } }, TOP);
    map.addLayer({ id: "spaniel-leg-line", type: "line", source: "spaniel-leg", filter: ["!", ["coalesce", ["get", "approx"], false]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["coalesce", ["get", "color"], "#ed78c5"], "line-width": 6.5 } }, TOP);
    map.addLayer({ id: "spaniel-leg-approx", type: "line", source: "spaniel-leg", filter: ["coalesce", ["get", "approx"], false], layout: { "line-cap": "butt", "line-join": "round" }, paint: { "line-color": ["coalesce", ["get", "color"], "#ed78c5"], "line-width": 5, "line-dasharray": [1, 2] } }, TOP);
    map.addSource("spaniel-accuracy", { type: "geojson", data: overlay.accuracy });
    map.addLayer({ id: "spaniel-accuracy-fill", type: "fill", source: "spaniel-accuracy", paint: { "fill-color": "#f4872b", "fill-opacity": 0.18 } }, before);
  } catch (error) {
    console.error("MOSQUITO carte :", error);
  }
  syncBuildings();
}

function setOverlay(name, sourceId, data) {
  overlay[name] = data;
  const source = state.map && state.styleReady ? state.map.getSource(sourceId) : null;
  if (source) source.setData(data);
}

/** Bâtiments en relief : seulement en vue 3D, et si le fond de carte les fournit. */
function syncBuildings() {
  const map = state.map;
  if (!map || !state.styleReady || !map.getLayer(BUILDINGS_LAYER_ID)) return;
  map.setLayoutProperty(BUILDINGS_LAYER_ID, "visibility", state.viewMode === "nav" ? "visible" : "none");
}

/* ---- cadrage : les zones masquées par le panneau ou la feuille sont exclues */

/** Marges de sécurité (encoche, barre d’accueil d’iPhone) en pixels, mesurées une fois par taille d’écran. */
let safeCache = null;
function safeInset(side) {
  if (!safeCache) {
    safeCache = {};
    ["t", "r", "b", "l"].forEach(name => {
      const probe = document.createElement("div");
      probe.style.cssText = "position:fixed;left:0;top:0;width:0;visibility:hidden;pointer-events:none;height:var(--safe-" + name + ")";
      document.body.appendChild(probe);
      safeCache[name] = probe.offsetHeight;
      probe.remove();
    });
  }
  return safeCache[side] || 0;
}

function mapInsets() {
  if (isDesktop() && navMode()) {
    const banner = $("#nav-banner").getBoundingClientRect(), card = $("#nav-card"), panelW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--panel-w")) || 408;
    return { top: Math.round(banner.bottom) + 24, right: 72 + safeInset("r"), bottom: card.offsetHeight + 40 + safeInset("b"), left: (state.panelCollapsed ? 72 : panelW + 12 + 56) + safeInset("l") };
  }
  if (isDesktop()) {
    const panelW = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--panel-w")) || 408;
    const safe = safeInset;
    const left = (state.panelCollapsed ? 72 : panelW + 12 + 56) + safe("l");
    return { top: (state.run.active ? 210 : 84) + safe("t"), right: 72 + safe("r"), bottom: 120 + safe("b"), left };
  }
  if (navMode()) {
    const banner = $("#nav-banner").getBoundingClientRect(), card = $("#nav-card");
    return { top: Math.round(banner.bottom) + 28, right: 76, bottom: card.offsetHeight + 28, left: 20 };
  }
  const nowCard = $("#now-card");
  const nowH = nowCard && !nowCard.hidden ? nowCard.offsetHeight + 8 : 0;
  return { top: 70 + nowH + 40 + safeInset("t"), right: 76 + safeInset("r"), bottom: SHEET[state.sheet] + 84, left: 36 + safeInset("l") };
}

/** En navigation 3D qui suit la position, le curseur se place dans le tiers inférieur de l’écran. */
function navFollowing() {
  return state.viewMode === "nav" && state.gps.follow && !!state.gps.position && !state.run.sim;
}

function cameraPadding() {
  const ins = mapInsets();
  if (state.map && navFollowing()) {
    const size = state.map.getContainer().getBoundingClientRect();
    ins.top += Math.max(0, (size.height - ins.top - ins.bottom) * 0.36);
  }
  return ins;
}

function applyPadding(animate = true) {
  if (!state.map) return;
  const padding = cameraPadding(), current = state.map.getPadding();
  if (["top", "right", "bottom", "left"].every(side => Math.abs((current[side] || 0) - padding[side]) < 1)) return;
  if (animate && !prefersReducedMotion()) state.map.easeTo({ padding, duration: 300, essential: true });
  else state.map.setPadding(padding);
}

const cameraDuration = ms => (prefersReducedMotion() ? 0 : ms);

/** Centre la carte sur un point, dans la partie visible (hors panneau / feuille). */
function focusOn(lat, lon, zoom) {
  if (!state.map) return;
  state.map.setPadding(cameraPadding());
  state.map.flyTo({ center: [lon, lat], zoom: zoom || Math.max(state.map.getZoom(), 15), duration: cameraDuration(650), essential: true });
}

/** Pitch et cap voulus par la vue courante (dessus : nord en haut ; navigation : incliné, dans le sens du tracé). */
function viewCamera() {
  if (state.viewMode === "nav") return { pitch: NAV_PITCH, bearing: currentNavBearing() ?? (state.map ? state.map.getBearing() : 0) };
  return { pitch: 0, bearing: 0 };
}

function fitPoints(points, maxZoom) {
  if (!state.map || !points.length) return;
  if (points.length === 1) { focusOn(points[0][0], points[0][1], maxZoom || 15.5); return; }
  const bounds = new maplibregl.LngLatBounds(lonLat(points[0]), lonLat(points[0]));
  points.forEach(point => bounds.extend(lonLat(point)));
  state.map.setPadding(cameraPadding());
  state.map.fitBounds(bounds, { padding: 0, maxZoom: maxZoom || 15.5, duration: cameraDuration(750), essential: true, ...viewCamera() });
}

function dayPoints() {
  const d = day(), points = d.stops.filter(s => s.selected && hasGeo(s)).map(s => [s.lat, s.lon]);
  const pos = effectivePosition();
  if (pos && isLiveDay(d)) points.push([pos.lat, pos.lon]);
  return points;
}

function fitDay() { fitPoints(dayPoints(), 15.5); }

/* ---- vues « dessus » et « 3D navigation » */

function currentNavBearing() {
  if (compassFresh()) return compass.heading;
  const g = state.gps, pos = effectivePosition();
  const leg = state.route.leg && !state.route.leg.approx ? state.route.leg.coords : null;
  const plan = state.route.plan;
  const target = plan && plan.target ? plan.target : null;
  const route = state.route.segments.length ? state.route.segments[0].coords : null;
  return navigationBearing({ position: pos, heading: g.heading, speed: g.speed, previous: g.previous, leg, target, route });
}

function syncViewUi() {
  const nav = state.viewMode === "nav";
  $$("[data-view-choice]").forEach(button => button.setAttribute("aria-checked", String(button.dataset.viewChoice === (nav ? "nav" : "top"))));
  document.body.dataset.view3d = String(nav);
}

function setViewMode(mode, { camera = true } = {}) {
  if (mode !== "top" && mode !== "nav") return;
  const changed = state.viewMode !== mode;
  state.viewMode = mode;
  if (changed) saveState();
  syncViewUi();
  syncBuildings();
  const map = state.map;
  if (!map || !camera) { if (map) applyPadding(); return; }
  if (mode === "top") {
    map.easeTo({ pitch: 0, bearing: 0, padding: cameraPadding(), duration: cameraDuration(800), essential: true });
    return;
  }
  const pos = effectivePosition(), bearing = currentNavBearing();
  if (pos && state.gps.watchId != null) {
    state.gps.follow = true;
    syncGpsUi();
    map.easeTo({ center: [pos.lon, pos.lat], zoom: Math.max(map.getZoom(), NAV_ZOOM), pitch: NAV_PITCH, bearing: bearing ?? map.getBearing(), padding: cameraPadding(), duration: cameraDuration(1000), essential: true });
    return;
  }
  if (state.run.active) {
    const target = navigationFocus();
    if (target) {
      map.easeTo({ center: [target.lon, target.lat], zoom: Math.max(Math.min(map.getZoom(), 16.5), 15.5), pitch: NAV_PITCH, bearing: bearing ?? map.getBearing(), padding: cameraPadding(), duration: cameraDuration(1000), essential: true });
      return;
    }
  }
  // Sans position ni journée lancée : toute la journée, vue en relief.
  if (dayPoints().length > 1) fitDay();
  else map.easeTo({ pitch: NAV_PITCH, padding: cameraPadding(), duration: cameraDuration(900), essential: true });
}

/** Où regarder en 3D pendant une journée lancée sans GPS (ou simulée) : l’étape en cours, sinon la suivante. */
function navigationFocus() {
  const status = getDayStatus(DAYS[state.run.dayIndex].stops, nowMin());
  return [status.current, status.next].find(s => s && hasGeo(s)) || null;
}

/** Caméra qui suit la position : nord en haut en vue du dessus ; en 3D, inclinée et orientée dans le sens de la marche. */
function followCamera({ first = false, compass: byCompass = false } = {}) {
  const map = state.map, pos = state.gps.position;
  if (!map || !pos || !state.gps.follow) return;
  const duration = first ? 800 : byCompass ? 220 : 900;
  if (state.viewMode === "nav") {
    const raw = currentNavBearing();
    if (raw != null) state.navBearing = smoothBearing(state.navBearing ?? map.getBearing(), raw, first ? 1 : byCompass || compassFresh() ? 0.6 : 0.4);
    const options = {
      center: [pos.lon, pos.lat], pitch: NAV_PITCH, bearing: state.navBearing ?? map.getBearing(),
      zoom: first || map.getZoom() < 15.5 ? NAV_ZOOM : map.getZoom(), padding: cameraPadding(), duration: cameraDuration(duration), essential: true
    };
    if (!first) options.easing = t => t;
    map.easeTo(options);
  } else {
    const options = { center: [pos.lon, pos.lat], padding: cameraPadding(), duration: cameraDuration(duration), essential: true };
    if (first) options.zoom = Math.max(map.getZoom(), 15.5); else options.easing = t => t;
    map.easeTo(options);
  }
}

function syncCompass() {
  const map = state.map, button = $("#compass-button");
  if (!map || !button) return;
  const bearing = map.getBearing();
  button.hidden = Math.abs(bearing) < 1;
  $("#compass-icon").style.transform = "rotate(" + (-bearing).toFixed(1) + "deg)";
}

function resetNorth() {
  if (!state.map) return;
  if (state.viewMode === "nav" && state.gps.follow) { state.gps.follow = false; syncGpsUi(); }
  state.navBearing = null;
  state.map.easeTo({ bearing: 0, padding: cameraPadding(), duration: cameraDuration(600), essential: true });
}

function setLayersPop(open) {
  const pop = $("#layers-pop"), button = $("#layers-button");
  pop.hidden = !open;
  button.setAttribute("aria-expanded", String(open));
  if (open) {
    // Posée à gauche du bouton, alignée sur lui (sans passer sous les autres commandes).
    const r = button.getBoundingClientRect();
    pop.style.right = Math.round(window.innerWidth - r.left + 12) + "px";
    pop.style.top = Math.round(Math.max(12, Math.min(r.top, window.innerHeight - pop.offsetHeight - 12))) + "px";
    pop.style.bottom = "auto";
  }
}

/* ---- repères, zones, tracé et position */

/** Statut horaire de la journée affichée (null hors journée « en cours »). */
function liveStatus(d) {
  return isLiveDay(d) ? getDayStatus(d.stops, nowMin()) : null;
}

function stopFlag(stop, status) {
  if (stop.done) return "done";
  if (!status) return "";
  if (status.current && status.current.id === stop.id) return "current";
  if (status.next && status.next.id === stop.id) return "next";
  return "";
}

function clearMarkers() {
  state.markers.forEach(marker => marker.remove());
  state.tips.forEach(tip => tip.remove());
  state.markers = []; state.tips = [];
}

function hoverTip() {
  if (!state.hoverPopup) state.hoverPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, closeOnMove: false, offset: [0, -42], className: "pin-tip", anchor: "bottom" });
  return state.hoverPopup;
}

function renderMarkers() {
  if (!state.map) return;
  clearMarkers();
  const d = day(), status = liveStatus(d), color = dayColor(state.dayIndex);
  const zones = [];
  d.stops.filter(hasGeo).forEach(s => {
    const flag = stopFlag(s, status);
    const classes = ["pin", s.kind === "zone" ? "is-zone" : "", flag ? "is-" + flag : "", !s.selected ? "is-off" : "", state.selectedId === s.id ? "is-selected" : ""].join(" ");
    const inner = flag === "done" ? ico("check") : ico("k-" + stopKind(s));
    const el = document.createElement("div");
    el.className = "pin-wrap";
    el.setAttribute("role", "button"); el.tabIndex = 0; el.setAttribute("aria-label", s.title);
    el.style.zIndex = flag === "current" ? 8 : flag === "next" ? 5 : state.selectedId === s.id ? 6 : 1;
    el.innerHTML = '<div class="' + classes + '" style="--c:' + color + '"><span>' + inner + "</span></div>";
    el.addEventListener("click", event => { event.stopPropagation(); selectStop(s.id, { fromMap: true }); });
    el.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectStop(s.id, { fromMap: true }); } });
    const marker = new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -6] }).setLngLat([s.lon, s.lat]).addTo(state.map);
    state.markers.push(marker);
    if (flag === "current" || flag === "next") {
      // L’activité en cours garde son étiquette au-dessus du repère, la suivante passe dessous : elles ne se chevauchent plus.
      const below = flag === "next";
      const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, closeOnMove: false, offset: below ? [0, 10] : [0, -42], className: "pin-tip", anchor: below ? "top" : "bottom" }).setLngLat([s.lon, s.lat]).setText(s.title).addTo(state.map);
      state.tips.push(tip);
    } else {
      el.addEventListener("mouseenter", () => hoverTip().setLngLat([s.lon, s.lat]).setText(s.title).addTo(state.map));
      el.addEventListener("mouseleave", () => hoverTip().remove());
    }
    if (s.kind === "zone" && state.zonesVisible && s.selected && !s.done) {
      zones.push({ type: "Feature", properties: { color }, geometry: { type: "Polygon", coordinates: [circlePolygon(s, s.radius || 220)] } });
    }
  });
  setOverlay("zones", "spaniel-zones", { type: "FeatureCollection", features: zones });
}

function drawRoute() {
  if (!state.map) return;
  const color = dayColor(state.dayIndex), live = isLiveDay(day());
  const routeFeatures = state.route.segments.map(seg => ({
    type: "Feature", properties: { color, approx: !!seg.approx, opacity: live ? 0.8 : 0.95 },
    geometry: { type: "LineString", coordinates: seg.coords.map(lonLat) }
  }));
  setOverlay("route", "spaniel-route", { type: "FeatureCollection", features: routeFeatures });
  const leg = state.route.leg, pos = effectivePosition();
  const legFeatures = [];
  if (leg) {
    const coords = pos && !leg.approx ? remainingLine(pos, leg.coords) : leg.coords;
    legFeatures.push({ type: "Feature", properties: { approx: !!leg.approx, color: cssVar("--accent") || "#ed78c5" }, geometry: { type: "LineString", coordinates: coords.map(lonLat) } });
  }
  setOverlay("leg", "spaniel-leg", { type: "FeatureCollection", features: legFeatures });
}

/** Cap affiché : la boussole de l’appareil si elle répond (on regarde où l’on regarde), sinon la direction du GPS. */
function liveHeading() { return compassFresh() ? compass.heading : state.gps.heading; }

/** Oriente le repère de position ; en journée lancée, le rond devient une flèche (tant qu’on connaît le cap). */
function updateMeHeading() {
  if (!state.userMarker) return;
  const heading = liveHeading(), has = Number.isFinite(heading), el = state.userMarker.getElement();
  el.classList.toggle("has-heading", has);
  el.classList.toggle("is-arrow", has && state.run.active);
  if (has) state.userMarker.setRotation(heading);
}

/* ---- boussole (gyroscope / magnétomètre) : la carte tourne avec l’utilisateur */
const compass = { active: false, heading: null, ts: 0, lastTs: 0, asked: false };
const COMPASS_FRESH_MS = 2500;
const compassFresh = () => compass.active && compass.heading != null && Date.now() - compass.ts < COMPASS_FRESH_MS && !state.run.sim;

function onOrientation(event) {
  if (!compass.active) return;
  const angle = window.screen && window.screen.orientation && Number.isFinite(window.screen.orientation.angle) ? window.screen.orientation.angle : 0;
  const h = headingFromOrientation(event, angle);
  if (h == null) return;
  const t = Date.now();
  compass.heading = compass.heading == null || t - compass.ts > COMPASS_FRESH_MS ? h : smoothBearing(compass.heading, h, 0.3);
  compass.ts = t;
  if (t - compass.lastTs < 120) return; // ~8 mises à jour par seconde suffisent
  compass.lastTs = t;
  updateMeHeading();
  if (navFollowing()) followCamera({ compass: true });
}

function attachCompass() {
  if (compass.active) return;
  compass.active = true;
  window.addEventListener("deviceorientationabsolute", onOrientation, true);
  window.addEventListener("deviceorientation", onOrientation, true);
}

/** À appeler depuis un geste de l’utilisateur : iOS demande alors l’autorisation d’utiliser la boussole. */
function startCompass() {
  if (compass.active || typeof window.DeviceOrientationEvent === "undefined") return;
  const ask = window.DeviceOrientationEvent.requestPermission;
  if (typeof ask === "function") {
    if (compass.asked) return;
    compass.asked = true;
    try {
      ask.call(window.DeviceOrientationEvent).then(result => {
        if (result === "granted") attachCompass();
        else showToast("Boussole refusée : la carte s’oriente avec la direction du GPS.");
      }).catch(() => { compass.asked = false; });
    } catch (error) { compass.asked = false; }
    return;
  }
  attachCompass();
}

function stopCompass() {
  window.removeEventListener("deviceorientationabsolute", onOrientation, true);
  window.removeEventListener("deviceorientation", onOrientation, true);
  Object.assign(compass, { active: false, heading: null, ts: 0, lastTs: 0 });
  updateMeHeading();
}

function drawMe() {
  if (!state.map) return;
  const pos = state.gps.position;
  if (!pos) {
    if (state.userMarker) { state.userMarker.remove(); state.userMarker = null; }
    setOverlay("accuracy", "spaniel-accuracy", EMPTY_FC);
    return;
  }
  if (!state.userMarker) {
    const el = document.createElement("div");
    el.className = "me-wrap";
    el.setAttribute("aria-label", "Ma position");
    el.innerHTML = '<i class="me-cone"></i><div class="me"></div><svg class="me-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5l7.5 18.5L12 16.6 4.5 21z"/></svg>';
    state.userMarker = new maplibregl.Marker({ element: el, rotationAlignment: "map", pitchAlignment: "viewport" }).setLngLat([pos.lon, pos.lat]).addTo(state.map);
  }
  state.userMarker.setLngLat([pos.lon, pos.lat]);
  updateMeHeading();
  const features = pos.accuracy > 20 ? [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [circlePolygon(pos, pos.accuracy)] } }] : [];
  setOverlay("accuracy", "spaniel-accuracy", { type: "FeatureCollection", features });
}

/* --------------------------------------------------------------------- itinéraire */

async function fetchRoute(points, { cache = true, steps = false } = {}) {
  const compact = points.filter((p, i) => i === 0 || haversine(points[i - 1], p) > 18);
  if (compact.length < 2) return { coords: points.map(p => [p.lat, p.lon]), distance: 0, duration: 0, approx: false };
  const key = routeCacheKey(state.mode, compact);
  if (cache && routeCache.has(key)) return routeCache.get(key);
  const coordinates = compact.map(p => p.lon.toFixed(6) + "," + p.lat.toFixed(6)).join(";");
  const url = ROUTERS[state.mode] + coordinates + "?overview=full&geometries=geojson&steps=" + steps + "&alternatives=" + (compact.length === 2 ? "true" : "false");
  try {
    const signal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(11000) : undefined;
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error("routage_" + response.status);
    const data = await response.json();
    if (!data || data.code !== "Ok" || !Array.isArray(data.routes)) throw new Error("aucun_trajet");
    const best = pickShortestRoute(data.routes, state.mode);
    if (!best || !best.geometry || !Array.isArray(best.geometry.coordinates)) throw new Error("aucun_trajet");
    const result = { coords: best.geometry.coordinates.map(c => [c[1], c[0]]), distance: best.distance, duration: best.duration, approx: false };
    if (steps) result.steps = compactSteps(best);
    if (cache) routeCache.set(key, result);
    return result;
  } catch (error) {
    return estimateRoute(compact, state.mode);
  }
}

let routeTimer = null;
/** Recalcule après un court délai : plusieurs clics rapprochés ne font qu’une requête. */
function scheduleRoute(delay) {
  clearTimeout(routeTimer);
  routeTimer = setTimeout(() => calculateRoute({ reason: "plan" }), delay == null ? 350 : delay);
}

/**
 * Calcule le tracé de la journée affichée.
 * reason : "plan" (changement de sélection, de jour, de mode) · "advance" (étape suivante) ·
 *          "gps" (première position) · "auto" (sortie de parcours) · "manual" (bouton Recalculer).
 */
async function calculateRoute({ reason = "plan" } = {}) {
  const token = ++state.route.token, d = day(), live = isLiveDay(d), position = effectivePosition();
  const plan = planRoute(d.stops, { live, nowMin: nowMin(), position, withLeg: reason === "manual" });
  state.route.busy = true;
  setRecalcBusy(true);
  renderRouteChip();
  let leg = null, segments = [];
  try {
    const jobs = [plan.leg ? fetchRoute([plan.leg.from, plan.leg.to], { cache: false, steps: true }) : Promise.resolve(null)];
    plan.segments.filter(seg => seg.length > 1).forEach(seg => jobs.push(fetchRoute(seg)));
    const results = await Promise.all(jobs);
    leg = results[0];
    segments = results.slice(1);
  } catch (error) { /* fetchRoute ne rejette pas ; garde-fou */ }
  if (token !== state.route.token) return; // un calcul plus récent a pris le relais
  state.route.plan = plan;
  state.route.leg = leg ? { ...leg, toId: plan.leg.to.id, toTitle: (d.stops.find(s => s.id === plan.leg.to.id) || {}).title || "" } : null;
  state.route.segments = segments;
  state.route.approx = !!(leg && leg.approx) || segments.some(s => s.approx);
  state.route.busy = false;
  state.offCount = 0;
  hideOffroute();
  setRecalcBusy(false);
  drawRoute();
  renderRouteChip();
  renderNow();
  if (reason === "manual") {
    const fromHere = !!state.route.leg;
    showToast(state.route.approx ? "Trajet recalculé (estimation : le service d’itinéraire ne répond pas)."
      : fromHere ? "Chemin le plus court recalculé depuis ta position." : "Trajet recalculé.");
    if (fromHere) fitPoints([[plan.leg.from.lat, plan.leg.from.lon], [plan.leg.to.lat, plan.leg.to.lon]], 17);
  } else if (reason === "auto") {
    showToast("Itinéraire recalculé depuis ta position.");
  } else if (reason === "gps" && plan.leg && state.run.active && !navFollowing()) {
    fitPoints([[plan.leg.from.lat, plan.leg.from.lon], [plan.leg.to.lat, plan.leg.to.lon]], 16);
  }
}

function setRecalcBusy(busy) {
  const button = $("#recalc-button");
  button.classList.toggle("is-busy", busy);
  button.disabled = busy;
  $("#recalc-label").textContent = busy ? "Calcul…" : "Recalculer";
}

function renderRouteChip() {
  const chip = $("#route-chip"), main = $("#route-main"), sub = $("#route-sub");
  const { busy, leg, segments, plan, approx } = state.route;
  chip.classList.toggle("is-approx", !!approx && !busy);
  if (busy && !segments.length && !leg) { main.textContent = "Calcul du trajet…"; sub.textContent = "Chemin le plus court " + MODE_LABEL[state.mode]; return; }
  const pos = effectivePosition();
  if (leg) {
    const along = pos && !leg.approx ? projectOnLine(pos, leg.coords).remaining : leg.distance;
    const distance = Math.min(leg.distance, along);
    const seconds = leg.distance ? leg.duration * (distance / leg.distance) : 0;
    if (pos && haversine(pos, plan.leg.to) <= ARRIVAL_RADIUS_M) { main.textContent = "Tu es arrivé"; sub.textContent = leg.toTitle; return; }
    main.textContent = formatDistance(distance) + " · " + formatDuration(seconds);
    sub.textContent = (leg.approx ? "Estimation · " : "") + "Vers " + leg.toTitle;
    return;
  }
  if (!segments.length) {
    const live = isLiveDay(day());
    main.textContent = plan && plan.remaining.length === 1 ? "Une seule étape à rejoindre" : live ? "Plus rien à tracer" : "Aucun trajet à tracer";
    sub.textContent = live ? "Les prochaines étapes ne sont pas sur la carte." : "Coche au moins deux étapes « sur la carte ».";
    return;
  }
  const distance = segments.reduce((sum, s) => sum + s.distance, 0), seconds = segments.reduce((sum, s) => sum + s.duration, 0);
  const stopsCount = plan ? plan.remaining.length : 0;
  main.textContent = formatDistance(distance) + " · " + formatDuration(seconds);
  sub.textContent = approx ? "Estimation indicative · service d’itinéraire indisponible" : stopsCount + " étape" + (stopsCount > 1 ? "s" : "") + " · " + MODE_LABEL[state.mode];
}

/* ------------------------------------------------------------------ « maintenant » */

function travelInfo(stop) {
  const leg = state.route.leg;
  if (!leg || leg.toId !== stop.id) return "";
  const pos = effectivePosition();
  const distance = pos && !leg.approx ? Math.min(leg.distance, projectOnLine(pos, leg.coords).remaining) : leg.distance;
  const seconds = leg.distance ? leg.duration * (distance / leg.distance) : 0;
  return formatDistance(distance) + " · " + formatDuration(seconds) + " " + MODE_LABEL[state.mode];
}

function renderNow() {
  const host = $("#now-card");
  document.body.classList.toggle("has-now", state.run.active);
  if (!state.run.active) { host.hidden = true; host.innerHTML = ""; renderNav(null); return; }
  const rd = DAYS[state.run.dayIndex], status = getDayStatus(rd.stops, nowMin()), color = dayColor(state.run.dayIndex);
  const { phase, current, next } = status;
  const focusTarget = [current, next].find(s => s && hasGeo(s));
  const sim = state.run.sim;
  let badge, when = "", title, place = "", note = "", progress = "", nextBlock = "", actions = "";

  if (phase === "during") {
    const w = status.windows.get(current.id);
    badge = '<span class="now-badge live">En cours</span>';
    when = "jusqu’à " + formatClock(w.end) + " · " + formatIn(status.minutesToEnd).replace("dans ", "dans ");
    title = current.title; place = current.place; note = current.note;
    progress = '<div class="progress now-more" aria-hidden="true"><i style="width:' + Math.round(status.progress * 100) + '%"></i></div>';
  } else if (phase === "between" || phase === "before") {
    badge = '<span class="now-badge">' + (phase === "before" ? "La journée commence" : "Pause avant la suite") + "</span>";
    when = formatIn(status.minutesToNext) + " · " + formatClock(status.windows.get(next.id).start);
    title = next.title; place = next.place; note = next.note;
  } else if (phase === "after") {
    badge = '<span class="now-badge">Journée terminée</span>';
    title = "Belle journée !"; place = status.doneCount + " étape" + (status.doneCount > 1 ? "s" : "") + " cochée" + (status.doneCount > 1 ? "s" : "") + " sur " + status.total + ".";
  } else {
    badge = '<span class="now-badge">Sans horaires</span>';
    title = "Aucun horaire pour cette journée"; place = "Ajoute des heures aux étapes pour suivre ton programme.";
  }

  if (phase === "during") {
    if (next) {
      const nw = status.windows.get(next.id), travel = travelInfo(next);
      nextBlock = '<div class="now-next now-more"><span class="now-badge">Ensuite · ' + formatClock(nw.start) + " · " + esc(formatIn(status.minutesToNext)) + "</span><strong>" + esc(next.title) + "</strong><small>" +
        esc([next.place, travel].filter(Boolean).join(" · ")) + "</small>" + "</div>";
    } else nextBlock = '<div class="now-next now-more"><span class="now-badge">Ensuite</span><strong>Dernière étape de la journée</strong></div>';
  } else if (phase === "between" || phase === "before") {
    const travel = travelInfo(next);
    if (travel) place = [place, travel].filter(Boolean).join(" · ");
  }

  if (focusTarget) actions += '<button class="btn btn-tonal" type="button" data-act="focus" data-id="' + esc(focusTarget.id) + '">' + ico("pin") + (focusTarget === current ? "Voir ici" : "Voir la prochaine") + "</button>";
  if (phase === "during") actions += '<button class="btn btn-ghost" type="button" data-act="done" data-id="' + esc(current.id) + '">' + ico("check") + "Terminé</button>";

  const simRow = sim ? '<div class="now-sim"><span>Simulation · <strong>' + formatClock(minutesOfDay(now())) + "</strong></span>" +
    '<button type="button" data-act="sim-speed">' + (sim.speed === 1 ? "Accélérer ×60" : "Temps réel") + '</button><button type="button" data-act="end-day">Quitter</button></div>' : "";

  host.hidden = false;
  host.style.setProperty("--c", color);
  host.className = "now-card" + (state.nowCompact ? " is-compact" : "") + (phase === "after" || phase === "empty" ? " is-empty" : "");
  host.innerHTML =
    '<div class="now-top">' + badge + '<span class="now-when">' + esc(when) + "</span>" +
    '<button class="icon-btn small" type="button" data-act="nav-on" aria-label="Mode navigation" title="Mode navigation">' + ico("nav") + "</button>" +
    '<button class="icon-btn small now-toggle" type="button" data-act="now-compact" aria-label="' + (state.nowCompact ? "Développer" : "Réduire") + '">' + ico(state.nowCompact ? "chev-down" : "chev-up") + "</button>" +
    '<button class="icon-btn small" type="button" data-act="end-day" aria-label="Terminer la journée" title="Terminer la journée">' + ico("x") + "</button></div>" +
    "<h2>" + esc(title) + "</h2>" + (place ? '<p class="now-place">' + esc(place) + "</p>" : "") +
    progress + (note && phase !== "after" ? '<p class="now-note now-more">' + esc(note) + "</p>" : "") + nextBlock +
    (actions ? '<div class="now-actions now-more">' + actions + "</div>" : "") + simRow;
  renderNav(status);
}

/* ------------------------------------------------- mode navigation (téléphone) */

/** Téléphone + journée lancée : prochaine activité en haut, activité en cours en bas, carte en 3D. */
const navMode = () => state.run.active && state.navUi;

function navArrowAngle() {
  const pos = effectivePosition(), target = state.navTarget;
  if (!pos || !target || !state.map) return null;
  return (bearingDeg(pos, target) - state.map.getBearing() + 360) % 360;
}

/** La flèche du bandeau pointe vers la prochaine activité, par rapport à la direction de la carte. */
function updateNavArrow() {
  const arrow = $("#nav-banner .nav-arrow");
  if (!arrow) return;
  const angle = navArrowAngle();
  arrow.classList.toggle("is-pin", angle == null);
  arrow.firstElementChild.innerHTML = '<use href="#i-' + (angle == null ? "pin" : "nav-arrow") + '"/>';
  arrow.firstElementChild.style.transform = angle == null ? "" : "rotate(" + angle.toFixed(0) + "deg)";
}

/** Distance et durée jusqu’à la prochaine activité (le long du trajet si on le connaît, sinon à vol d’oiseau). */
function navTravel(next, status) {
  const pos = effectivePosition(), target = hasGeo(next) ? next : null;
  const leg = state.route.leg && state.route.leg.toId === next.id ? state.route.leg : null;
  if (leg && pos && !leg.approx) {
    const remaining = Math.min(leg.distance, projectOnLine(pos, leg.coords).remaining);
    return { dist: formatDistance(remaining), extra: formatDuration(leg.distance ? leg.duration * (remaining / leg.distance) : 0) + " " + MODE_LABEL[state.mode] };
  }
  if (pos && target) return { dist: formatDistance(haversine(pos, target)), extra: "" };
  return { dist: formatClock(status.windows.get(next.id).start), extra: "" };
}

/**
 * Guidage pas à pas vers la prochaine activité : prochaine manœuvre, distance, durée et heure d’arrivée.
 * Nul tant qu’il n’y a ni position, ni trajet calculé par le service d’itinéraire (pas d’estimation à vol d’oiseau).
 */
function navGuidance() {
  const leg = state.route.leg, pos = effectivePosition(), plan = state.route.plan;
  if (!leg || leg.approx || !pos || !Array.isArray(leg.steps) || leg.steps.length < 2 || !plan || !plan.leg) return null;
  const proj = projectOnLine(pos, leg.coords);
  if (!(proj.total > 0)) return null;
  const stepsLen = leg.steps[leg.steps.length - 1].along || proj.total;
  const travelled = stepsLen * (1 - Math.min(1, proj.remaining / proj.total));
  const loc = locateStep(leg.steps, travelled);
  if (!loc) return null;
  const remainingM = Math.min(leg.distance || proj.remaining, proj.remaining);
  const remainingS = leg.distance ? leg.duration * (remainingM / leg.distance) : 0;
  const arrived = haversine(pos, plan.leg.to) <= ARRIVAL_RADIUS_M || loc.arrived, end = loc.step.type === "arrive";
  const etaMin = Math.round(nowMin() + remainingS / 60);
  const dest = DAYS[state.run.dayIndex].stops.find(s => s.id === leg.toId), win = dest && getDayStatus(DAYS[state.run.dayIndex].stops, nowMin()).windows.get(dest.id);
  return {
    dest: leg.toTitle || (dest && dest.title) || "la prochaine étape", when: win ? "à " + formatClock(win.start) : "",
    icon: maneuverIcon(loc.step), text: end ? (arrived ? "Vous êtes arrivé" : "Destination " + (loc.step.modifier === "left" ? "à gauche" : loc.step.modifier === "right" ? "à droite" : "devant vous")) : stepInstruction(loc.step),
    name: end ? (leg.toTitle || loc.step.name) : loc.step.name, dist: arrived ? "Arrivé" : formatDistance(loc.dist),
    then: loc.then ? { icon: maneuverIcon(loc.then), text: stepInstruction(loc.then), name: loc.then.name } : null,
    remaining: formatDistance(remainingM), duration: remainingS < 45 ? "< 1 min" : formatDuration(remainingS), eta: formatClock(((etaMin % 1440) + 1440) % 1440), arrived
  };
}

const turnThenHtml = then => then ? ico(then.icon) + "<span>Ensuite · " + esc(then.text) + (then.name ? " · " + esc(then.name) : "") + "</span>" : "";

/** Mise à jour légère à chaque position GPS : on ne reconstruit pas le DOM (un appui en cours ne doit pas être perdu). */
function updateNavLive() {
  if (!navMode() || !state.run.active) return;
  const status = getDayStatus(DAYS[state.run.dayIndex].stops, nowMin());
  const g = navGuidance(), turn = $("#nav-banner .turn-top");
  if (g && turn) { updateTurnBanner(g); return; }
  if (!!g !== !!turn) { renderNow(); return; }
  if (!status.next) return;
  const { dist, extra } = navTravel(status.next, status), d = $("#nav-dist"), e = $("#nav-extra");
  if (d && d.textContent !== dist) d.textContent = dist;
  if (e && extra && e.textContent !== extra) e.textContent = extra;
  updateNavArrow();
}

function setText(el, value) { if (el && el.textContent !== value) el.textContent = value; }

/** Met à jour le bandeau de guidage et la barre d’arrivée sur place (sans reconstruire le DOM). */
function updateTurnBanner(g) {
  const banner = $("#nav-banner");
  const use = banner.querySelector(".turn-icon use");
  if (use && use.getAttribute("href") !== "#i-" + g.icon) use.setAttribute("href", "#i-" + g.icon);
  banner.classList.toggle("is-arrived", g.arrived);
  setText($("#turn-dist"), g.dist); setText($("#turn-name"), g.name || g.text); setText($("#turn-text"), g.name ? g.text : "");
  const then = $("#turn-then"), html = turnThenHtml(g.then);
  if (then && then.innerHTML !== html) then.innerHTML = html;
  if (then) then.hidden = !g.then;
  setText($("#eta-main"), g.duration); setText($("#eta-sub"), g.remaining + " · arrivée " + g.eta);
}

function renderNav(status) {
  const banner = $("#nav-banner"), card = $("#nav-card"), on = navMode() && !!status;
  const was = document.body.classList.contains("nav-mode");
  document.body.classList.toggle("nav-mode", on);
  banner.hidden = card.hidden = !on;
  if (!on) {
    banner.innerHTML = card.innerHTML = "";
    state.navTarget = null;
    if (was) { setSheet(state.sheet); applyPadding(); }
    return;
  }
  const { phase, current, next } = status, color = dayColor(state.run.dayIndex), sim = state.run.sim;
  const w = stop => status.windows.get(stop.id);

  // Bandeau : prochaine activité (nom, distance, heure)
  const target = next && hasGeo(next) ? next : null;
  state.navTarget = target ? { lat: target.lat, lon: target.lon } : null;
  const g = navGuidance();
  banner.classList.toggle("is-turn", !!g);
  banner.classList.toggle("is-arrived", !!(g && g.arrived));
  if (g) {
    banner.innerHTML =
      '<div class="turn-top"><span class="turn-icon" aria-hidden="true"><svg class="ico"><use href="#i-' + g.icon + '"/></svg></span>' +
      '<div class="turn-main"><span class="turn-dist" id="turn-dist">' + esc(g.dist) + '</span><strong class="turn-name" id="turn-name">' + esc(g.name || g.text) + '</strong><span class="turn-text" id="turn-text">' + esc(g.name ? g.text : "") + "</span></div>" +
      '<button class="icon-btn small nav-menu" type="button" data-act="nav-menu" aria-label="Menu" title="Menu">' + ico("menu") + "</button></div>" +
      '<div class="turn-then" id="turn-then"' + (g.then ? "" : " hidden") + ">" + turnThenHtml(g.then) + "</div>" +
      '<div class="nav-strip"><span class="nav-strip-dest">Vers · ' + esc(g.dest) + "</span>" + (g.when ? "<span>" + esc(g.when) + "</span>" : "") + "</div>";
    banner.hidden = false;
  } else if (next) {
    const leg = state.route.leg && state.route.leg.toId === next.id ? state.route.leg : null;
    const { dist, extra } = navTravel(next, status);
    const when = formatClock(w(next).start) + " · " + formatIn(status.minutesToNext);
    banner.innerHTML =
      '<div class="nav-top"><span class="nav-arrow" aria-hidden="true"><svg class="ico"></svg></span>' +
      '<div class="nav-main"><span class="nav-dist" id="nav-dist">' + esc(dist) + '</span><span class="nav-kicker">Prochaine activité</span><strong class="nav-name">' + esc(next.title) + "</strong></div>" +
      '<button class="icon-btn small nav-menu" type="button" data-act="nav-menu" aria-label="Menu" title="Menu">' + ico("menu") + "</button></div>" +
      '<div class="nav-strip"><span>' + esc(when) + "</span>" + (extra ? '<span id="nav-extra">' + esc(extra) + "</span>" : "") + (next.place ? '<span class="nav-strip-place">' + esc(next.place) + "</span>" : "") + "</div>";
    banner.hidden = false;
    updateNavArrow();
  } else {
    banner.hidden = true;
    banner.innerHTML = "";
  }

  // Carte du bas : activité en cours
  let badge, until = "", title, place = "", remaining = "", remainingLabel = "", progress = "", done = "";
  if (phase === "during") {
    badge = '<span class="nav-badge live">Activité en cours</span>';
    until = "jusqu’à " + formatClock(w(current).end);
    title = current.title; place = current.place;
    remaining = formatDuration(status.minutesToEnd * 60); remainingLabel = "restant";
    progress = '<div class="progress" aria-hidden="true"><i style="width:' + Math.round(status.progress * 100) + '%"></i></div>';
    done = '<button class="btn btn-primary small" type="button" data-act="done" data-id="' + esc(current.id) + '">' + ico("check") + "Terminé</button>";
  } else if (phase === "between" || phase === "before") {
    badge = '<span class="nav-badge">' + (phase === "before" ? "La journée commence" : "Pause") + "</span>";
    until = formatClock(w(next).start);
    title = phase === "before" ? "Bientôt le départ" : "Pause avant la suite";
    place = "Prochaine activité : " + next.title;
    remaining = formatDuration(status.minutesToNext * 60); remainingLabel = "avant la suite";
  } else if (phase === "after") {
    badge = '<span class="nav-badge">Journée terminée</span>';
    title = "Belle journée !";
    place = status.doneCount + " étape" + (status.doneCount > 1 ? "s" : "") + " cochée" + (status.doneCount > 1 ? "s" : "") + " sur " + status.total + ".";
  } else {
    badge = '<span class="nav-badge">Sans horaires</span>';
    title = "Aucun horaire pour cette journée"; place = "Ajoute des heures aux étapes pour suivre ton programme.";
  }
  card.style.setProperty("--c", color);
  const etaRow = g
    ? '<div class="nav-eta"><div class="nav-eta-main"><strong id="eta-main">' + esc(g.duration) + '</strong><span id="eta-sub">' + esc(g.remaining + " · arrivée " + g.eta) + '</span></div><span class="nav-eta-mode">' + esc(MODE_LABEL[state.mode]) + "</span></div>" : "";
  card.classList.toggle("has-eta", !!g);
  card.innerHTML = etaRow +
    '<div class="nav-card-top">' + badge + (sim ? '<span class="nav-sim">Simulation · <strong>' + formatClock(minutesOfDay(now())) + "</strong></span>" : "") + (until ? '<span class="nav-when">' + esc(until) + "</span>" : "") +
    '<button class="icon-btn small" type="button" data-act="end-day" aria-label="Terminer la journée" title="Terminer la journée">' + ico("x") + "</button></div>" +
    '<h2 class="nav-title">' + esc(title) + "</h2>" + (place ? '<p class="nav-place">' + esc(place) + "</p>" : "") + progress +
    '<div class="nav-foot">' + (remaining ? '<div class="nav-remaining"><strong>' + esc(remaining) + "</strong><span>" + esc(remainingLabel) + "</span></div>" : "<span></span>") +
    '<div class="nav-actions">' + done +
    (sim ? '<button class="btn btn-tonal small" type="button" data-act="sim-speed">' + (sim.speed === 1 ? "×60" : "Temps réel") + "</button>" : "") +
    '<button class="btn btn-tonal small" type="button" data-act="nav-off">' + ico("list") + "Itinéraire</button></div></div>";
  if (!was) { if (!isDesktop()) setSheet(state.sheet); applyPadding(); if (state.viewMode !== "nav") { state.preNavView = state.viewMode; setViewMode("nav"); } }
  else { const h = card.offsetHeight + "px"; if (isDesktop()) applyPadding(false); else if (document.documentElement.style.getPropertyValue("--sheet-h") !== h) { document.documentElement.style.setProperty("--sheet-h", h); applyPadding(false); } }
}

function updateNowProgress() {
  const bar = $("#now-card .progress i, #nav-card .progress i");
  if (!bar || !state.run.active) return;
  const status = getDayStatus(DAYS[state.run.dayIndex].stops, nowMin());
  if (status.phase === "during") bar.style.width = Math.round(status.progress * 100) + "%";
}

/** Appelé régulièrement : détecte un changement d’étape et met à jour ce qui en dépend. */
function tick() {
  if (state.run.active && !state.run.sim && DAYS[state.run.dayIndex].date !== isoDate(now())) {
    endDay(); showToast("Journée terminée. À demain !");
    return;
  }
  const d = state.run.active ? DAYS[state.run.dayIndex] : day();
  const live = state.run.active || isLiveDay(d);
  if (!live) { state.signature = null; return; }
  const status = getDayStatus(d.stops, nowMin());
  const signature = [state.run.dayIndex, status.phase, status.current && status.current.id, status.next && status.next.id].join("|");
  if (signature !== state.signature) {
    const first = state.signature == null;
    state.signature = signature;
    if (!first && state.run.active && status.phase === "during") showToast("C’est l’heure : " + status.current.title);
    else if (!first && state.run.active && status.phase === "after") showToast("La journée est terminée. Belle balade !");
    renderNow(); renderList(); renderMarkers(); renderAgenda();
    if (!first && isLiveDay(day())) calculateRoute({ reason: "advance" });
  } else {
    updateNowProgress();
    if (state.run.active) renderNow();
    placeNowLines();
    renderRouteChip();
  }
}

/* ------------------------------------------------------------ « Je lance la journée » */

/** Terminer une vraie journée coupe le GPS et la navigation : il faut confirmer (second appui sous 4 s). */
let endArmedAt = 0;
function requestEndDay() {
  if (!state.run.active) return;
  if (state.run.sim || Date.now() - endArmedAt < 4000) { endArmedAt = 0; endDay(); return; }
  endArmedAt = Date.now();
  showToast("Touche encore pour terminer la journée.");
}

function startDay() {
  if (state.run.active) { requestEndDay(); return; }
  const realIndex = DAYS.findIndex(d => d.date === isoDate(now()));
  if (realIndex >= 0) { beginRun(realIndex, null); return; }
  openSimDialog();
}

function beginRun(index, sim) {
  state.run = { active: true, dayIndex: index, sim };
  updateMeHeading();
  state.signature = null;
  document.body.classList.add("is-live");
  if (state.dayIndex !== index) { state.dayIndex = index; state.selectedId = null; }
  state.navUi = true;
  setAppView("map");
  if (state.viewMode !== "nav") { state.preNavView = state.viewMode; state.viewMode = "nav"; }
  if (!sim) { startCompass(); startGps({ fromRun: true, follow: state.viewMode === "nav" }); }
  saveState();
  renderAll();
  tick();
  scheduleRoute(0);
  const status = getDayStatus(DAYS[index].stops, nowMin());
  const target = [status.current, status.next].find(s => s && hasGeo(s));
  if (state.viewMode === "nav") setViewMode("nav");
  else if (target) focusOn(target.lat, target.lon, 15.5); else fitDay();
  if (state.sheet !== "peek" && !isDesktop()) setSheet("peek");
  showToast(sim ? "Simulation lancée : " + DAYS[index].name + "." : "Bonne journée ! MOSQUITO suit ton programme.");
}

function endDay() {
  const wasSim = !!state.run.sim;
  state.run = { active: false, dayIndex: state.run.dayIndex, sim: null };
  stopCompass();
  state.signature = null;
  document.body.classList.remove("is-live");
  if (state.gps.startedByRun) stopGps();
  const back = state.preNavView;
  state.preNavView = null;
  saveState();
  renderAll();
  if (back && state.viewMode !== back) setViewMode(back);
  applyPadding();
  scheduleRoute(0);
  showToast(wasSim ? "Simulation terminée." : "Journée terminée. À bientôt !");
}

function openSimDialog() {
  const d = day(), first = d.stops.map(s => parseMinutes(s.start)).filter(v => v != null).sort((a, b) => a - b)[0] ?? 9 * 60;
  $("#sim-text").textContent = "Le programme se déroule du " + programSpan("du", "au") + ". Je peux simuler « " + d.name + " » : l’horloge démarre à " + formatClock(first) +
    " et avance en temps réel (tu pourras l’accélérer). Ta position réelle n’est pas utilisée pendant la simulation.";
  $("#sim-dialog").showModal();
}

function startSimulation() {
  const index = state.dayIndex, d = DAYS[index];
  const times = d.stops.map(s => parseMinutes(s.start)).filter(v => v != null).sort((a, b) => a - b);
  const first = times.length ? times[0] : 9 * 60;
  const [y, m, dd] = d.date.split("-").map(Number);
  const base = new Date(y, m - 1, dd, Math.floor(first / 60), first % 60, 0).getTime();
  beginRun(index, { base, realStart: Date.now(), speed: 1 });
}

function toggleSimSpeed() {
  const sim = state.run.sim;
  if (!sim) return;
  const current = now().getTime();
  sim.base = current; sim.realStart = Date.now();
  sim.speed = SIM_SPEEDS[(SIM_SPEEDS.indexOf(sim.speed) + 1) % SIM_SPEEDS.length];
  renderNow();
  showToast(sim.speed === 1 ? "Horloge simulée en temps réel." : "Horloge simulée accélérée : 1 min = 1 s.");
}

/* ---------------------------------------------------------------- position (GPS) */

function startGps({ fromRun = false, follow = true } = {}) {
  if (!navigator.geolocation || typeof navigator.geolocation.watchPosition !== "function") { showToast("La géolocalisation n’est pas disponible sur cet appareil."); syncGpsUi(); return false; }
  if (!window.isSecureContext) { showToast("Le GPS nécessite une connexion sécurisée (HTTPS)."); syncGpsUi(); return false; }
  if (state.gps.watchId != null) { if (follow) followMe(); return true; }
  if (state.gps.pending) return true;
  state.gps.pending = true;
  state.gps.startedByRun = fromRun;
  state.gps.follow = follow;
  syncGpsUi();
  // Un compteur de génération : une réponse tardive d’une recherche abandonnée (suivi coupé entre-temps) est ignorée.
  const gen = ++gpsGen, current = () => gen === gpsGen;
  const watch = () => {
    if (!current() || state.gps.watchId != null) return;
    state.gps.watchId = navigator.geolocation.watchPosition(
      position2 => { if (current()) onPosition(position2, !state.gps.position); },
      error => { if (current()) onGpsError(error); },
      { enableHighAccuracy: true, maximumAge: 2500, timeout: 20000 });
  };
  navigator.geolocation.getCurrentPosition(position => {
    if (!current()) return;
    state.gps.pending = false;
    onPosition(position, true);
    watch();
    syncGpsUi();
  }, error => {
    if (!current()) return;
    onGpsError(error);
    // Premier point trop long à venir (démarrage à froid en rue) : on continue d’essayer au lieu d’abandonner.
    if (!(error && error.code === 1)) { watch(); syncGpsUi(); }
  }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 });
  return true;
}

let gpsGen = 0;
function stopGps() {
  gpsGen++;
  if (state.gps.watchId != null) navigator.geolocation.clearWatch(state.gps.watchId);
  Object.assign(state.gps, { watchId: null, pending: false, position: null, follow: false, startedByRun: false, pendingManual: false, heading: null, speed: null, previous: null, trail: [] });
  state.navBearing = null;
  state.offCount = 0;
  hideOffroute();
  drawMe();
  syncGpsUi();
  if (isLiveDay(day())) scheduleRoute(0);
  fetchWeather();
}

function onGpsError(error) {
  const denied = error && error.code === 1;
  const manual = state.gps.pendingManual;
  state.gps.pending = false;
  state.gps.pendingManual = false;
  if (state.gps.watchId == null) { state.gps.position = null; state.gps.follow = false; drawMe(); }
  state.gps.error = denied ? "Localisation refusée" : error && error.code === 2 ? "Position indisponible" : "Délai GPS dépassé";
  syncGpsUi();
  if (state.gps.watchId == null && !state.run.active) showToast(denied ? "Autorise la localisation dans les réglages du navigateur." : "Le GPS n’a pas pu obtenir de position fiable.");
  if (manual) { showToast("Position indisponible : trajet recalculé sans elle."); calculateRoute({ reason: "plan" }); }
}

function onPosition(position, first) {
  const c = position.coords, g = state.gps;
  const pos = { lat: c.latitude, lon: c.longitude, accuracy: c.accuracy || 0, ts: Date.now() };
  // Cap et vitesse : ceux du GPS si l’on avance, sinon déduits des derniers déplacements.
  g.trail.push(pos);
  if (g.trail.length > 8) g.trail.shift();
  g.previous = [...g.trail].reverse().find(p => distanceBetween(p, pos) >= MIN_TRACK_DISTANCE_M) || null;
  g.speed = Number.isFinite(c.speed) ? c.speed : null;
  const moving = g.speed != null && g.speed >= MIN_MOVING_SPEED_MS;
  g.heading = Number.isFinite(c.heading) && moving ? c.heading : g.previous ? bearingDeg(g.previous, pos) : null;
  g.position = pos;
  g.error = "";
  drawMe();
  syncGpsUi();
  if (first) {
    fetchWeather();
    if (g.follow) followCamera({ first: true });
    if (g.pendingManual) { g.pendingManual = false; calculateRoute({ reason: "manual" }); }
    else if (isLiveDay(day())) calculateRoute({ reason: "gps" });
    return;
  }
  followCamera();
  if (state.route.leg) drawRoute();
  renderRouteChip();
  updateNavLive();
  checkOffRoute_();
}

/** Sortie de parcours : deux mesures consécutives hors tolérance → recalcul (auto) ou alerte. */
function checkOffRoute_() {
  const pos = effectivePosition(), leg = state.route.leg;
  if (!pos || !leg || leg.approx || !isLiveDay(day())) { state.offCount = 0; hideOffroute(); return; }
  const zone = zoneContaining(day().stops, pos);
  const result = checkOffRoute(pos, leg.coords, { mode: state.mode, insideZone: !!zone });
  if (!result.reliable) return;
  if (!result.off) { state.offCount = 0; hideOffroute(); return; }
  state.offCount += 1;
  if (state.offCount < 2 || state.route.busy) return;
  if (state.autoReroute && Date.now() - state.lastRerouteAt > REROUTE_MIN_GAP_MS) {
    state.lastRerouteAt = Date.now();
    showToast("Tu t’es écarté du trajet : calcul du chemin le plus court…");
    calculateRoute({ reason: "auto" });
  } else showOffroute();
}

function showOffroute() {
  $("#offroute").hidden = false;
  $("#recalc-button").classList.add("is-alert");
}
function hideOffroute() {
  $("#offroute").hidden = true;
  $("#recalc-button").classList.remove("is-alert");
}

function followMe() {
  state.gps.follow = true;
  syncGpsUi();
  applyPadding(false);
  followCamera({ first: true });
}

function syncGpsUi() {
  const g = state.gps, tracking = g.watchId != null, sim = !!state.run.sim;
  const locate = $("#locate-button");
  const following = tracking && g.follow, stateName = g.pending ? "locating" : following ? "following" : tracking ? "off-center" : "idle";
  locate.dataset.state = stateName;
  locate.classList.toggle("is-on", following);
  locate.setAttribute("aria-pressed", String(following));
  const label = { idle: "Me localiser", locating: "Recherche de ta position…", following: "Position suivie", "off-center": "Recentrer sur ma position" }[stateName];
  locate.title = label + " (L)"; locate.setAttribute("aria-label", label);
  $("#locate-ico use").setAttribute("href", following ? "#i-locate-fixed" : "#i-locate");
  $("#switch-gps").checked = tracking || g.pending;
  let text = "Désactivé";
  if (g.pending) text = "Recherche de ta position…";
  else if (tracking && g.position) text = sim ? "Actif · non utilisé pendant la simulation" : "Actif · précision ± " + Math.round(g.position.accuracy) + " m";
  else if (g.error) text = g.error;
  $("#gps-status").textContent = text;
}

/** Bouton « Recalculer » : chemin le plus court depuis la position actuelle. */
function manualRecalc() {
  if (state.route.busy) return;
  if (state.gps.watchId == null && !state.run.sim) {
    if (!state.gps.pending) {
      state.gps.pendingManual = true;
      if (!startGps({ follow: false })) { state.gps.pendingManual = false; calculateRoute({ reason: "plan" }); }
      else showToast("Je cherche ta position pour partir de là où tu es…");
    }
    return;
  }
  if (state.run.sim) showToast("Simulation : le trajet est recalculé sans ta position réelle.");
  calculateRoute({ reason: "manual" });
}

/* ------------------------------------------------------------- liste des étapes */

/** Itinéraire vers l’étape dans l’app native : Plans (iPhone, Mac) ou Google Maps ailleurs. */
function directionsUrl(s) {
  const dest = s.lat.toFixed(6) + "," + s.lon.toFixed(6), mode = state.mode;
  if (s.transit) return IS_APPLE ? "https://maps.apple.com/?daddr=" + dest + "&dirflg=r" : "https://www.google.com/maps/dir/?api=1&destination=" + dest + "&travelmode=transit";
  if (IS_APPLE) return "https://maps.apple.com/?daddr=" + dest + "&dirflg=" + (mode === "car" ? "d" : "w");
  return "https://www.google.com/maps/dir/?api=1&destination=" + dest + "&travelmode=" + (mode === "car" ? "driving" : mode === "bike" ? "bicycling" : "walking");
}
function goLink(s) {
  if (!hasGeo(s)) return "";
  return '<a class="btn" href="' + esc(directionsUrl(s)) + '" target="_blank" rel="noopener noreferrer" data-go>' + ico("nav") + (IS_APPLE ? "Ouvrir dans Plans" : "Ouvrir dans Maps") + "</a>";
}

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch (error) { /* repli ci-dessous */ }
  const area = document.createElement("textarea");
  area.value = text; area.setAttribute("readonly", ""); area.style.cssText = "position:fixed;opacity:0;top:0;left:0;font-size:16px";
  document.body.appendChild(area); area.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch (error) { ok = false; }
  area.remove();
  return ok;
}

async function copyAddress(id) {
  const s = day().stops.find(x => x.id === id);
  if (!s || !s.place) return;
  showToast((await copyText(s.place)) ? "Adresse copiée." : "Copie impossible sur cet appareil.");
}

async function shareDay() {
  const d = day(), text = dayText(d);
  if (navigator.share) {
    try { await navigator.share({ title: "MOSQUITO — " + d.name, text }); return; }
    catch (error) { if (error && error.name === "AbortError") return; }
  }
  showToast((await copyText(text)) ? "Programme copié dans le presse-papiers." : "Partage impossible sur cet appareil.");
}

function stopCardHtml(s, ctx) {
  const { status, d } = ctx, flag = stopFlag(s, status), geo = hasGeo(s), selected = state.selectedId === s.id;
  const w = (status || getDayStatus(d.stops, 0)).windows.get(s.id);
  const cls = ["stop", s.kind === "zone" ? "is-zone" : "", !geo || !s.selected ? "is-off" : "", s.done ? "is-done" : "", flag ? "is-" + flag : "", selected ? "is-selected" : ""].join(" ").replace(/\s+/g, " ");
  const dot = s.done ? ico("check") : ico("k-" + stopKind(s));
  const time = s.start ? "<strong>" + esc(s.start) + "</strong>" + (s.end ? "<small>" + esc(s.end) + "</small>" : "") : "<strong>—</strong>";
  let badge = "";
  if (flag === "current") badge = '<span class="stop-badge">En cours</span>';
  else if (flag === "next") badge = '<span class="stop-badge soft">Ensuite</span>';
  else if (s.done) badge = '<span class="stop-badge soft">Fait</span>';
  const zone = s.kind === "zone" ? '<span class="stop-badge soft">' + ico("zone") + " Zone · " + (s.radius || 200) + " m</span>" : "";
  const notes = [];
  if (!geo) notes.push("Position non définie · hors tracé");
  else if (!s.selected) notes.push("Hors de la carte et du trajet");
  if (s.breakBefore) notes.push("Transfert non tracé avant cette étape");
  const tight = ctx.tight && ctx.tight.get(s.id);
  const warn = tight ? '<p class="stop-warn">' + ico("clock") + "<span>Trajet ≈ " + formatSpan(tight.minutes) + " " + MODE_LABEL[state.mode] + " pour " + (tight.slack ? formatSpan(tight.slack) : "0 min") + " de marge" + (state.mode === "walk" ? " : prévoir le métro" : "") + ".</span></p>" : "";
  const act = (name, label, icon, pressed) => '<button class="btn" type="button" data-act="' + name + '" data-id="' + esc(s.id) + '"' + (pressed != null ? ' aria-pressed="' + pressed + '"' : "") + ">" + ico(icon) + label + "</button>";
  const actions = (geo ? act("focus", "Voir sur la carte", "pin") + act("sel", "Sur le trajet", "nav", String(!!s.selected)) + goLink(s) : "") +
    act("done", s.done ? "Pas encore fait" : "Fait", "check", String(!!s.done)) +
    (s.custom ? act("edit", "Modifier", "edit") + '<button class="btn danger" type="button" data-act="del" data-id="' + esc(s.id) + '">' + ico("trash") + "Supprimer</button>" : "");
  return '<li class="' + cls + '" data-id="' + esc(s.id) + '" style="--c:' + dayColor(state.dayIndex) + '">' +
    '<div class="stop-time">' + time + '</div><div class="stop-rail"><span class="stop-dot">' + dot + "</span></div>" +
    '<div class="stop-card" role="button" tabindex="0" data-act="select" data-id="' + esc(s.id) + '" aria-expanded="' + selected + '">' +
    '<div class="stop-head"><span class="stop-cat">' + esc(s.category || "Étape") + "</span>" + badge + zone + "</div>" +
    '<h3 class="stop-title">' + esc(s.title) + "</h3>" +
    (s.place ? '<p class="stop-place">' + ico("pin") + "<span>" + esc(s.place) + "</span></p>" : "") +
    (s.note ? '<p class="stop-note">' + esc(s.note) + "</p>" : "") +
    (notes.length ? '<p class="stop-meta">' + esc(notes.join(" · ")) + "</p>" : "") + warn +
    (w && !w.explicitEnd && s.start ? "" : "") +
    '<div class="stop-actions">' + actions + "</div></div></li>";
}

function renderList() {
  const d = day(), status = liveStatus(d), tight = tightLegs(d.stops, state.mode);
  const items = d.stops.filter(s => state.filter === "all" || (state.filter === "zone") === (s.kind === "zone"));
  $("#stop-list").innerHTML = items.length ? items.map(s => stopCardHtml(s, { status, d, tight })).join("") : '<li class="empty-list">Aucune étape dans ce filtre.</li>';
  $$("#filter-chips .chip").forEach(chip => { const on = chip.dataset.filter === state.filter; chip.classList.toggle("is-on", on); chip.setAttribute("aria-pressed", String(on)); });
}

function renderDaySwitch() {
  const todayIso = isoDate(now());
  $("#day-switch").style.setProperty("--ndays", DAYS.length);
  $("#day-switch").innerHTML = DAYS.map((d, i) => {
    const selected = i === state.dayIndex;
    return '<button class="day-tab' + (d.date === todayIso ? " is-today" : "") + '" type="button" role="tab" data-day="' + i + '" aria-selected="' + selected + '" tabindex="' + (selected ? 0 : -1) +
      '" style="--c:' + dayColor(i) + '"><strong>' + esc(d.short.charAt(0) + d.short.slice(1).toLowerCase()) + " " + esc(d.number) + "</strong><small>" + esc(d.tag || d.theme) + "</small></button>";
  }).join("");
}

function daysFromToday(d) {
  const [y, m, dd] = d.date.split("-").map(Number), t = now();
  return Math.round((new Date(y, m - 1, dd) - new Date(t.getFullYear(), t.getMonth(), t.getDate())) / 86400000);
}

function renderSummary() {
  const d = day();
  $("#day-title").textContent = d.name;
  $("#day-subtitle").textContent = d.subtitle;
  $$(".tips article").forEach(tip => { tip.hidden = !!tip.dataset.days && !tip.dataset.days.split(" ").includes(d.id); });
  const timed = d.stops.filter(s => s.start), zones = d.stops.filter(s => s.kind === "zone").length;
  const first = timed[0], last = [...timed].reverse().find(s => s.end || s.start);
  const span = first && last ? formatClock(parseMinutes(first.start)) + " → " + (last.end || last.start) : "";
  $("#day-stats").textContent = d.stops.length + " étapes · " + zones + " zone" + (zones > 1 ? "s" : "") + " de balade" + (span ? " · " + span : "");
  const diff = daysFromToday(d);
  const when = diff > 1 ? "dans " + diff + " jours" : diff === 1 ? "demain" : diff === 0 ? "aujourd’hui" : "terminé";
  const button = $("#run-button");
  button.classList.toggle("is-running", state.run.active);
  $("#run-title").textContent = state.run.active ? "Journée en cours" : "Je lance la journée";
  $("#run-sub").textContent = state.run.active ? (state.run.sim ? "Simulation · toucher pour arrêter" : "Toucher pour terminer") : d.name + " · " + when;
  $("#run-icon").innerHTML = '<use href="#i-' + (state.run.active ? "stop" : "play") + '"/>';
  button.setAttribute("aria-pressed", String(state.run.active));
}

/* -------------------------------------------------------------------------- agenda */

/** Hauteur minimale (px) d’un événement : en dessous, les étapes très courtes passent côte à côte au lieu de se chevaucher. */
const CAL_MIN_PX = 30;
/** Hauteur d’une heure (px) dans une colonne étroite : une étape de 10 min y fait déjà la hauteur minimale. */
const CAL_HH_NARROW = 180;

function calendarHtml(dayIndexes, opts = {}) {
  const full = !!opts.full, hh = opts.hh || 58, range = agendaRange(dayIndexes.map(i => DAYS[i].stops)), hours = range.to - range.from;
  const todayIso = isoDate(now()), nm = nowMin();
  const head = full ? '<div class="cal-days" style="grid-template-columns:var(--hcol) repeat(' + dayIndexes.length + ',minmax(0,1fr))"><span></span>' + dayIndexes.map(i => {
    const d = DAYS[i], wxDay = weatherForDate(d.date);
    return '<button type="button" class="cal-dayhead' + (d.date === todayIso ? " is-today" : "") + (i === state.dayIndex ? " is-active" : "") + '" data-g="cal-day" data-day="' + i + '" aria-label="' + esc(d.name) + '"><small>' + esc(d.short) + "</small><b>" + esc(d.number) + "</b>" +
      (wxDay ? '<span class="cal-wx" title="' + esc(wxDay.label) + '">' + ico(wxDay.icon) + wxDay.max + "° <i>" + wxDay.min + "°</i></span>" : "") + '<em>' + esc(d.theme || "") + "</em></button>";
  }).join("") + "</div>" : "";
  let hoursCol = '<div class="cal-hours">';
  for (let h = range.from; h <= range.to; h++) hoursCol += '<span style="top:' + (h - range.from) * hh + 'px">' + (h < 24 ? h + " h" : "") + "</span>";
  hoursCol += "</div>";
  const untimed = [];
  const cols = dayIndexes.map(i => {
    const d = DAYS[i], lay = layoutDayEvents(d.stops, { minSpan: Math.ceil(CAL_MIN_PX / hh * 60) }), color = dayColor(i), status = isLiveDay(d) ? getDayStatus(d.stops, nm) : null;
    lay.untimed.forEach(s => untimed.push({ s, color, i }));
    const events = lay.blocks.map(b => {
      const s = b.stop, top = (b.start - range.from * 60) / 60 * hh, height = Math.max(CAL_MIN_PX, (b.end - b.start) / 60 * hh - 2), flag = stopFlag(s, status);
      const cls = ["cal-event", s.kind === "zone" ? "is-zone" : "", !hasGeo(s) || !s.selected ? "is-off" : "", s.done ? "is-done" : "", flag === "current" ? "is-current" : "", state.selectedId === s.id ? "is-selected" : "", height < (full ? 46 : 34) ? "is-short" : "", height < (full ? 46 : 34) && b.cols > 1 ? "is-narrow" : ""].join(" ").replace(/\s+/g, " ");
      const time = formatClock(b.start) + (b.explicitEnd ? " – " + formatClock(b.end) : "");
      return '<button type="button" class="' + cls + '" data-act="agenda-event" data-g="cal-event" data-id="' + esc(s.id) + '" data-day="' + i + '" title="' + esc(s.title + " · " + time) + '" style="--c:' + color + ";top:" + top + "px;height:" + height + "px;left:calc(" + (b.col / b.cols * 100) + "% + 2px);width:calc(" + (100 / b.cols) + '% - 4px)">' +
        "<strong>" + esc(s.title) + "</strong><small>" + time + "</small>" + (height >= 62 && s.place ? "<small>" + esc(s.place.split(" · ")[0]) + "</small>" : "") + "</button>";
    }).join("");
    const nowLine = d.date === todayIso && nm >= range.from * 60 && nm <= range.to * 60 ? '<div class="cal-now" data-now style="top:' + (nm - range.from * 60) / 60 * hh + 'px"></div>' : "";
    return '<div class="cal-col' + (full && i === state.dayIndex && dayIndexes.length > 1 ? " is-active" : "") + '" data-col="' + i + '" style="height:' + hours * hh + 'px">' + events + nowLine + "</div>";
  }).join("");
  const allday = untimed.length ? '<div class="cal-allday">' + untimed.map(u => '<button type="button" class="cal-chip" data-act="agenda-event" data-g="cal-event" data-id="' + esc(u.s.id) + '" data-day="' + u.i + '" style="--c:' + u.color + '">' + esc(u.s.title) + " · sans horaire</button>").join("") + "</div>" : "";
  return '<div class="cal' + (full ? " multi" : "") + '" data-hh="' + hh + '" style="--hh:' + hh + "px;--ncols:" + dayIndexes.length + '">' + head + allday +
    '<div class="cal-body" style="--ncols:' + dayIndexes.length + '">' + hoursCol + cols + "</div></div>";
}

function stopDetailHtml(s, d, dayIdx) {
  const w = getDayStatus(d.stops, 0).windows.get(s.id);
  const time = w ? formatClock(w.start) + (w.explicitEnd ? " – " + formatClock(w.end) : "") : "Sans horaire";
  const geo = hasGeo(s), hour = w ? weatherAt(d.date, Math.floor(w.start / 60)) : null;
  return '<div class="detail-card" style="--c:' + dayColor(dayIdx) + '"><h3>' + esc(s.title) + "</h3><p><strong>" + time + "</strong>" + (s.kind === "zone" ? " · zone de balade (" + (s.radius || 200) + " m)" : "") + "</p>" +
    (s.place ? "<p>" + esc(s.place) + "</p>" : "") + (s.note ? "<p>" + esc(s.note) + "</p>" : "") +
    (hour ? '<p class="detail-wx">' + ico(hour.icon) + "<span>Prévu : " + esc(hour.label.toLowerCase()) + " · " + hour.temp + "°" + (hour.rain != null ? " · pluie " + hour.rain + " %" : "") + "</span></p>" : "") +
    '<div class="row">' + (geo ? '<button class="btn" type="button" data-act="focus" data-id="' + esc(s.id) + '">' + ico("pin") + "Voir sur la carte</button>" + goLink(s) : "") +
    '<button class="btn" type="button" data-act="done" data-id="' + esc(s.id) + '">' + ico("check") + (s.done ? "Pas encore fait" : "Fait") + "</button>" +
    (s.place ? '<button class="btn" type="button" data-act="copy" data-id="' + esc(s.id) + '">' + ico("copy") + "Copier l’adresse</button>" : "") + "</div></div>";
}

function renderAgendaDetail() {
  const host = $("#agenda-detail"), d = day(), s = d.stops.find(x => x.id === state.selectedId);
  if (!s) { host.innerHTML = '<p class="detail-hint" style="color:var(--muted);font-size:13px;padding:2px 4px">Touche une étape de l’agenda pour voir sa description.</p>'; return; }
  host.innerHTML = stopDetailHtml(s, d, state.dayIndex);
}

function renderAgenda() {
  const i = state.dayIndex;
  $("#agenda-title").textContent = DAYS[i].name;
  $("#agenda-prev").disabled = i === 0;
  $("#agenda-next").disabled = i === DAYS.length - 1;
  $("#agenda-day").innerHTML = calendarHtml([i], { hh: CAL_HH_NARROW });
  renderAgendaDetail();
  renderCalendar();
}

function placeNowLines() {
  $$(".cal-now").forEach(line => line.remove());
  const nm = nowMin(), todayIso = isoDate(now());
  $$(".cal").forEach(cal => {
    const hh = Number(cal.dataset.hh) || 58;
    const indexes = $$(".cal-col", cal).map(c => Number(c.dataset.col));
    const range = agendaRange(indexes.map(i => DAYS[i].stops));
    $$(".cal-col", cal).forEach(col => {
      if (DAYS[Number(col.dataset.col)].date !== todayIso || nm < range.from * 60 || nm > range.to * 60) return;
      const line = document.createElement("div");
      line.className = "cal-now"; line.style.top = (nm - range.from * 60) / 60 * hh + "px";
      col.appendChild(line);
    });
  });
}

function scrollAgendaToNow() {
  const scroll = $("#panel-scroll"), cal = $("#agenda-day .cal-body");
  if (!cal) return;
  const line = $(".cal-now", cal), first = $(".cal-event", cal);
  const target = line || first;
  if (!target) return;
  const delta = target.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
  scroll.scrollTop += delta - 120;
}

/* ---------------------------------------------------------------------- sélection */

function selectStop(id, { fromMap = false, fromAgenda = false } = {}) {
  const s = day().stops.find(x => x.id === id);
  if (!s) return;
  const same = state.selectedId === id && !fromMap && !fromAgenda;
  state.selectedId = same ? null : id;
  renderList(); renderMarkers(); renderAgenda();
  if (!state.selectedId || state.appView === "calendar") return;
  if (hasGeo(s)) focusOn(s.lat, s.lon, 16);
  if (!isDesktop() && state.sheet === "peek") setSheet("half");
  if (state.view === "agenda") $("#agenda-detail").scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  else {
    const li = $('#stop-list [data-id="' + CSS.escape(id) + '"]');
    if (li) li.scrollIntoView({ block: "nearest", behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }
}

function focusStop(id) {
  const s = day().stops.find(x => x.id === id) || DAYS[state.run.dayIndex].stops.find(x => x.id === id);
  if (s && hasGeo(s)) { if (state.dayIndex !== state.run.dayIndex && state.run.active && DAYS[state.run.dayIndex].stops.includes(s)) selectDay(state.run.dayIndex); focusOn(s.lat, s.lon, 16); }
}

function toggleStopSelected(id) {
  const s = day().stops.find(x => x.id === id);
  if (!s || !hasGeo(s)) return;
  s.selected = !s.selected;
  if (!s.selected) s.done = false;
  saveState();
  refreshDay({ route: true });
}

function toggleDone(id) {
  const s = day().stops.find(x => x.id === id) || DAYS[state.run.dayIndex].stops.find(x => x.id === id);
  if (!s) return;
  s.done = !s.done;
  saveState();
  state.signature = null;
  refreshDay({ route: true });
  tick();
  showToast(s.done ? "Étape marquée comme faite." : "Étape remise au programme.");
}

function refreshDay({ route = false } = {}) {
  renderSummary(); renderList(); renderAgenda(); renderMarkers(); renderNow();
  if (route) scheduleRoute();
}

function selectDay(index) {
  if (index === state.dayIndex) return;
  state.dayIndex = index;
  state.selectedId = null;
  state.offCount = 0;
  hideOffroute();
  state.signature = null;
  saveState();
  renderAll();
  $("#panel-scroll").scrollTop = 0;
  if (state.view === "agenda") requestAnimationFrame(scrollAgendaToNow);
  fitDay();
  scheduleRoute(0);
  fetchWeather();
}

/* ---------------------------------------------------------------- panneau / feuille */

function measureSheet() {
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;bottom:0;left:0;width:1px;height:env(safe-area-inset-bottom,0px);visibility:hidden";
  document.body.appendChild(probe);
  const safe = probe.offsetHeight;
  probe.remove();
  const handle = $("#sheet-handle"), head = $(".panel-head");
  const handleH = handle.offsetHeight || 26, headH = head.offsetHeight || 130;
  SHEET.peek = Math.round(handleH + headH + safe + 4);
  SHEET.half = Math.max(SHEET.peek + 120, Math.round(window.innerHeight * 0.56));
  SHEET.full = Math.max(SHEET.half + 40, window.innerHeight - 64);
}

function setSheet(name) {
  state.sheet = name;
  document.body.dataset.sheet = name;
  document.documentElement.style.setProperty("--sheet-h", (navMode() && !isDesktop() ? $("#nav-card").offsetHeight : SHEET[name]) + "px");
  const handle = $("#sheet-handle");
  handle.setAttribute("aria-expanded", String(name !== "peek"));
  handle.setAttribute("aria-label", name === "peek" ? "Agrandir le panneau" : name === "half" ? "Agrandir davantage le panneau" : "Réduire le panneau");
  applyPadding();
}

function bindSheetDrag() {
  let drag = null, suppressClick = false;
  const begin = event => {
    if (isDesktop() || (event.pointerType === "mouse" && event.button !== 0)) return;
    drag = { id: event.pointerId, startY: event.clientY, startX: event.clientX, startH: SHEET[state.sheet], moved: false, samples: [{ y: event.clientY, t: performance.now() }] };
  };
  const move = event => {
    if (!drag || event.pointerId !== drag.id) return;
    const dy = event.clientY - drag.startY, dx = event.clientX - drag.startX;
    if (!drag.moved) {
      if (Math.abs(dy) < 8 || Math.abs(dy) < Math.abs(dx)) return;
      drag.moved = true;
      document.body.classList.add("is-dragging");
      try { event.target.setPointerCapture(event.pointerId); } catch (error) { /* ignoré */ }
    }
    const h = Math.max(SHEET.peek - 30, Math.min(SHEET.full, drag.startH - dy));
    document.documentElement.style.setProperty("--sheet-h", h + "px");
    drag.samples.push({ y: event.clientY, t: performance.now() });
    if (drag.samples.length > 6) drag.samples.shift();
  };
  const end = event => {
    if (!drag || event.pointerId !== drag.id) return;
    const wasDrag = drag.moved, first = drag.samples[0], last = drag.samples[drag.samples.length - 1];
    const velocity = last.t > first.t ? (first.y - last.y) / (last.t - first.t) : 0; // px/ms, > 0 = vers le haut
    const dy = event.clientY - drag.startY;
    const startName = state.sheet, order = ["peek", "half", "full"];
    drag = null;
    if (!wasDrag) return;
    suppressClick = true;
    setTimeout(() => { suppressClick = false; }, 60);
    document.body.classList.remove("is-dragging");
    // Position visée = hauteur actuelle + l’élan du geste ; un geste rapide change toujours de cran.
    const fling = Math.abs(velocity) > 0.45;
    const h = SHEET[startName] - dy + (fling ? velocity * 220 : 0);
    let target = order.reduce((best, name) => (Math.abs(SHEET[name] - h) < Math.abs(SHEET[best] - h) ? name : best), "peek");
    if (fling && target === startName) target = order[Math.max(0, Math.min(2, order.indexOf(startName) + (velocity > 0 ? 1 : -1)))];
    setSheet(target);
  };
  $$("[data-sheet-drag]").forEach(el => {
    el.addEventListener("pointerdown", begin);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  });
  document.addEventListener("click", event => { if (suppressClick) { event.stopPropagation(); event.preventDefault(); } }, true);
  $("#sheet-handle").addEventListener("click", () => setSheet(state.sheet === "peek" ? "half" : state.sheet === "half" ? "full" : "peek"));
}

function setView(view, { scroll = true } = {}) {
  state.view = view;
  const agenda = view === "agenda";
  $("#tab-itinerary").setAttribute("aria-selected", String(!agenda)); $("#tab-itinerary").tabIndex = agenda ? -1 : 0;
  $("#tab-agenda").setAttribute("aria-selected", String(agenda)); $("#tab-agenda").tabIndex = agenda ? 0 : -1;
  $("#view-itinerary").hidden = agenda;
  $("#view-agenda").hidden = !agenda;
  if (agenda) { renderAgenda(); if (scroll) requestAnimationFrame(scrollAgendaToNow); }
  else $("#panel-scroll").scrollTop = 0;
  if (!isDesktop() && state.sheet === "peek") setSheet("half");
}

function setPanelCollapsed(collapsed) {
  state.panelCollapsed = collapsed;
  document.body.classList.toggle("panel-collapsed", collapsed);
  $("#panel-open").hidden = !collapsed;
  applyPadding();
}

/* ----------------------------------------------------------------- menu et réglages */

function syncSettingsUi() {
  $$("[data-theme-choice]").forEach(b => b.setAttribute("aria-checked", String(b.dataset.themeChoice === state.themePref)));
  $$("[data-mode-choice]").forEach(b => b.setAttribute("aria-checked", String(b.dataset.modeChoice === state.mode)));
  $$("[data-basemap-choice]").forEach(b => b.setAttribute("aria-checked", String(b.dataset.basemapChoice === state.basemapPref)));
  const note = $("#layers-note");
  if (note) note.textContent = state.basemapPref === "auto" ? "Auto : " + (state.basemap === "dark" ? "fond sombre (thème sombre)" : "plan (thème clair)") + "." : "Fond choisi : " + BASEMAP_LABELS[state.basemapPref].toLowerCase() + ".";
  $("#switch-reroute").checked = state.autoReroute;
  $("#switch-zones").checked = state.zonesVisible;
}

/** `focus` : au clavier, le focus entre dans la fenêtre ouverte (sinon il resterait avant elle dans l’ordre de tabulation). */
function setMenu(open, { focus = false } = {}) {
  const menu = $("#menu");
  menu.hidden = !open;
  [$("#menu-button"), $("#cal-menu-button")].forEach(b => b.setAttribute("aria-expanded", String(open)));
  if (open && wx.open) setWeatherOpen(false);
  if (open && focus) requestAnimationFrame(() => { const first = $("button, input, a", menu); if (first) first.focus(); });
}

function setMode(mode) {
  if (!MODE_ORDER.includes(mode) || mode === state.mode) return;
  state.mode = mode;
  saveState(); syncSettingsUi(); renderList(); scheduleRoute(0);
}

/* ------------------------------------------------------------- ajout d’un arrêt */

const personalGeoCache = new Map();
let lastPersonalGeocodeAt = 0;

function openStopDialog(id) {
  const form = $("#stop-form");
  form.reset();
  $("#stop-form-status").textContent = "";
  editingStopId = id || null;
  const existing = editingStopId ? day().stops.find(s => s.id === editingStopId && s.custom) : null;
  if (existing) {
    form.elements.title.value = existing.title || ""; form.elements.start.value = existing.start || ""; form.elements.end.value = existing.end || "";
    form.elements.place.value = existing.place || ""; form.elements.note.value = existing.note || "";
  }
  $("#stop-dialog-title").textContent = existing ? "Modifier un arrêt" : "Ajouter un arrêt";
  $("#stop-submit").textContent = existing ? "Enregistrer les modifications" : "Enregistrer l’arrêt";
  setMenu(false);
  $("#stop-dialog").showModal();
}

function geocodePersonalStop(query) {
  const key = String(query || "").trim().toLocaleLowerCase("fr");
  if (personalGeoCache.has(key)) return Promise.resolve(personalGeoCache.get(key));
  const pause = Math.max(0, 1100 - (Date.now() - lastPersonalGeocodeAt));
  return new Promise(resolve => setTimeout(resolve, pause)).then(() => {
    lastPersonalGeocodeAt = Date.now();
    const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=fr&q=" + encodeURIComponent(query);
    const signal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(9000) : undefined;
    return fetch(url, { headers: { "Accept-Language": "fr" }, signal });
  }).then(response => {
    if (!response.ok) throw new Error("Géolocalisation indisponible");
    return response.json();
  }).then(rows => {
    let result = null;
    if (Array.isArray(rows) && rows.length) {
      const lat = Number(rows[0].lat), lon = Number(rows[0].lon);
      if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) result = { lat, lon, label: rows[0].display_name || query };
    }
    personalGeoCache.set(key, result);
    return result;
  });
}

async function submitStop(event) {
  event.preventDefault();
  const form = $("#stop-form"), status = $("#stop-form-status"), data = new FormData(form), submit = $("#stop-submit");
  const title = String(data.get("title") || "").trim(), place = String(data.get("place") || "").trim(), note = String(data.get("note") || "").trim();
  const start = String(data.get("start") || "").trim(), end = String(data.get("end") || "").trim();
  if (!title) { status.textContent = "Indique le nom de l’étape."; form.elements.title.focus(); return; }
  if ((start && parseMinutes(start) == null) || (end && parseMinutes(end) == null)) { status.textContent = "Vérifie les horaires."; return; }
  if (end && !start) { status.textContent = "Indique l’heure de début avant l’heure de fin."; return; }
  if (start && end && parseMinutes(end) <= parseMinutes(start)) { status.textContent = "L’heure de fin doit être après l’heure de début."; return; }
  const existing = editingStopId ? day().stops.find(s => s.id === editingStopId && s.custom) : null;
  if (editingStopId && !existing) { status.textContent = "Cet arrêt n’existe plus dans le programme."; return; }
  submit.disabled = true;
  let geo = existing && place === existing.place && Number.isFinite(existing.lat) && Number.isFinite(existing.lon) ? { lat: existing.lat, lon: existing.lon } : null;
  if (place && !geo) {
    status.textContent = "Recherche de l’adresse…";
    try { geo = await geocodePersonalStop(place); } catch (error) { status.textContent = "Adresse non localisée. L’arrêt restera à l’agenda sans point GPS."; }
  }
  const id = existing ? existing.id : "custom-" + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 8));
  const updated = {
    id, title, place, note: note || (geo ? "Étape ajoutée au programme." : "Adresse à localiser pour l’ajouter au tracé."), start, end, category: "Ajout personnel", custom: true,
    lat: geo ? geo.lat : null, lon: geo ? geo.lon : null, selected: !!geo, done: existing ? !!existing.done : false
  };
  if (existing) Object.assign(existing, updated); else day().stops.push(updated);
  sortStops(day());
  saveState();
  $("#stop-dialog").close();
  form.reset(); status.textContent = ""; editingStopId = null; submit.disabled = false;
  state.selectedId = id;
  state.signature = null;
  refreshDay({ route: true });
  tick();
  showToast(geo ? (existing ? "Arrêt modifié et localisé." : "Arrêt ajouté et localisé.") : (existing ? "Arrêt modifié ; adresse non localisée." : "Arrêt ajouté à l’agenda ; son adresse reste à localiser."));
}

function removeStop(id) {
  const d = day(), s = d.stops.find(x => x.id === id);
  if (!s || !s.custom) return;
  if (!window.confirm("Supprimer l’arrêt « " + s.title + " » ?")) return;
  d.stops = d.stops.filter(x => x.id !== id);
  if (state.selectedId === id) state.selectedId = null;
  saveState();
  state.signature = null;
  refreshDay({ route: true });
  tick();
  showToast("Arrêt supprimé.");
}

/** Fuseau de Paris pour les agendas : les horaires restent ceux de Paris, où que l’on importe le fichier. */
const ICS_TIMEZONE = ["BEGIN:VTIMEZONE", "TZID:Europe/Paris", "BEGIN:DAYLIGHT", "TZOFFSETFROM:+0100", "TZOFFSETTO:+0200", "TZNAME:CEST", "DTSTART:19700329T020000",
  "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=-1SU", "END:DAYLIGHT", "BEGIN:STANDARD", "TZOFFSETFROM:+0200", "TZOFFSETTO:+0100", "TZNAME:CET", "DTSTART:19701025T030000",
  "RRULE:FREQ=YEARLY;BYMONTH=10;BYDAY=-1SU", "END:STANDARD", "END:VTIMEZONE"].join("\r\n") + "\r\n";

function exportDayCalendar() {
  const d = day(), entries = d.stops.filter(s => s.start);
  setMenu(false);
  if (!entries.length) { showToast("Aucune étape avec horaire à exporter."); return; }
  const pad = n => String(n).padStart(2, "0");
  const escapeICS = value => String(value || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const windows = getDayStatus(d.stops, 0).windows;
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const events = entries.map(s => {
    const begin = d.date.replace(/-/g, "") + "T" + s.start.replace(":", "") + "00";
    // Même fin que dans l’agenda ; une étape qui passerait minuit s’arrête à 23:59 (DTEND ne peut pas précéder DTSTART).
    const w = windows.get(s.id), startMin = parseMinutes(s.start) || 0;
    const endMin = Math.min(w ? w.end : startMin + 60, 23 * 60 + 59);
    const end = pad(Math.floor(endMin / 60)) + ":" + pad(endMin % 60);
    const finish = d.date.replace(/-/g, "") + "T" + end.replace(":", "") + "00";
    return "BEGIN:VEVENT\r\nUID:" + escapeICS(s.id) + "@mosquito\r\nDTSTAMP:" + stamp + "\r\nDTSTART;TZID=Europe/Paris:" + begin + "\r\nDTEND;TZID=Europe/Paris:" + finish +
      "\r\nSUMMARY:" + escapeICS(s.title) + "\r\nLOCATION:" + escapeICS(s.place) + "\r\nDESCRIPTION:" + escapeICS(s.note) + "\r\nEND:VEVENT";
  }).join("\r\n");
  const blob = new Blob(["BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//MOSQUITO//Paris itinerary//FR\r\nCALSCALE:GREGORIAN\r\n" + ICS_TIMEZONE + events + "\r\nEND:VCALENDAR"], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url; link.download = "mosquito-" + d.date + ".ics";
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Journée exportée au format .ics.");
}

/* ------------------------------------------------------------------------- météo */

/** Météo Open-Meteo (gratuite, sans clé) : heure par heure à l’endroit de la position, sinon autour de l’itinéraire du jour. */
const WX_TTL_MS = 15 * 60 * 1000;
/** Nombre d’heures affichées : les 24 prochaines. */
const WX_HOURS = 24;
const WX_CODES = [
  [[0], "Ciel dégagé", "sun"], [[1], "Plutôt dégagé", "partly"], [[2], "Passages nuageux", "partly"], [[3], "Couvert", "cloud"],
  [[45, 48], "Brouillard", "fog"], [[51, 53, 55, 56, 57], "Bruine", "rain"], [[61, 63, 65, 66, 67], "Pluie", "rain"],
  [[71, 73, 75, 77, 85, 86], "Neige", "snow"], [[80, 81, 82], "Averses", "rain"], [[95, 96, 99], "Orage", "storm"]
];
const wx = { data: null, key: "", spot: null, fetchedAt: 0, loading: false, error: "", open: false };

function wxInfo(code, isDay = 1) {
  const row = WX_CODES.find(r => r[0].includes(Number(code))) || [[], "Météo indisponible", "cloud"];
  let icon = row[2];
  if (!isDay && icon === "sun") icon = "moon"; else if (!isDay && icon === "partly") icon = "partly-night";
  return { label: row[1], icon: "w-" + icon };
}

/** Où prendre la météo : la position GPS, sinon le centre des étapes du jour, sinon le centre de Paris. */
function weatherSpot() {
  const pos = effectivePosition();
  // Hors de la région de Paris, la météo de la position n’a aucun rapport avec le programme : on reste sur l’itinéraire.
  if (pos && geoDistance(pos, { lat: 48.8566, lon: 2.3522 }) <= 80000) return { lat: pos.lat, lon: pos.lon, source: "gps", label: "À ta position" };
  const pts = day().stops.filter(hasGeo);
  if (pts.length) return { lat: pts.reduce((t, p) => t + p.lat, 0) / pts.length, lon: pts.reduce((t, p) => t + p.lon, 0) / pts.length, source: "day", label: "Autour de l’itinéraire · " + day().name.split(" ")[0] };
  return { lat: 48.8566, lon: 2.3522, source: "default", label: "Paris" };
}

async function fetchWeather({ force = false } = {}) {
  const spot = weatherSpot(), key = spot.lat.toFixed(2) + "," + spot.lon.toFixed(2);
  wx.spot = spot;
  if (!force && wx.data && wx.key === key && Date.now() - wx.fetchedAt < WX_TTL_MS) { renderWeather(); return; }
  if (wx.loading) return;
  wx.loading = true; wx.error = ""; renderWeather();
  const url = "https://api.open-meteo.com/v1/forecast?latitude=" + spot.lat.toFixed(3) + "&longitude=" + spot.lon.toFixed(3) +
    "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,precipitation,is_day" +
    "&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,wind_speed_10m,weather_code,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
    "&forecast_days=16&timezone=auto&wind_speed_unit=kmh";
  try {
    const signal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(10000) : undefined;
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error("meteo_" + response.status);
    const data = await response.json();
    if (!data || !data.current || !data.hourly || !Array.isArray(data.hourly.time)) throw new Error("meteo_format");
    wx.data = data; wx.key = key; wx.fetchedAt = Date.now();
  } catch (error) {
    wx.error = wx.data ? "Mise à jour impossible : dernière météo connue affichée." : "Météo indisponible pour le moment. Vérifie ta connexion.";
  } finally {
    wx.loading = false;
    renderWeather();
    renderAgenda();
    // La position a changé pendant la requête : on relance pour le bon endroit.
    const now2 = weatherSpot();
    if (now2.lat.toFixed(2) + "," + now2.lon.toFixed(2) !== key) fetchWeather();
  }
}

/** Les prochaines heures (à partir de l’heure courante du lieu). */
function weatherHours(count = WX_HOURS) {
  const d = wx.data; if (!d) return [];
  const h = d.hourly, nowSlot = String((d.current && d.current.time) || "").slice(0, 13);
  let start = h.time.findIndex(t => t.slice(0, 13) >= nowSlot);
  if (start < 0) start = 0;
  return h.time.slice(start, start + count).map((t, i) => {
    const k = start + i, info = wxInfo(h.weather_code[k], h.is_day ? h.is_day[k] : 1);
    return { time: t, hour: Number(t.slice(11, 13)), date: t.slice(0, 10), temp: Math.round(h.temperature_2m[k]), rain: h.precipitation_probability ? h.precipitation_probability[k] : null,
      mm: h.precipitation ? Number(h.precipitation[k]) || 0 : null, wind: h.wind_speed_10m ? Math.round(h.wind_speed_10m[k]) : null, feels: h.apparent_temperature ? Math.round(h.apparent_temperature[k]) : null, ...info };
  });
}

function weatherAt(date, hour) {
  const d = wx.data; if (!d) return null;
  const k = d.hourly.time.indexOf(date + "T" + pad2(hour) + ":00");
  if (k < 0) return null;
  return { temp: Math.round(d.hourly.temperature_2m[k]), rain: d.hourly.precipitation_probability ? d.hourly.precipitation_probability[k] : null, ...wxInfo(d.hourly.weather_code[k], d.hourly.is_day ? d.hourly.is_day[k] : 1) };
}

function weatherForDate(date) {
  const d = wx.data; if (!d || !d.daily) return null;
  const k = d.daily.time.indexOf(date);
  if (k < 0) return null;
  return { max: Math.round(d.daily.temperature_2m_max[k]), min: Math.round(d.daily.temperature_2m_min[k]), rain: d.daily.precipitation_probability_max ? d.daily.precipitation_probability_max[k] : null, ...wxInfo(d.daily.weather_code[k], 1) };
}

function weatherSummary(hours) {
  const c = wx.data.current;
  if (Number(c.precipitation) > 0.1) return "Il pleut en ce moment.";
  const wet = hours.slice(1).find(h => h.rain != null && h.rain >= 50);
  if (wet) return "Pluie probable vers " + wet.hour + " h (" + wet.rain + " %).";
  return "Pas de pluie prévue dans les " + hours.length + " prochaines heures.";
}

/** Bilan chiffré des heures affichées : températures, pluie cumulée, vent maximal. */
function weatherStats(hours) {
  if (!hours.length) return null;
  const temps = hours.map(h => h.temp), winds = hours.map(h => h.wind).filter(v => v != null), mms = hours.map(h => h.mm).filter(v => v != null);
  const rainy = hours.filter(h => h.rain != null).map(h => h.rain);
  return {
    min: Math.min(...temps), max: Math.max(...temps),
    wind: winds.length ? Math.max(...winds) : null,
    mm: mms.length ? Math.round(mms.reduce((s, v) => s + v, 0) * 10) / 10 : null,
    rain: rainy.length ? Math.max(...rainy) : null
  };
}

function renderWeather() {
  const d = wx.data, chips = $$(".weather-chip");
  chips.forEach(chip => {
    const icon = chip.querySelector(".wx-ico use"), temp = chip.querySelector(".wx-temp");
    if (d) {
      const info = wxInfo(d.current.weather_code, d.current.is_day);
      icon.setAttribute("href", "#i-" + info.icon); temp.textContent = Math.round(d.current.temperature_2m) + "°";
      chip.setAttribute("aria-label", "Météo : " + info.label.toLowerCase() + ", " + Math.round(d.current.temperature_2m) + " degrés. Voir les prochaines heures");
    } else { temp.textContent = wx.loading ? "…" : "–"; }
    chip.classList.toggle("is-loading", wx.loading);
  });
  const pop = $("#weather-pop");
  if (pop.hidden) return;
  const spot = wx.spot || weatherSpot();
  let body;
  if (!d) {
    body = '<p class="wx-empty">' + esc(wx.loading ? "Recherche de la météo…" : wx.error || "Météo indisponible.") + "</p>";
  } else {
    const c = d.current, info = wxInfo(c.weather_code, c.is_day), hours = weatherHours(), stats = weatherStats(hours);
    let lastDate = hours.length ? hours[0].date : "";
    const strip = hours.map((h, i) => {
      const dayMark = h.date !== lastDate ? new Intl.DateTimeFormat("fr-FR", { weekday: "short" }).format(new Date(h.date + "T12:00:00")).replace(".", "") + " " : "";
      lastDate = h.date;
      const tip = h.hour + " h · " + h.label + " · " + h.temp + "°" + (h.feels != null ? " (ressenti " + h.feels + "°)" : "") + (h.rain != null ? " · pluie " + h.rain + " %" : "") + (h.mm ? " · " + String(h.mm).replace(".", ",") + " mm" : "") + (h.wind != null ? " · vent " + h.wind + " km/h" : "");
      return '<li class="wx-hour' + (i === 0 ? " is-now" : "") + '" title="' + esc(tip) + '">' + "<small>" + (i === 0 ? "Maint." : dayMark + h.hour + " h") + "</small>" + ico(h.icon) + "<b>" + h.temp + "°</b><span>" + (h.rain != null ? h.rain + " %" : "") + "</span></li>";
    }).join("");
    body = '<div class="wx-now">' + ico(info.icon, "wx-big") + '<div><strong>' + Math.round(c.temperature_2m) + "°</strong><span>" + esc(info.label) + '</span></div>' +
      '<dl><div><dt>' + ico("drop") + '<span class="sr">Humidité</span></dt><dd>' + Math.round(c.relative_humidity_2m) + " %</dd></div><div><dt>" + ico("wind") + '<span class="sr">Vent</span></dt><dd>' + Math.round(c.wind_speed_10m) + " km/h</dd></div><div><dt>Ressenti</dt><dd>" + Math.round(c.apparent_temperature) + "°</dd></div></dl></div>" +
      '<p class="wx-summary">' + esc(weatherSummary(hours)) + "</p>" +
      (stats ? '<dl class="wx-stats" aria-label="Bilan des ' + hours.length + ' prochaines heures"><div><dt>Température</dt><dd>' + stats.min + "° → " + stats.max + "°</dd></div>" +
        (stats.mm != null ? "<div><dt>Pluie cumulée</dt><dd>" + String(stats.mm).replace(".", ",") + " mm</dd></div>" : "") +
        (stats.wind != null ? "<div><dt>Vent max</dt><dd>" + stats.wind + " km/h</dd></div>" : "") + "</dl>" : "") +
      '<ol class="wx-strip" aria-label="' + hours.length + ' prochaines heures">' + strip + "</ol>" +
      (wx.error ? '<p class="wx-note">' + esc(wx.error) + "</p>" : "");
  }
  const when = wx.fetchedAt ? "Mis à jour à " + new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" }).format(new Date(wx.fetchedAt)) : "";
  pop.innerHTML = '<header class="wx-head"><div><p class="eyebrow">MÉTÉO · 24 PROCHAINES HEURES</p><h2>' + ico(spot.source === "gps" ? "locate-fixed" : "pin") + esc(spot.label) + "</h2></div>" +
    '<button class="icon-btn small" type="button" data-g="weather-refresh" aria-label="Actualiser la météo" title="Actualiser"' + (wx.loading ? " disabled" : "") + ">" + ico("refresh", wx.loading ? "spin" : "") + "</button>" +
    '<button class="icon-btn small" type="button" data-g="weather-close" aria-label="Fermer la météo" title="Fermer">' + ico("x") + "</button></header>" + body +
    '<footer class="wx-foot">' + esc(when) + (when ? " · " : "") + 'Données <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a></footer>';
}

function setWeatherOpen(open, { focus = false } = {}) {
  const pop = $("#weather-pop");
  wx.open = open;
  pop.hidden = !open;
  $$(".weather-chip").forEach(chip => chip.setAttribute("aria-expanded", String(open)));
  if (open) {
    setMenu(false); setLayersPop(false);
    renderWeather();
    fetchWeather();
    if (focus) requestAnimationFrame(() => { const first = $("button", pop); if (first) first.focus(); });
  }
}

/* ----------------------------------------------------------- Carte / Calendrier */

const wideCalendar = () => window.matchMedia("(min-width: 700px)").matches;
const calIndexes = () => (state.calRange === "all" && wideCalendar() ? DAYS.map((_, i) => i) : [state.dayIndex]);

function syncAppViewUi() {
  const cal = state.appView === "calendar";
  document.body.classList.toggle("view-calendar", cal);
  $("#calendar-view").hidden = !cal;
  $("#map").setAttribute("aria-hidden", String(cal));
  $$("[data-app-view]").forEach(b => b.setAttribute("aria-checked", String(b.dataset.appView === state.appView)));
  $$("[data-range]").forEach(b => b.setAttribute("aria-checked", String(b.dataset.range === state.calRange)));
}

function setAppView(view, { scroll = true } = {}) {
  if (!["map", "calendar"].includes(view)) return;
  const changed = view !== state.appView;
  state.appView = view;
  syncAppViewUi();
  if (view === "calendar") {
    setMenu(false); setLayersPop(false);
    renderCalendar();
    if (scroll) requestAnimationFrame(scrollCalendarToNow);
  } else if (changed && state.map) {
    requestAnimationFrame(() => { state.map.resize(); applyPadding(false); });
  }
}

/** « 10 – 13 décembre 2026 » (ou « du 10 au 13 décembre 2026 ») d’après les journées du programme. */
function programSpan(from, to) {
  const first = DAYS[0], last = DAYS[DAYS.length - 1];
  return (from ? from + " " : "") + first.number + " " + to + " " + last.number + " " + last.name.split(" ").pop() + " " + last.date.slice(0, 4);
}

function calTitle(indexes) {
  if (indexes.length > 1) return programSpan("", "–");
  const d = DAYS[indexes[0]];
  return d.name + " " + d.date.slice(0, 4);
}

function renderCalendar() {
  if (state.appView !== "calendar") return;
  const indexes = calIndexes(), wide = wideCalendar();
  const scroll = $("#cal-scroll"), keep = scroll.scrollTop;
  const range = agendaRange(indexes.map(i => DAYS[i].stops)), hoursSpan = Math.max(1, range.to - range.from);
  const room = scroll.clientHeight - 150 - 96;
  // Colonnes larges : deux étapes très courtes peuvent se placer côte à côte. Colonnes étroites : on allonge plutôt l’heure, pour que rien ne se chevauche ni ne se tronque.
  const colWidth = (scroll.clientWidth - 56) / indexes.length;
  const hh = wide && colWidth >= 420 ? Math.max(96, Math.min(130, Math.floor(room / hoursSpan))) : CAL_HH_NARROW;
  $("#cal-grid").innerHTML = calendarHtml(indexes, { full: true, hh });
  scroll.scrollTop = keep;
  $("#cal-title").textContent = calTitle(indexes);
  $("#cal-strip").innerHTML = DAYS.map((d, i) => '<button type="button" role="tab" class="day-tab' + (d.date === isoDate(now()) ? " is-today" : "") + '" data-g="cal-day" data-day="' + i + '" aria-selected="' + (i === state.dayIndex) + '" style="--c:' + dayColor(i) + '"><strong>' + esc(d.short.charAt(0) + d.short.slice(1).toLowerCase()) + " " + esc(d.number) + "</strong><small>" + esc(d.tag || d.theme) + "</small></button>").join("");
  $$("[data-range]").forEach(b => b.setAttribute("aria-checked", String(b.dataset.range === (indexes.length > 1 ? "all" : "day"))));
  const single = indexes.length === 1;
  $$('[data-g="cal-prev"], [data-g="cal-next"]').forEach(b => { b.hidden = !single; });
  $('[data-g="cal-prev"]').disabled = state.dayIndex === 0;
  $('[data-g="cal-next"]').disabled = state.dayIndex === DAYS.length - 1;
  renderCalDetail();
  const run = $("#cal-run-label");
  run.textContent = state.run.active ? "Voir la journée en cours" : "Je lance la journée";
  $("#cal-run use").setAttribute("href", state.run.active ? "#i-map" : "#i-play");
}

function renderCalDetail() {
  const host = $("#cal-detail"), d = day(), s = d.stops.find(x => x.id === state.selectedId);
  host.classList.toggle("has-selection", !!s);
  if (s) {
    host.innerHTML = '<button class="icon-btn small cal-detail-close" type="button" data-g="cal-detail-close" aria-label="Fermer le détail">' + ico("x") + "</button>" + stopDetailHtml(s, d, state.dayIndex);
    return;
  }
  const timed = d.stops.filter(x => hasGeo(x)).length;
  host.innerHTML = '<div class="cal-summary" style="--c:' + dayColor(state.dayIndex) + '"><p class="eyebrow">' + esc(d.theme.toUpperCase()) + "</p><h3>" + esc(d.name) + "</h3><p>" + esc(d.subtitle) + "</p><p class=\"cal-count\">" + d.stops.length + " étapes · " + timed + " localisées</p></div>" +
    '<p class="detail-hint">Touche une étape du calendrier pour voir sa description, la météo prévue et la retrouver sur la carte.</p>';
}

function scrollCalendarToNow() {
  const scroll = $("#cal-scroll"), line = $(".cal-now", scroll), first = $(".cal-event", scroll);
  const target = line || first;
  if (!target) return;
  const delta = target.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
  scroll.scrollTop += delta - scroll.clientHeight * 0.3;
}

function calStep(delta) {
  const next = Math.max(0, Math.min(DAYS.length - 1, state.dayIndex + delta));
  if (next !== state.dayIndex) selectDay(next);
}

function calToday() {
  const i = DAYS.findIndex(d => d.date === isoDate(now()));
  if (i < 0) { showToast("Aujourd’hui n’est pas un jour du programme."); return; }
  if (i !== state.dayIndex) selectDay(i);
  requestAnimationFrame(scrollCalendarToNow);
}

/** Actions des commandes globales (bascule, météo, calendrier) : `data-g` au lieu de `data-act`. */
function onGlobal(event) {
  const target = event.target.closest("[data-g]");
  if (!target) return;
  const g = target.dataset.g;
  switch (g) {
    case "app-view": setAppView(target.dataset.appView); break;
    case "open-calendar": setAppView("calendar"); break;
    case "weather": setWeatherOpen(!wx.open, { focus: event.detail === 0 }); break;
    case "weather-close": setWeatherOpen(false); break;
    case "weather-refresh": fetchWeather({ force: true }); break;
    case "cal-prev": calStep(-1); break;
    case "cal-next": calStep(1); break;
    case "cal-today": calToday(); break;
    case "cal-range": state.calRange = target.dataset.range; renderCalendar(); break;
    case "cal-day":
      if (state.calRange === "all" && wideCalendar() && event.target.closest(".cal-days")) state.calRange = "day";
      selectDay(Number(target.dataset.day)); renderCalendar(); break;
    case "cal-event": {
      const dayIndex = Number(target.dataset.day);
      if (dayIndex !== state.dayIndex) selectDay(dayIndex);
      selectStop(target.dataset.id, { fromAgenda: true });
      break;
    }
    case "cal-detail-close": state.selectedId = null; renderList(); renderMarkers(); renderAgenda(); break;
    case "cal-run": if (state.run.active) setAppView("map"); else startDay(); break;
    case "menu": event.stopPropagation(); setMenu($("#menu").hidden); break;
    default: return;
  }
  event.preventDefault();
}

/** Raccourcis clavier (ordinateur) : M carte, C calendrier, W météo, L ma position, F tout voir, ← → jour. */
/** Flèches / Début / Fin dans un groupe d’onglets à tabindex itinérant (le jeu de jours a son propre gestionnaire). */
function onGroupArrows(event) {
  if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"].includes(event.key)) return false;
  const item = event.target.closest && event.target.closest('[role="radio"], [role="tab"]');
  const group = item && item.closest('[role="radiogroup"], [role="tablist"]');
  if (!group || group.id === "day-switch") return false;
  const items = $$('[role="radio"], [role="tab"]', group).filter(el => !el.disabled && el.getClientRects().length);
  const at = items.indexOf(item);
  // Seuls les groupes « roving tabindex » (un seul onglet atteignable à Tab) ont besoin des flèches ; les autres gardent ←/→ pour les raccourcis.
  if (at < 0 || items.length < 2 || !items.some(el => el.tabIndex === -1)) return false;
  const step = event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 1;
  const next = event.key === "Home" ? items[0] : event.key === "End" ? items[items.length - 1] : items[(at + step + items.length) % items.length];
  event.preventDefault();
  next.focus();
  next.click();
  return true;
}

/** Garde le focus clavier quand une zone est reconstruite, et ne touche pas au DOM (ni aux annonces des lecteurs d’écran) si rien n’a changé. */
function smartHost(el) {
  if (!el || el._smart) return;
  el._smart = true;
  const native = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML");
  const keyOf = node => {
    if (!node || node === document.body || !node.attributes) return null;
    const parts = Array.from(node.attributes).filter(a => a.name === "id" || a.name.startsWith("data-")).map(a => "[" + a.name + '="' + a.value.replace(/["\\]/g, "\\$&") + '"]');
    return parts.length ? node.tagName.toLowerCase() + parts.join("") : null;
  };
  Object.defineProperty(el, "innerHTML", {
    configurable: true,
    get() { return native.get.call(this); },
    set(html) {
      html = String(html);
      if (html) {
        const probe = document.createElement("template");
        probe.innerHTML = html;
        if (probe.innerHTML === native.get.call(this)) return;
      }
      const active = document.activeElement, key = active && this.contains(active) ? keyOf(active) : null;
      native.set.call(this, html);
      if (key) { const again = this.querySelector(key); if (again && again !== document.activeElement) again.focus({ preventScroll: true }); }
    }
  });
}

function onShortcut(event) {
  if (onGroupArrows(event)) return;
  if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
  if (event.target.closest("input, textarea, select, [contenteditable], dialog[open]")) return;
  const key = event.key.toLowerCase();
  if (key === "m") setAppView("map");
  else if (key === "c") setAppView("calendar");
  else if (key === "w") setWeatherOpen(!wx.open, { focus: true });
  else if (key === "l" && state.appView === "map") startGps({ follow: true });
  else if (key === "f" && state.appView === "map") { state.gps.follow = false; syncGpsUi(); fitDay(); }
  else if (state.appView === "calendar" && event.key === "ArrowLeft") calStep(-1);
  else if (state.appView === "calendar" && event.key === "ArrowRight") calStep(1);
  else return;
  event.preventDefault();
}

/* ----------------------------------------------------------------------- événements */

function onAction(event) {
  const target = event.target.closest("[data-act]");
  if (!target) return false;
  const act = target.dataset.act, id = target.dataset.id;
  if (act === "select") {
    if (event.target.closest(".stop-actions")) return false;
    selectStop(id);
  } else if (act === "focus") { if (state.appView === "calendar") setAppView("map"); focusStop(id); }
  else if (act === "sel") toggleStopSelected(id);
  else if (act === "done") toggleDone(id);
  else if (act === "edit") openStopDialog(id);
  else if (act === "del") removeStop(id);
  else if (act === "copy") copyAddress(id);
  else if (act === "end-day") requestEndDay();
  else if (act === "nav-off") { state.navUi = false; renderNow(); applyPadding(); setSheet("half"); }
  else if (act === "nav-on") { state.navUi = true; renderNow(); }
  else if (act === "nav-menu") setMenu($("#menu").hidden);
  else if (act === "sim-speed") toggleSimSpeed();
  else if (act === "now-compact") { state.nowCompact = !state.nowCompact; renderNow(); }
  else if (act === "agenda-event") {
    if (target.dataset.g) return false;
    selectStop(id, { fromAgenda: true });
  } else return false;
  event.preventDefault();
  return true;
}

function bindEvents() {
  ["#panel", "#now-card", "#nav-banner", "#nav-card", "#calendar-view"].forEach(sel => $(sel).addEventListener("click", onAction));
  $("#stop-list").addEventListener("keydown", event => {
    if ((event.key === "Enter" || event.key === " ") && event.target.matches('.stop-card[data-act="select"]')) { event.preventDefault(); selectStop(event.target.dataset.id); }
  });
  $("#day-switch").addEventListener("click", event => { const b = event.target.closest("[data-day]"); if (b) selectDay(Number(b.dataset.day)); });
  $("#day-switch").addEventListener("keydown", event => {
    if (!["ArrowLeft", "ArrowRight"].includes(event.key)) return;
    const next = (state.dayIndex + (event.key === "ArrowRight" ? 1 : -1) + DAYS.length) % DAYS.length;
    selectDay(next);
    const tab = $('#day-switch [data-day="' + next + '"]'); if (tab) tab.focus();
  });
  $("#run-button").addEventListener("click", startDay);
  $("#tab-itinerary").addEventListener("click", () => setView("itinerary"));
  $("#tab-agenda").addEventListener("click", () => setView("agenda"));
  $("#filter-chips").addEventListener("click", event => { const chip = event.target.closest("[data-filter]"); if (chip) { state.filter = chip.dataset.filter; renderList(); } });
  $("#add-stop").addEventListener("click", () => openStopDialog(null));
  $("#agenda-prev").addEventListener("click", () => selectDay(Math.max(0, state.dayIndex - 1)));
  $("#agenda-next").addEventListener("click", () => selectDay(Math.min(DAYS.length - 1, state.dayIndex + 1)));
  document.addEventListener("click", onGlobal);
  document.addEventListener("keydown", onShortcut);
  document.addEventListener("pointerdown", event => { if (wx.open && !event.target.closest("#weather-pop, .weather-chip")) setWeatherOpen(false); });

  // Carte et commandes
  $("#zoom-in").addEventListener("click", () => state.map && state.map.zoomIn());
  $("#zoom-out").addEventListener("click", () => state.map && state.map.zoomOut());
  $("#fit-button").addEventListener("click", () => { state.gps.follow = false; syncGpsUi(); fitDay(); });
  $("#locate-button").addEventListener("click", () => startGps({ follow: true }));
  $$("[data-view-choice]").forEach(b => b.addEventListener("click", () => setViewMode(b.dataset.viewChoice)));
  $("#compass-button").addEventListener("click", resetNorth);
  $("#layers-button").addEventListener("click", event => { event.stopPropagation(); setLayersPop($("#layers-pop").hidden); });
  $$("[data-basemap-choice]").forEach(b => b.addEventListener("click", () => setBasemapPref(b.dataset.basemapChoice)));
  document.addEventListener("pointerdown", event => { if (!$("#layers-pop").hidden && !event.target.closest("#layers-pop, #layers-button")) setLayersPop(false); });
  $("#recalc-button").addEventListener("click", manualRecalc);
  $("#offroute-recalc").addEventListener("click", manualRecalc);
  $$("#menu [data-mode-choice]").forEach(b => b.addEventListener("click", () => setMode(b.dataset.modeChoice)));
  // Sur mobile, seule l’icône du mode actif est visible : un appui passe au mode suivant (à pied → vélo → voiture).
  $$("#route-dock [data-mode-choice]").forEach(b => b.addEventListener("click", () => {
    const onlyActiveShown = b.dataset.modeChoice === state.mode && $$("#route-dock [data-mode-choice]").some(x => x !== b && x.offsetParent === null);
    if (onlyActiveShown) setMode(MODE_ORDER[(MODE_ORDER.indexOf(state.mode) + 1) % MODE_ORDER.length]);
    else setMode(b.dataset.modeChoice);
  }));
  $$("[data-theme-choice]").forEach(b => b.addEventListener("click", () => { state.themePref = b.dataset.themeChoice; saveState(); applyTheme(); }));
  $("#switch-gps").addEventListener("change", event => { if (event.target.checked) startGps({ follow: true }); else stopGps(); });
  $("#switch-reroute").addEventListener("change", event => { state.autoReroute = event.target.checked; saveState(); showToast(state.autoReroute ? "Recalcul automatique activé." : "Recalcul automatique désactivé : une alerte te proposera de recalculer."); });
  $("#switch-zones").addEventListener("change", event => { state.zonesVisible = event.target.checked; saveState(); renderMarkers(); });
  $("#export-day").addEventListener("click", exportDayCalendar);
  $("#share-day").addEventListener("click", () => { setMenu(false); shareDay(); });
  $("#print-day").addEventListener("click", () => { setMenu(false); setTimeout(() => window.print(), 60); });

  // Menu
  $("#menu-button").addEventListener("click", event => { event.stopPropagation(); setMenu($("#menu").hidden, { focus: event.detail === 0 }); });
  document.addEventListener("pointerdown", event => { if (!$("#menu").hidden && !event.target.closest("#menu, #menu-button, #cal-menu-button")) setMenu(false); });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (wx.open) { setWeatherOpen(false); const chip = $(".weather-chip:not([hidden])"); if (chip && chip.offsetParent) chip.focus(); }
    if (!$("#menu").hidden) { setMenu(false); (state.appView === "calendar" ? $("#cal-menu-button") : $("#menu-button")).focus(); }
    if (!$("#layers-pop").hidden) { setLayersPop(false); $("#layers-button").focus(); }
  });
  $("#panel-collapse").addEventListener("click", () => setPanelCollapsed(true));
  $("#panel-open").addEventListener("click", () => setPanelCollapsed(false));

  // Dialogues
  $("#close-stop-dialog").addEventListener("click", () => { editingStopId = null; $("#stop-dialog").close(); });
  $("#cancel-stop").addEventListener("click", () => { editingStopId = null; $("#stop-dialog").close(); });
  $("#stop-form").addEventListener("submit", submitStop);
  $("#sim-cancel").addEventListener("click", () => $("#sim-dialog").close());
  $("#sim-form").addEventListener("submit", () => { setTimeout(startSimulation, 0); });

  // Thème et environnement
  const media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  if (media && media.addEventListener) media.addEventListener("change", () => { if (state.themePref === "auto") applyTheme(); });
  window.addEventListener("resize", () => {
    safeCache = null;
    measureSheet();
    if (isDesktop()) document.documentElement.style.removeProperty("--sheet-h"); else setSheet(state.sheet);
    renderNow(); renderCalendar();
    if (state.map) { state.map.resize(); applyPadding(false); }
  });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { applyTheme(); tick(); } });
  setInterval(tick, TICK_MS);
  setInterval(() => { if (state.themePref === "auto" && systemScheme() == null) applyTheme(); }, 60000);
}

/* ------------------------------------------------------------------------ rendu */

function renderAll() {
  renderDaySwitch(); renderSummary(); renderList(); renderAgenda(); renderMarkers(); renderNow(); renderRouteChip(); syncSettingsUi(); syncGpsUi();
  if (!isDesktop()) { measureSheet(); setSheet(state.sheet); }
}

function boot() {
  if (new URLSearchParams(location.search).get("from") === "sopp-agents") document.documentElement.classList.add("has-sopp-float");
  const saved = restoreState();
  ["#stop-list", "#now-card", "#nav-banner", "#nav-card", "#agenda-detail", "#agenda-day", "#weather-pop", "#cal-grid", "#cal-strip", "#cal-detail", "#day-switch"].forEach(sel => smartHost($(sel)));
  const realIndex = DAYS.findIndex(d => d.date === isoDate(now()));
  if (realIndex >= 0) state.dayIndex = realIndex;
  state.nowCompact = !isDesktop();
  applyTheme();
  initMap();
  bindEvents();
  bindSheetDrag();
  syncViewUi();
  const wanted = new URLSearchParams(location.search).get("vue");
  if (wanted === "calendrier") state.appView = "calendar";
  syncAppViewUi();
  renderAll();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!isDesktop()) { measureSheet(); setSheet(state.sheet); } });
  fitDay();
  scheduleRoute(0);
  if (saved && saved.run && saved.run.active && realIndex === saved.run.dayIndex) {
    beginRun(realIndex, null);
    if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "geolocation" }).then(p => { if (p.state === "denied") stopGps(); }).catch(() => {});
  }
  tick();
  fetchWeather();
  setInterval(() => { if (document.visibilityState === "visible") fetchWeather(); }, WX_TTL_MS);
  if (state.appView === "calendar") requestAnimationFrame(scrollCalendarToNow);
  if ("serviceWorker" in navigator && (location.protocol === "https:" || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))) window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(() => {}), { once: true });
  window.MOSQUITO = window.SPANIEL = { days: DAYS, state, startDay, recalculate: manualRecalc, locate: () => startGps({ follow: true }), selectDay, setViewMode, setBasemap: setBasemapPref, setAppView, wx, fetchWeather, openWeather: () => setWeatherOpen(true) };
}

boot();
