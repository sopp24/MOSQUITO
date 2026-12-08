import { DAYS } from "./data.js";
import {
  parseMinutes, formatClock, formatSpan, formatIn, formatDistance, formatDuration, isoDate, minutesOfDay,
  hasPosition, haversine, projectOnLine, remainingLine, getDayStatus, layoutDayEvents, agendaRange, planRoute,
  pickShortestRoute, estimateRoute, routeCacheKey, computeWindows, checkOffRoute, zoneContaining, resolveTheme, ARRIVAL_RADIUS_M,
  circlePolygon, navigationBearing, smoothBearing, bearingDeg, haversine as distanceBetween, MIN_TRACK_DISTANCE_M, MIN_MOVING_SPEED_MS
} from "./logic.js";
import {
  BASEMAP_CHOICES, BASEMAP_LABELS, DARK_MATTER_URL, DARK_MATTER_ICONS, BUILDINGS_LAYER_ID, resolveBasemap, maptilerStyleUrl,
  rasterFallbackStyle, fallbackStyle, findBuildingTarget, buildingLayerSpec
} from "./basemap.js";
import {
  parisInstant, parisClock, transitUrl, transitCacheKey, pickItinerary, itineraryChips, estimateTransit, externalTransitLinks, mapLineColor
} from "./transit.js";

/* =========================================================================
   SPANIEL — interface : carte plein écran, itinéraire, agenda, « Je lance la journée »,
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
const MODE_LABEL = { transit: "en transports en commun", walk: "à pied", bike: "à vélo", car: "en voiture" };
const MODE_ORDER = ["transit", "walk", "bike", "car"];
const REROUTE_MIN_GAP_MS = 15000;
const TICK_MS = 15000;
const SIM_SPEEDS = [1, 60];

const state = {
  dayIndex: 0, mode: "transit", themePref: "auto", theme: "light",
  zonesVisible: true, autoReroute: true, basemapPref: "auto", basemap: "dark", viewMode: "top",
  view: "itinerary", filter: "all", selectedId: null, sheet: "peek", panelCollapsed: false,
  nowCompact: false,
  run: { active: false, dayIndex: 0, sim: null },
  gps: { watchId: null, pending: false, position: null, follow: false, startedByRun: false, pendingManual: false, heading: null, speed: null, previous: null, trail: [] },
  route: { token: 0, busy: false, plan: null, leg: null, segments: [], hops: new Map(), approx: false, error: false },
  offCount: 0, lastRerouteAt: 0, signature: null,
  map: null, styleReady: false, buildings: false, markers: [], transitMarkers: [], tips: [], hoverPopup: null, userMarker: null, navBearing: null
};
const routeCache = new Map();
let editingStopId = null;
const SHEET = { peek: 160, half: 420, full: 700 };

/* ------------------------------------------------------------------ utilitaires */

function esc(value) {
  return String(value == null ? "" : value).replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
}
const ico = (name, extra) => '<svg class="ico' + (extra ? " " + extra : "") + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
const isDesktop = () => window.matchMedia("(min-width: 900px)").matches;
const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const dayColor = index => cssVar("--day-" + (index % 3)) || "#ed78c5";
const day = () => DAYS[state.dayIndex];
const hasGeo = stop => hasPosition(stop);

/** Horloge de l’application : l’heure réelle, ou l’heure simulée en mode démonstration. */
function now() {
  const sim = state.run.sim;
  return sim ? new Date(sim.base + (Date.now() - sim.realStart) * sim.speed) : new Date();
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
      theme: state.themePref, mode: state.mode, modeV: 2, dayIndex: state.dayIndex,
      zones: state.zonesVisible, autoReroute: state.autoReroute, basemap: state.basemapPref, view: state.viewMode,
      run: state.run.active && !state.run.sim ? { active: true, dayIndex: state.run.dayIndex } : null,
      stops: DAYS.map(d => d.stops.map(s => ({ id: s.id, selected: s.selected, done: !!s.done }))),
      customStops: DAYS.map(d => d.stops.filter(s => s.custom).map(s => ({ ...s })))
    }));
  } catch (error) { /* stockage local facultatif */ }
}

function restoreState() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null"); } catch (error) { saved = null; }
  if (!saved) return null;
  if (["auto", "dark", "light"].includes(saved.theme)) state.themePref = saved.theme;
  if (saved.modeV === 2 && MODE_ORDER.includes(saved.mode)) state.mode = saved.mode; // avant la v2, « à pied » était le défaut : on passe aux transports une fois
  if (Number.isInteger(saved.dayIndex) && saved.dayIndex >= 0 && saved.dayIndex < DAYS.length) state.dayIndex = saved.dayIndex;
  if (typeof saved.zones === "boolean") state.zonesVisible = saved.zones;
  if (BASEMAP_CHOICES.includes(saved.basemap)) state.basemapPref = saved.basemap;
  if (saved.view === "nav" || saved.view === "top") state.viewMode = saved.view;
  if (typeof saved.autoReroute === "boolean") state.autoReroute = saved.autoReroute;
  if (Array.isArray(saved.stops)) {
    DAYS.forEach((d, di) => {
      const savedDay = saved.stops[di] || [];
      d.stops.forEach(s => {
        const found = savedDay.find(x => x && x.id === s.id);
        if (!found) return;
        if (typeof found.selected === "boolean") s.selected = found.selected;
        if (typeof found.done === "boolean") s.done = found.done;
      });
    });
  }
  if (Array.isArray(saved.customStops)) {
    DAYS.forEach((d, di) => {
      (Array.isArray(saved.customStops[di]) ? saved.customStops[di] : []).forEach(s => {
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
  map.addControl(new maplibregl.AttributionControl({ compact: false }), "bottom-right");
  map.on("style.load", onStyleLoad);
  map.on("styleimagemissing", event => addDarkMatterIcon(event.id));
  map.on("error", event => {
    if (!state.styleReady && event && event.error && !event.sourceId && !event.tile) {
      clearTimeout(styleTimer);
      styleTimer = setTimeout(escalateStyle, 300);
    }
  });
  map.on("move", syncCompass);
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

/** Ajoute (ou rajoute après un changement de style) les couches propres à SPANIEL. */
function onStyleLoad() {
  const map = state.map;
  if (!map) return;
  state.styleReady = true;
  clearTimeout(styleTimer);
  const before = firstSymbolId(), dark = state.basemap === "dark";
  const casing = dark ? "#0f1318" : "#ffffff";
  try {
    const target = findBuildingTarget(map.getStyle());
    state.buildings = !!target.has3d || !!target.source;
    if (target.source) map.addLayer(buildingLayerSpec(target, dark ? "dark" : "light"), target.beforeId);
    map.addSource("spaniel-zones", { type: "geojson", data: overlay.zones });
    map.addLayer({ id: "spaniel-zones-fill", type: "fill", source: "spaniel-zones", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.14 } }, before);
    map.addLayer({ id: "spaniel-zones-line", type: "line", source: "spaniel-zones", paint: { "line-color": ["get", "color"], "line-width": 1.8, "line-dasharray": [3, 3], "line-opacity": 0.9 } }, before);
    map.addSource("spaniel-route", { type: "geojson", data: overlay.route });
    map.addLayer({ id: "spaniel-route-casing", type: "line", source: "spaniel-route", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": casing, "line-width": 9, "line-opacity": 0.9 } }, before);
    map.addLayer({ id: "spaniel-route-line", type: "line", source: "spaniel-route", filter: ["!", ["get", "approx"]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": 5, "line-opacity": ["get", "opacity"] } }, before);
    map.addLayer({ id: "spaniel-route-approx", type: "line", source: "spaniel-route", filter: ["get", "approx"], layout: { "line-cap": "butt", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": 4, "line-dasharray": [1, 2], "line-opacity": 0.95 } }, before);
    map.addSource("spaniel-leg", { type: "geojson", data: overlay.leg });
    map.addLayer({ id: "spaniel-leg-casing", type: "line", source: "spaniel-leg", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": casing, "line-width": 11, "line-opacity": 0.95 } }, before);
    map.addLayer({ id: "spaniel-leg-line", type: "line", source: "spaniel-leg", filter: ["!", ["coalesce", ["get", "approx"], false]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["coalesce", ["get", "color"], "#ed78c5"], "line-width": 6.5 } }, before);
    map.addLayer({ id: "spaniel-leg-approx", type: "line", source: "spaniel-leg", filter: ["coalesce", ["get", "approx"], false], layout: { "line-cap": "butt", "line-join": "round" }, paint: { "line-color": ["coalesce", ["get", "color"], "#ed78c5"], "line-width": 5, "line-dasharray": [1, 2] } }, before);
    map.addSource("spaniel-accuracy", { type: "geojson", data: overlay.accuracy });
    map.addLayer({ id: "spaniel-accuracy-fill", type: "fill", source: "spaniel-accuracy", paint: { "fill-color": "#ed78c5", "fill-opacity": 0.14 } }, before);
  } catch (error) {
    console.error("SPANIEL carte :", error);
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

function mapInsets() {
  if (isDesktop()) {
    const left = state.panelCollapsed ? 72 : 408 + 12 + 56;
    return { top: state.run.active ? 210 : 84, right: 72, bottom: 120, left };
  }
  const nowCard = $("#now-card");
  const nowH = nowCard && !nowCard.hidden ? nowCard.offsetHeight + 8 : 0;
  return { top: 70 + nowH + 40, right: 76, bottom: SHEET[state.sheet] + 84, left: 36 };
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
function followCamera({ first = false } = {}) {
  const map = state.map, pos = state.gps.position;
  if (!map || !pos || !state.gps.follow) return;
  const duration = first ? 800 : 900;
  if (state.viewMode === "nav") {
    const raw = currentNavBearing();
    if (raw != null) state.navBearing = smoothBearing(state.navBearing ?? map.getBearing(), raw, first ? 1 : 0.4);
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

function numbering(d) {
  const map = new Map();
  let n = 0;
  d.stops.forEach(s => { if (hasGeo(s)) map.set(s.id, ++n); });
  return map;
}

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
  const d = day(), status = liveStatus(d), nums = numbering(d), color = dayColor(state.dayIndex);
  const zones = [];
  d.stops.filter(hasGeo).forEach(s => {
    const flag = stopFlag(s, status);
    const classes = ["pin", s.kind === "zone" ? "is-zone" : "", flag ? "is-" + flag : "", !s.selected ? "is-off" : "", state.selectedId === s.id ? "is-selected" : ""].join(" ");
    const inner = flag === "done" ? ico("check") : "<b>" + nums.get(s.id) + "</b>";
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
      const tip = new maplibregl.Popup({ closeButton: false, closeOnClick: false, closeOnMove: false, offset: [0, -42], className: "pin-tip", anchor: "bottom" }).setLngLat([s.lon, s.lat]).setText(s.title).addTo(state.map);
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
  const opacity = live ? 0.85 : 0.95;
  const pieces = (seg, base) => {
    const hops = seg.transit ? seg.transit.hops : null;
    if (!hops) return [{ type: "Feature", properties: { ...base, approx: !!seg.approx }, geometry: { type: "LineString", coordinates: seg.coords.map(lonLat) } }];
    const walks = [], rides = [];
    hops.forEach(h => {
      if (!h.it) { if (h.coords.length > 1) walks.push({ type: "Feature", properties: { ...base, approx: true }, geometry: { type: "LineString", coordinates: h.coords.map(lonLat) } }); return; }
      h.it.legs.forEach(l => {
        const feature = { type: "Feature", properties: { ...base, color: l.kind === "walk" ? base.color : mapLineColor(l.color, state.basemap === "dark"), approx: l.kind === "walk" }, geometry: { type: "LineString", coordinates: l.coords.map(lonLat) } };
        (l.kind === "walk" ? walks : rides).push(feature);
      });
    });
    return [...walks, ...rides];
  };
  const routeFeatures = state.route.segments.filter(seg => seg.coords.length > 1).flatMap(seg => pieces(seg, { color, opacity }));
  setOverlay("route", "spaniel-route", { type: "FeatureCollection", features: routeFeatures });
  const leg = state.route.leg, pos = effectivePosition();
  const legFeatures = [];
  if (leg) {
    const coords = pos && !leg.approx ? remainingLine(pos, leg.coords) : leg.coords;
    if (leg.transit) legFeatures.push(...pieces(leg, { color: cssVar("--accent") || "#ed78c5", opacity: 1 }));
    else legFeatures.push({ type: "Feature", properties: { approx: !!leg.approx, color: cssVar("--accent") || "#ed78c5" }, geometry: { type: "LineString", coordinates: coords.map(lonLat) } });
  }
  setOverlay("leg", "spaniel-leg", { type: "FeatureCollection", features: legFeatures });
  renderTransitMarkers();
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
    el.innerHTML = '<i class="me-cone"></i><div class="me"></div>';
    state.userMarker = new maplibregl.Marker({ element: el, rotationAlignment: "map" }).setLngLat([pos.lon, pos.lat]).addTo(state.map);
  }
  state.userMarker.setLngLat([pos.lon, pos.lat]);
  const heading = state.gps.heading;
  const hasHeading = Number.isFinite(heading);
  state.userMarker.getElement().classList.toggle("has-heading", hasHeading);
  if (hasHeading) state.userMarker.setRotation(heading);
  const features = pos.accuracy > 20 ? [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [circlePolygon(pos, pos.accuracy)] } }] : [];
  setOverlay("accuracy", "spaniel-accuracy", { type: "FeatureCollection", features });
}

/* --------------------------------------------------------------------- itinéraire */

/* ---- transports en commun (Transitous : métro, RER, bus, tram… d’Île-de-France Mobilités) */

const transitCache = new Map();
let transitActive = 0;
const transitWaiters = [];
/** Au plus trois requêtes en même temps : le service public est gratuit, on le ménage. */
async function withTransitSlot(task) {
  if (transitActive >= 3) await new Promise(resolve => transitWaiters.push(resolve));
  transitActive++;
  try { return await task(); } finally { transitActive--; const next = transitWaiters.shift(); if (next) next(); }
}

/** Heure de départ d’un trajet : fin prévue de l’étape de départ (jamais dans le passé le jour même). */
function hopDeparture(dayObj, fromId) {
  const w = fromId ? computeWindows(dayObj.stops).get(fromId) : null;
  const current = now().getTime();
  if (!w) return current;
  const planned = parisInstant(dayObj.date, w.end);
  return isLiveDay(dayObj) ? Math.max(planned, current) : planned;
}

async function transitHop(from, to, departMs, { cache = true } = {}) {
  if (haversine(from, to) < 18) return { it: null, approx: false, coords: [[from.lat, from.lon]], distance: 0, duration: 0, departMs };
  const key = transitCacheKey(from, to, departMs);
  if (cache && transitCache.has(key)) return transitCache.get(key);
  try {
    const signal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(15000) : undefined;
    const response = await withTransitSlot(() => fetch(transitUrl(from, to, departMs), { signal }));
    if (!response.ok) throw new Error("transports_" + response.status);
    const it = pickItinerary(await response.json(), departMs);
    if (!it) throw new Error("aucun_trajet");
    const hop = { it, approx: false, coords: it.coords, distance: it.distance, duration: it.duration, departMs };
    if (cache) transitCache.set(key, hop);
    return hop;
  } catch (error) {
    return { ...estimateTransit([from, to]), it: null, departMs };
  }
}

/** Un trajet = une série de « hops » (étape → étape), chacun calculé avec les horaires réels. */
async function fetchTransitRoute(points, { cache = true } = {}) {
  const d = day(), pairs = [];
  for (let i = 1; i < points.length; i++) pairs.push([points[i - 1], points[i]]);
  const hops = await Promise.all(pairs.map(([a, b]) =>
    transitHop(a, b, hopDeparture(d, a.id), { cache }).then(hop => ({ ...hop, fromId: a.id || null, toId: b.id || null }))));
  const coords = [];
  hops.forEach(h => h.coords.forEach(c => { const last = coords[coords.length - 1]; if (!last || last[0] !== c[0] || last[1] !== c[1]) coords.push(c); }));
  return {
    coords, distance: hops.reduce((sum, h) => sum + h.distance, 0), duration: hops.reduce((sum, h) => sum + h.duration, 0),
    approx: hops.some(h => h.approx), transit: { hops }
  };
}

async function fetchRoute(points, { cache = true } = {}) {
  if (state.mode === "transit") return fetchTransitRoute(points, { cache });
  const compact = points.filter((p, i) => i === 0 || haversine(points[i - 1], p) > 18);
  if (compact.length < 2) return { coords: points.map(p => [p.lat, p.lon]), distance: 0, duration: 0, approx: false };
  const key = routeCacheKey(state.mode, compact);
  if (cache && routeCache.has(key)) return routeCache.get(key);
  const coordinates = compact.map(p => p.lon.toFixed(6) + "," + p.lat.toFixed(6)).join(";");
  const url = ROUTERS[state.mode] + coordinates + "?overview=full&geometries=geojson&steps=false&alternatives=" + (compact.length === 2 ? "true" : "false");
  try {
    const signal = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(11000) : undefined;
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error("routage_" + response.status);
    const data = await response.json();
    if (!data || data.code !== "Ok" || !Array.isArray(data.routes)) throw new Error("aucun_trajet");
    const best = pickShortestRoute(data.routes, state.mode);
    if (!best || !best.geometry || !Array.isArray(best.geometry.coordinates)) throw new Error("aucun_trajet");
    const result = { coords: best.geometry.coordinates.map(c => [c[1], c[0]]), distance: best.distance, duration: best.duration, approx: false };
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
  const plan = planRoute(d.stops, { live, nowMin: nowMin(), position, withLeg: reason === "manual", transit: state.mode === "transit" });
  state.route.busy = true;
  setRecalcBusy(true);
  renderRouteChip();
  let leg = null, segments = [];
  try {
    const jobs = [plan.leg ? fetchRoute([plan.leg.from, plan.leg.to], { cache: false }) : Promise.resolve(null)];
    plan.segments.filter(seg => seg.length > 1).forEach(seg => jobs.push(fetchRoute(seg)));
    const results = await Promise.all(jobs);
    leg = results[0];
    segments = results.slice(1);
  } catch (error) { /* fetchRoute ne rejette pas ; garde-fou */ }
  if (token !== state.route.token) return; // un calcul plus récent a pris le relais
  state.route.plan = plan;
  state.route.leg = leg ? { ...leg, toId: plan.leg.to.id, toTitle: (d.stops.find(s => s.id === plan.leg.to.id) || {}).title || "" } : null;
  state.route.segments = segments;
  state.route.hops = new Map();
  segments.forEach(seg => ((seg.transit && seg.transit.hops) || []).forEach(h => { if (h.toId) state.route.hops.set(h.toId, h); }));
  state.route.approx = !!(leg && leg.approx) || segments.some(s => s.approx);
  state.route.busy = false;
  state.offCount = 0;
  hideOffroute();
  setRecalcBusy(false);
  const hopSig = state.mode + "|" + [...state.route.hops].map(([id, h]) => id + ":" + (h.it ? h.it.start : h.approx ? "~" : "-")).join(",");
  if (hopSig !== state.route.hopSig) { state.route.hopSig = hopSig; renderList(); }
  drawRoute();
  renderRouteChip();
  renderNow();
  if (reason === "manual") {
    const fromHere = !!state.route.leg;
    showToast(state.route.approx ? "Trajet recalculé (estimation : le service d’itinéraire ne répond pas)."
      : state.mode === "transit" ? (fromHere ? "Meilleur trajet en transports recalculé depuis ta position." : "Trajets en transports recalculés.")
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
  if (busy && !segments.length && !leg) { main.textContent = "Calcul du trajet…"; sub.textContent = state.mode === "transit" ? "Horaires des transports en commun" : "Chemin le plus court " + MODE_LABEL[state.mode]; return; }
  const pos = effectivePosition();
  if (leg) {
    const along = pos && !leg.approx ? projectOnLine(pos, leg.coords).remaining : leg.distance;
    const distance = Math.min(leg.distance, along);
    const seconds = leg.distance ? leg.duration * (distance / leg.distance) : 0;
    if (pos && haversine(pos, plan.leg.to) <= ARRIVAL_RADIUS_M) { main.textContent = "Tu es arrivé"; sub.textContent = leg.toTitle; return; }
    const hop = leg.transit && leg.transit.hops[0];
    if (hop && hop.it && !leg.approx) {
      main.textContent = formatDuration(hop.it.duration) + (hop.it.walkOnly ? " à pied" : " · départ " + parisClock(hop.it.start));
      sub.textContent = "Vers " + leg.toTitle + (hop.it.walkOnly ? "" : " · " + hopSummary(hop));
      return;
    }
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
  if (state.mode === "transit" && !approx) {
    const lines = [...new Set(segments.flatMap(seg => ((seg.transit && seg.transit.hops) || []).flatMap(h => (h.it ? h.it.legs.filter(l => l.kind !== "walk").map(l => l.label) : []))))];
    main.textContent = formatDuration(seconds) + " de trajet · " + formatDistance(distance);
    sub.textContent = stopsCount + " étape" + (stopsCount > 1 ? "s" : "") + (lines.length ? " · " + lines.slice(0, 4).join(", ") + (lines.length > 4 ? "…" : "") : " · à pied");
    return;
  }
  main.textContent = formatDistance(distance) + " · " + formatDuration(seconds);
  sub.textContent = approx ? "Estimation indicative · service d’itinéraire indisponible" : stopsCount + " étape" + (stopsCount > 1 ? "s" : "") + " · " + MODE_LABEL[state.mode];
}

/* ---- affichage des trajets en transports en commun */

/** « Métro 2 à Couronnes · 10:09 · 1 correspondance · 27 min » */
function hopSummary(hop) {
  if (!hop || !hop.it) return "";
  const it = hop.it;
  if (it.walkOnly) return formatDuration(it.duration) + " à pied";
  const ride = it.legs.find(l => l.kind !== "walk");
  return [ride.label + (ride.from.name ? " à " + ride.from.name : "") + " · " + parisClock(ride.start),
    it.transfers ? it.transfers + " correspondance" + (it.transfers > 1 ? "s" : "") : "", formatDuration(it.duration)].filter(Boolean).join(" · ");
}

function pillHtml(c) {
  return '<span class="tr-pill k-' + esc(c.kind) + '" style="--lc:' + esc(c.color) + ";--lt:" + esc(c.textColor) + '" title="' + esc(c.label || "") + '">' + esc(c.text) + "</span>";
}

function transitChipsHtml(hop) {
  if (!hop || !hop.it) return "";
  return '<span class="tr-chips">' + itineraryChips(hop.it).map(c => (c.kind === "walk" ? '<span class="tr-chip">' + ico("walk") + esc(c.text) + "</span>" : pillHtml(c))).join('<i class="tr-sep" aria-hidden="true">›</i>') + "</span>";
}

/** Détail d’un trajet : à pied, ligne + direction, arrêts de montée et de descente, perturbations. */
function transitStepsHtml(hop, toTitle) {
  return '<ol class="tr-steps">' + hop.it.legs.map(l => {
    if (l.kind === "walk") {
      return '<li class="tr-step"><span class="tr-dot walk">' + ico("walk") + "</span><div><strong>À pied · " + esc(formatDuration(l.duration)) + "</strong><small>" +
        esc(formatDistance(l.distance) + " jusqu’à " + (l.to.name || toTitle || "l’étape")) + "</small></div></li>";
    }
    const stops = l.stopCount > 1 ? l.stopCount + " arrêts" : "1 arrêt";
    return '<li class="tr-step"><span class="tr-dot">' + pillHtml({ kind: l.kind, text: l.line || "•", color: l.color, textColor: l.textColor, label: l.label }) + "</span><div><strong>" +
      esc(l.label + (l.headsign ? " → " + l.headsign : "")) + "</strong><small>" +
      esc((l.from.name || "") + " " + parisClock(l.start) + " → " + (l.to.name || "") + " " + parisClock(l.end) + " · " + stops + (l.realTime ? " · temps réel" : "")) + "</small>" +
      l.alerts.map(a => '<small class="tr-alert">' + ico("alert") + esc(a) + "</small>").join("") + "</div></li>";
  }).join("") + "</ol>";
}

function hopFor(stopId) {
  const leg = state.route.leg;
  if (leg && leg.toId === stopId && leg.transit && leg.transit.hops[0] && leg.transit.hops[0].it) return leg.transit.hops[0];
  return state.route.hops.get(stopId) || null;
}

/** Repères sur la carte : pastille de la ligne à la montée, petit point à la descente. */
function renderTransitMarkers() {
  state.transitMarkers.forEach(m => m.remove());
  state.transitMarkers = [];
  if (!state.map || state.mode !== "transit") return;
  const hops = [...state.route.segments.flatMap(seg => (seg.transit && seg.transit.hops) || []), ...((state.route.leg && state.route.leg.transit && state.route.leg.transit.hops) || [])];
  hops.forEach(h => h.it && h.it.legs.forEach(l => {
    if (l.kind === "walk") return;
    const add = (point, html, label, cls) => {
      if (point.lat == null) return;
      const el = document.createElement("div");
      el.className = "tr-mk " + cls;
      el.innerHTML = html;
      el.title = label;
      el.addEventListener("click", event => { event.stopPropagation(); showToast(label); });
      state.transitMarkers.push(new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([point.lon, point.lat]).addTo(state.map));
    };
    add(l.from, pillHtml({ kind: l.kind, text: l.line || "•", color: l.color, textColor: l.textColor, label: l.label }), l.label + " · " + (l.from.name || "montée") + " · " + parisClock(l.start), "is-board");
    add(l.to, '<i style="--lc:' + esc(l.color) + '"></i>', "Descendre à " + (l.to.name || "l’arrêt") + " · " + parisClock(l.end), "is-alight");
  }));
}

/* ------------------------------------------------------------------ « maintenant » */

function travelInfo(stop) {
  const leg = state.route.leg;
  if (!leg || leg.toId !== stop.id) return "";
  const hop = leg.transit && leg.transit.hops[0];
  if (hop && hop.it && !leg.approx) return hopSummary(hop);
  const pos = effectivePosition();
  const distance = pos && !leg.approx ? Math.min(leg.distance, projectOnLine(pos, leg.coords).remaining) : leg.distance;
  const seconds = leg.distance ? leg.duration * (distance / leg.distance) : 0;
  return formatDistance(distance) + " · " + formatDuration(seconds) + " " + MODE_LABEL[state.mode];
}

function nowStopLine(stop, withTravel) {
  const w = (getDayStatus(DAYS[state.run.dayIndex].stops, nowMin()).windows || new Map()).get(stop.id);
  const when = w ? formatClock(w.start) + (w.explicitEnd ? " – " + formatClock(w.end) : "") : "";
  const travel = withTravel ? travelInfo(stop) : "";
  return [when, travel].filter(Boolean).join(" · ");
}

function renderNow() {
  const host = $("#now-card");
  document.body.classList.toggle("has-now", state.run.active);
  if (!state.run.active) { host.hidden = true; host.innerHTML = ""; return; }
  const rd = DAYS[state.run.dayIndex], status = getDayStatus(rd.stops, nowMin()), color = dayColor(state.run.dayIndex);
  const { phase, current, next } = status;
  const focusTarget = [current, next].find(s => s && hasGeo(s));
  const sim = state.run.sim;
  let badge, when = "", title, place = "", note = "", progress = "", nextBlock = "", actions = "", transitRow = "";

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
        esc([next.place, travel].filter(Boolean).join(" · ")) + "</small>" + transitChipsHtml(hopFor(next.id)) + "</div>";
    } else nextBlock = '<div class="now-next now-more"><span class="now-badge">Ensuite</span><strong>Dernière étape de la journée</strong></div>';
  } else if (phase === "between" || phase === "before") {
    const travel = travelInfo(next);
    if (travel) place = [place, travel].filter(Boolean).join(" · ");
    transitRow = transitChipsHtml(hopFor(next.id));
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
    '<button class="icon-btn small now-toggle" type="button" data-act="now-compact" aria-label="' + (state.nowCompact ? "Développer" : "Réduire") + '">' + ico(state.nowCompact ? "chev-down" : "chev-up") + "</button>" +
    '<button class="icon-btn small" type="button" data-act="end-day" aria-label="Terminer la journée" title="Terminer la journée">' + ico("x") + "</button></div>" +
    "<h2>" + esc(title) + "</h2>" + (place ? '<p class="now-place">' + esc(place) + "</p>" : "") + transitRow +
    progress + (note && phase !== "after" ? '<p class="now-note now-more">' + esc(note) + "</p>" : "") + nextBlock +
    (actions ? '<div class="now-actions now-more">' + actions + "</div>" : "") + simRow;
}

function updateNowProgress() {
  const bar = $("#now-card .progress i");
  if (!bar || !state.run.active) return;
  const status = getDayStatus(DAYS[state.run.dayIndex].stops, nowMin());
  if (status.phase === "during") bar.style.width = Math.round(status.progress * 100) + "%";
}

/** Appelé régulièrement : détecte un changement d’étape et met à jour ce qui en dépend. */
function tick() {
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

function startDay() {
  if (state.run.active) { endDay(); return; }
  const realIndex = DAYS.findIndex(d => d.date === isoDate(new Date()));
  if (realIndex >= 0) { beginRun(realIndex, null); return; }
  openSimDialog();
}

function beginRun(index, sim) {
  state.run = { active: true, dayIndex: index, sim };
  state.signature = null;
  document.body.classList.add("is-live");
  if (state.dayIndex !== index) { state.dayIndex = index; state.selectedId = null; }
  if (!sim) startGps({ fromRun: true, follow: state.viewMode === "nav" });
  saveState();
  renderAll();
  tick();
  scheduleRoute(0);
  const status = getDayStatus(DAYS[index].stops, nowMin());
  const target = [status.current, status.next].find(s => s && hasGeo(s));
  if (state.viewMode === "nav") setViewMode("nav");
  else if (target) focusOn(target.lat, target.lon, 15.5); else fitDay();
  if (state.sheet !== "peek" && !isDesktop()) setSheet("peek");
  showToast(sim ? "Simulation lancée : " + DAYS[index].name + "." : "Bonne journée ! SPANIEL suit ton programme.");
}

function endDay() {
  const wasSim = !!state.run.sim;
  state.run = { active: false, dayIndex: state.run.dayIndex, sim: null };
  state.signature = null;
  document.body.classList.remove("is-live");
  if (state.gps.startedByRun) stopGps();
  saveState();
  renderAll();
  applyPadding();
  scheduleRoute(0);
  showToast(wasSim ? "Simulation terminée." : "Journée terminée. À bientôt !");
}

function openSimDialog() {
  const d = day(), first = d.stops.map(s => parseMinutes(s.start)).filter(v => v != null).sort((a, b) => a - b)[0] ?? 9 * 60;
  $("#sim-text").textContent = "Le programme se déroule du 11 au 13 décembre 2026. Je peux simuler « " + d.name + " » : l’horloge démarre à " + formatClock(first) +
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
  navigator.geolocation.getCurrentPosition(position => {
    state.gps.pending = false;
    onPosition(position, true);
    state.gps.watchId = navigator.geolocation.watchPosition(position2 => onPosition(position2, false), onGpsError, { enableHighAccuracy: true, maximumAge: 2500, timeout: 20000 });
    syncGpsUi();
  }, onGpsError, { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 });
  return true;
}

function stopGps() {
  if (state.gps.watchId != null) navigator.geolocation.clearWatch(state.gps.watchId);
  Object.assign(state.gps, { watchId: null, pending: false, position: null, follow: false, startedByRun: false, pendingManual: false, heading: null, speed: null, previous: null, trail: [] });
  state.navBearing = null;
  state.offCount = 0;
  hideOffroute();
  drawMe();
  syncGpsUi();
  if (isLiveDay(day())) scheduleRoute(0);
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
    if (g.follow) followCamera({ first: true });
    if (g.pendingManual) { g.pendingManual = false; calculateRoute({ reason: "manual" }); }
    else if (isLiveDay(day())) calculateRoute({ reason: "gps" });
    return;
  }
  followCamera();
  if (state.route.leg) drawRoute();
  renderRouteChip();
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
  locate.classList.toggle("is-on", tracking && g.follow);
  locate.setAttribute("aria-pressed", String(tracking && g.follow));
  locate.title = tracking ? (g.follow ? "Position suivie" : "Recentrer sur ma position") : "Ma position";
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

/** Comment y aller : pastilles des lignes sur la fiche, détail pas à pas quand l’étape est dépliée. */
function tripHtml(hop, stop, selected) {
  if (!hop || (!hop.it && !hop.approx)) return ""; // même lieu : rien à parcourir
  if (hop.approx || !hop.it) {
    const from = state.route.plan && hop.fromId ? (day().stops.find(x => x.id === hop.fromId) || null) : null;
    const links = from && hasGeo(from) ? externalTransitLinks(from, stop) : null;
    return '<div class="tr-trip is-approx"><span>' + ico("alert") + "Horaires indisponibles : estimation indicative.</span>" +
      (links && selected ? '<span class="tr-links"><a href="' + esc(links.google) + '" target="_blank" rel="noopener noreferrer">Google Maps</a><a href="' + esc(links.citymapper) + '" target="_blank" rel="noopener noreferrer">Citymapper</a><a href="' + esc(links.trafic) + '" target="_blank" rel="noopener noreferrer">Info trafic</a></span>' : "") + "</div>";
  }
  const it = hop.it;
  return '<div class="tr-trip">' + transitChipsHtml(hop) + '<span class="tr-when">' + esc(it.walkOnly ? formatDuration(it.duration) + " à pied" : parisClock(it.start) + " → " + parisClock(it.end) + " · " + formatDuration(it.duration)) + "</span>" +
    (selected && !it.walkOnly ? transitStepsHtml(hop, stop.title) : "") + "</div>";
}

function stopCardHtml(s, ctx) {
  const { status, nums, d } = ctx, flag = stopFlag(s, status), geo = hasGeo(s), selected = state.selectedId === s.id;
  const w = (status || getDayStatus(d.stops, 0)).windows.get(s.id);
  const cls = ["stop", s.kind === "zone" ? "is-zone" : "", !geo || !s.selected ? "is-off" : "", s.done ? "is-done" : "", flag ? "is-" + flag : "", selected ? "is-selected" : ""].join(" ").replace(/\s+/g, " ");
  const dot = s.done ? ico("check") : geo ? nums.get(s.id) : ico(/métro/i.test(s.category || "") ? "metro" : "clock");
  const time = s.start ? "<strong>" + esc(s.start) + "</strong>" + (s.end ? "<small>" + esc(s.end) + "</small>" : "") : "<strong>—</strong>";
  let badge = "";
  if (flag === "current") badge = '<span class="stop-badge">En cours</span>';
  else if (flag === "next") badge = '<span class="stop-badge soft">Ensuite</span>';
  else if (s.done) badge = '<span class="stop-badge soft">Fait</span>';
  const zone = s.kind === "zone" ? '<span class="stop-badge soft">' + ico("zone") + " Zone · " + (s.radius || 200) + " m</span>" : "";
  const notes = [];
  if (!geo) notes.push("Position non définie · hors tracé");
  else if (!s.selected) notes.push("Hors de la carte et du trajet");
  const hop = state.mode === "transit" && geo && s.selected ? hopFor(s.id) : null;
  if (s.breakBefore && !(state.mode === "transit" && s.breakKind !== "boat" && geo)) notes.push("Transfert non tracé avant cette étape");
  if (state.mode === "transit" && !geo && /métro/i.test(s.category || "")) notes.push("Le trajet détaillé en transports est indiqué à l’étape suivante");
  const act = (name, label, icon, pressed) => '<button class="btn" type="button" data-act="' + name + '" data-id="' + esc(s.id) + '"' + (pressed != null ? ' aria-pressed="' + pressed + '"' : "") + ">" + ico(icon) + label + "</button>";
  const actions = (geo ? act("focus", "Voir sur la carte", "pin") + act("sel", "Sur le trajet", "nav", String(!!s.selected)) : "") +
    act("done", s.done ? "Pas encore fait" : "Fait", "check", String(!!s.done)) +
    (s.custom ? act("edit", "Modifier", "edit") + '<button class="btn danger" type="button" data-act="del" data-id="' + esc(s.id) + '">' + ico("trash") + "Supprimer</button>" : "");
  return '<li class="' + cls + '" data-id="' + esc(s.id) + '" style="--c:' + dayColor(state.dayIndex) + '">' +
    '<div class="stop-time">' + time + '</div><div class="stop-rail"><span class="stop-dot">' + dot + "</span></div>" +
    '<div class="stop-card" role="button" tabindex="0" data-act="select" data-id="' + esc(s.id) + '" aria-expanded="' + selected + '">' +
    '<div class="stop-head"><span class="stop-cat">' + esc(s.category || "Étape") + "</span>" + badge + zone + "</div>" +
    '<h3 class="stop-title">' + esc(s.title) + "</h3>" +
    (s.place ? '<p class="stop-place">' + ico("pin") + "<span>" + esc(s.place) + "</span></p>" : "") +
    (s.note ? '<p class="stop-note">' + esc(s.note) + "</p>" : "") +
    (notes.length ? '<p class="stop-meta">' + esc(notes.join(" · ")) + "</p>" : "") + tripHtml(hop, s, selected) +
    (w && !w.explicitEnd && s.start ? "" : "") +
    '<div class="stop-actions">' + actions + "</div></div></li>";
}

function renderList() {
  const d = day(), status = liveStatus(d), nums = numbering(d);
  const items = d.stops.filter(s => state.filter === "all" || (state.filter === "zone") === (s.kind === "zone"));
  $("#stop-list").innerHTML = items.length ? items.map(s => stopCardHtml(s, { status, nums, d })).join("") : '<li class="empty-list">Aucune étape dans ce filtre.</li>';
  $$("#filter-chips .chip").forEach(chip => { const on = chip.dataset.filter === state.filter; chip.classList.toggle("is-on", on); chip.setAttribute("aria-pressed", String(on)); });
}

function renderDaySwitch() {
  const todayIso = isoDate(now());
  $("#day-switch").innerHTML = DAYS.map((d, i) => {
    const selected = i === state.dayIndex;
    return '<button class="day-tab' + (d.date === todayIso ? " is-today" : "") + '" type="button" role="tab" data-day="' + i + '" aria-selected="' + selected + '" tabindex="' + (selected ? 0 : -1) +
      '" style="--c:' + dayColor(i) + '"><strong>' + esc(d.short.charAt(0) + d.short.slice(1).toLowerCase()) + " " + esc(d.number) + "</strong><small>" + esc(d.theme) + "</small></button>";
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

function calendarHtml(dayIndexes, multi) {
  const hh = multi ? 64 : 58, range = agendaRange(dayIndexes.map(i => DAYS[i].stops)), hours = range.to - range.from;
  const todayIso = isoDate(now()), nm = nowMin();
  const head = multi ? '<div class="cal-days" style="grid-template-columns:44px repeat(' + dayIndexes.length + ',minmax(0,1fr))"><span></span>' + dayIndexes.map(i => {
    const d = DAYS[i];
    return '<div class="' + (d.date === todayIso ? "is-today" : "") + '"><small>' + esc(d.short) + "</small><b>" + esc(d.number) + "</b></div>";
  }).join("") + "</div>" : "";
  let hoursCol = '<div class="cal-hours">';
  for (let h = range.from; h <= range.to; h++) hoursCol += '<span style="top:' + (h - range.from) * hh + 'px">' + (h < 24 ? h + " h" : "") + "</span>";
  hoursCol += "</div>";
  const untimed = [];
  const cols = dayIndexes.map(i => {
    const d = DAYS[i], lay = layoutDayEvents(d.stops), color = dayColor(i), nums = numbering(d), status = isLiveDay(d) ? getDayStatus(d.stops, nm) : null;
    lay.untimed.forEach(s => untimed.push({ s, color }));
    const events = lay.blocks.map(b => {
      const s = b.stop, top = (b.start - range.from * 60) / 60 * hh, height = Math.max(16, (b.end - b.start) / 60 * hh - 2), flag = stopFlag(s, status);
      const cls = ["cal-event", s.kind === "zone" ? "is-zone" : "", !hasGeo(s) || !s.selected ? "is-off" : "", s.done ? "is-done" : "", flag === "current" ? "is-current" : "", state.selectedId === s.id ? "is-selected" : "", height < 34 ? "is-short" : ""].join(" ").replace(/\s+/g, " ");
      const time = formatClock(b.start) + (b.explicitEnd ? " – " + formatClock(b.end) : "");
      return '<button type="button" class="' + cls + '" data-act="agenda-event" data-id="' + esc(s.id) + '" data-day="' + i + '" style="--c:' + color + ";top:" + top + "px;height:" + height + "px;left:calc(" + (b.col / b.cols * 100) + "% + 2px);width:calc(" + (100 / b.cols) + '% - 4px)">' +
        "<strong>" + esc(s.title) + "</strong><small>" + time + "</small>" + (height >= 62 && s.place ? "<small>" + esc(s.place.split(" · ")[0]) + "</small>" : "") + "</button>";
    }).join("");
    const nowLine = d.date === todayIso && nm >= range.from * 60 && nm <= range.to * 60 ? '<div class="cal-now" data-now style="top:' + (nm - range.from * 60) / 60 * hh + 'px"></div>' : "";
    return '<div class="cal-col" data-col="' + i + '" style="height:' + hours * hh + 'px">' + events + nowLine + "</div>";
  }).join("");
  const allday = untimed.length ? '<div class="cal-allday">' + untimed.map(u => '<button type="button" class="cal-chip" data-act="agenda-event" data-id="' + esc(u.s.id) + '" data-day="' + dayIndexes[0] + '" style="--c:' + u.color + '">' + esc(u.s.title) + " · sans horaire</button>").join("") + "</div>" : "";
  return '<div class="cal' + (multi ? " multi" : "") + '" style="--hh:' + hh + "px;--ncols:" + dayIndexes.length + '">' + head + allday +
    '<div class="cal-body" style="--ncols:' + dayIndexes.length + '">' + hoursCol + cols + "</div></div>";
}

function renderAgendaDetail() {
  const host = $("#agenda-detail"), d = day(), s = d.stops.find(x => x.id === state.selectedId);
  if (!s) { host.innerHTML = '<p class="detail-hint" style="color:var(--muted);font-size:13px;padding:2px 4px">Touche une étape de l’agenda pour voir sa description.</p>'; return; }
  const w = getDayStatus(d.stops, 0).windows.get(s.id);
  const time = w ? formatClock(w.start) + (w.explicitEnd ? " – " + formatClock(w.end) : "") : "Sans horaire";
  const geo = hasGeo(s);
  host.innerHTML = '<div class="detail-card" style="--c:' + dayColor(state.dayIndex) + '"><h3>' + esc(s.title) + "</h3><p><strong>" + time + "</strong>" + (s.kind === "zone" ? " · zone de balade (" + (s.radius || 200) + " m)" : "") + "</p>" +
    (s.place ? "<p>" + esc(s.place) + "</p>" : "") + (s.note ? "<p>" + esc(s.note) + "</p>" : "") +
    '<div class="row">' + (geo ? '<button class="btn" type="button" data-act="focus" data-id="' + esc(s.id) + '">' + ico("pin") + "Voir sur la carte</button>" : "") +
    '<button class="btn" type="button" data-act="done" data-id="' + esc(s.id) + '">' + ico("check") + (s.done ? "Pas encore fait" : "Fait") + "</button></div></div>";
}

function renderAgenda() {
  const i = state.dayIndex;
  $("#agenda-title").textContent = DAYS[i].name;
  $("#agenda-prev").disabled = i === 0;
  $("#agenda-next").disabled = i === DAYS.length - 1;
  $("#agenda-day").innerHTML = calendarHtml([i], false);
  renderAgendaDetail();
  if ($("#agenda-dialog").open) $("#agenda-multi-body").innerHTML = calendarHtml(DAYS.map((_, k) => k), true);
}

function placeNowLines() {
  $$(".cal-now").forEach(line => line.remove());
  const nm = nowMin(), todayIso = isoDate(now());
  $$(".cal").forEach(cal => {
    const multi = cal.classList.contains("multi"), hh = multi ? 64 : 58;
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
  if (!state.selectedId) return;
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
  document.documentElement.style.setProperty("--sheet-h", SHEET[name] + "px");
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
  if (note) note.textContent = state.basemapPref === "auto" ? "Auto : " + (state.basemap === "dark" ? "fond sombre en ce moment (la nuit)" : "plan en ce moment (le jour)") + "." : "Fond choisi : " + BASEMAP_LABELS[state.basemapPref].toLowerCase() + ".";
  $("#switch-reroute").checked = state.autoReroute;
  $("#switch-zones").checked = state.zonesVisible;
}

function setMenu(open) {
  const menu = $("#menu"), button = $("#menu-button");
  menu.hidden = !open;
  button.setAttribute("aria-expanded", String(open));
}

function setMode(mode) {
  if (!MODE_ORDER.includes(mode) || mode === state.mode) return;
  state.mode = mode;
  saveState(); syncSettingsUi(); scheduleRoute(0);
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

function exportDayCalendar() {
  const d = day(), entries = d.stops.filter(s => s.start);
  setMenu(false);
  if (!entries.length) { showToast("Aucune étape avec horaire à exporter."); return; }
  const pad = n => String(n).padStart(2, "0");
  const escapeICS = value => String(value || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
  const events = entries.map(s => {
    const begin = d.date.replace(/-/g, "") + "T" + s.start.replace(":", "") + "00";
    let end = s.end;
    if (!end) { const mins = (parseMinutes(s.start) || 0) + 30; end = pad(Math.floor(mins / 60) % 24) + ":" + pad(mins % 60); }
    const finish = d.date.replace(/-/g, "") + "T" + end.replace(":", "") + "00";
    return "BEGIN:VEVENT\r\nUID:" + escapeICS(s.id) + "@spaniel\r\nDTSTAMP:" + stamp + "\r\nDTSTART:" + begin + "\r\nDTEND:" + finish +
      "\r\nSUMMARY:" + escapeICS(s.title) + "\r\nLOCATION:" + escapeICS(s.place) + "\r\nDESCRIPTION:" + escapeICS(s.note) + "\r\nEND:VEVENT";
  }).join("\r\n");
  const blob = new Blob(["BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//SPANIEL//Paris itinerary//FR\r\nCALSCALE:GREGORIAN\r\n" + events + "\r\nEND:VCALENDAR"], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob), link = document.createElement("a");
  link.href = url; link.download = "spaniel-" + d.date + ".ics";
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Journée exportée au format .ics.");
}

/* ----------------------------------------------------------------------- événements */

function onAction(event) {
  const target = event.target.closest("[data-act]");
  if (!target) return false;
  const act = target.dataset.act, id = target.dataset.id;
  if (act === "select") {
    if (event.target.closest(".stop-actions")) return false;
    selectStop(id);
  } else if (act === "focus") focusStop(id);
  else if (act === "sel") toggleStopSelected(id);
  else if (act === "done") toggleDone(id);
  else if (act === "edit") openStopDialog(id);
  else if (act === "del") removeStop(id);
  else if (act === "end-day") endDay();
  else if (act === "sim-speed") toggleSimSpeed();
  else if (act === "now-compact") { state.nowCompact = !state.nowCompact; renderNow(); }
  else if (act === "agenda-event") {
    const dayIndex = Number(target.dataset.day);
    if ($("#agenda-dialog").open) {
      $("#agenda-dialog").close();
      if (dayIndex !== state.dayIndex) selectDay(dayIndex);
      setView("agenda", { scroll: false });
    }
    selectStop(id, { fromAgenda: true });
  } else return false;
  event.preventDefault();
  return true;
}

function bindEvents() {
  ["#panel", "#now-card", "#agenda-dialog"].forEach(sel => $(sel).addEventListener("click", onAction));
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
  $("#agenda-multi").addEventListener("click", () => { $("#agenda-multi-body").innerHTML = calendarHtml(DAYS.map((_, k) => k), true); $("#agenda-dialog").showModal(); });
  $("#agenda-close").addEventListener("click", () => $("#agenda-dialog").close());
  $("#agenda-dialog").addEventListener("click", event => { if (event.target === event.currentTarget) event.currentTarget.close(); });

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
  // Sur mobile, seule l’icône du mode actif est visible : un appui passe au mode suivant (transports → à pied → vélo → voiture).
  $$("#route-dock [data-mode-choice]").forEach(b => b.addEventListener("click", () => {
    if (!isDesktop() && b.dataset.modeChoice === state.mode) setMode(MODE_ORDER[(MODE_ORDER.indexOf(state.mode) + 1) % MODE_ORDER.length]);
    else setMode(b.dataset.modeChoice);
  }));
  $$("[data-theme-choice]").forEach(b => b.addEventListener("click", () => { state.themePref = b.dataset.themeChoice; saveState(); applyTheme(); }));
  $("#switch-gps").addEventListener("change", event => { if (event.target.checked) startGps({ follow: true }); else stopGps(); });
  $("#switch-reroute").addEventListener("change", event => { state.autoReroute = event.target.checked; saveState(); showToast(state.autoReroute ? "Recalcul automatique activé." : "Recalcul automatique désactivé : une alerte te proposera de recalculer."); });
  $("#switch-zones").addEventListener("change", event => { state.zonesVisible = event.target.checked; saveState(); renderMarkers(); });
  $("#export-day").addEventListener("click", exportDayCalendar);

  // Menu
  $("#menu-button").addEventListener("click", event => { event.stopPropagation(); setMenu($("#menu").hidden); });
  document.addEventListener("pointerdown", event => { if (!$("#menu").hidden && !event.target.closest("#menu, #menu-button")) setMenu(false); });
  document.addEventListener("keydown", event => {
    if (event.key !== "Escape") return;
    if (!$("#menu").hidden) { setMenu(false); $("#menu-button").focus(); }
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
    measureSheet();
    if (isDesktop()) document.documentElement.style.removeProperty("--sheet-h"); else setSheet(state.sheet);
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
  const realIndex = DAYS.findIndex(d => d.date === isoDate(new Date()));
  if (realIndex >= 0) state.dayIndex = realIndex;
  state.nowCompact = !isDesktop();
  applyTheme();
  initMap();
  bindEvents();
  bindSheetDrag();
  syncViewUi();
  renderAll();
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!isDesktop()) { measureSheet(); setSheet(state.sheet); } });
  fitDay();
  scheduleRoute(0);
  if (saved && saved.run && saved.run.active && realIndex === saved.run.dayIndex) {
    beginRun(realIndex, null);
    if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "geolocation" }).then(p => { if (p.state === "denied") stopGps(); }).catch(() => {});
  }
  tick();
  if ("serviceWorker" in navigator && location.protocol === "https:") window.addEventListener("load", () => navigator.serviceWorker.register("./service-worker.js").catch(() => {}), { once: true });
  window.SPANIEL = { days: DAYS, state, startDay, recalculate: manualRecalc, locate: () => startGps({ follow: true }), selectDay, setViewMode, setBasemap: setBasemapPref };
}

boot();
