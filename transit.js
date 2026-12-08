/* =========================================================================
   Transports en commun de Paris (métro, RER, bus, tram, funiculaire…) pour SPANIEL.
   Source : Transitous (MOTIS), qui agrège les horaires publiés par Île-de-France Mobilités.
   Fonctions pures — aucun accès au DOM ni au réseau — donc testables sous Node.
   ========================================================================= */

import { haversine } from "./logic.js";

export const TRANSIT_API = "https://api.transitous.org/api/v5/plan";
export const TRANSIT_TZ = "Europe/Paris";
/** Marge acceptée en faveur de la marche : si elle n’est pas plus lente de plus de 3 min, on marche. */
export const WALK_SLACK_S = 180;

/* ------------------------------------------------------------------ temps */

/** Décalage (ms) de Paris par rapport à UTC à l’instant donné (heure d’hiver / d’été). */
function parisOffsetMs(instantMs) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: TRANSIT_TZ, hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit"
  }).formatToParts(new Date(instantMs));
  const get = type => Number(parts.find(p => p.type === type).value);
  return Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second")) - Math.floor(instantMs / 1000) * 1000;
}

/** Instant (ms UTC) correspondant à « date locale parisienne + minutes depuis minuit ». */
export function parisInstant(dateStr, minutes) {
  const [y, m, d] = dateStr.split("-").map(Number);
  const wall = Date.UTC(y, m - 1, d, 0, 0, 0) + Math.round(minutes) * 60000;
  let instant = wall - parisOffsetMs(wall);
  instant = wall - parisOffsetMs(instant); // second passage : proche d’un changement d’heure
  return instant;
}

/** Heure affichée « 09:05 » à Paris. */
export function parisClock(ms) {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: TRANSIT_TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(ms));
}

/* ----------------------------------------------------------------- requête */

export function transitUrl(from, to, atMs, { itineraries = 3 } = {}) {
  const place = p => p.lat.toFixed(6) + "," + p.lon.toFixed(6);
  const q = new URLSearchParams({
    fromPlace: place(from), toPlace: place(to),
    time: new Date(Math.floor(atMs / 60000) * 60000).toISOString().replace(".000Z", "Z"),
    numItineraries: String(itineraries)
  });
  return TRANSIT_API + "?" + q.toString().replace(/%2C/g, ",");
}

/** Cache : mêmes points, même créneau de 10 minutes. */
export function transitCacheKey(from, to, atMs) {
  return [from, to].map(p => p.lat.toFixed(5) + "," + p.lon.toFixed(5)).join(">") + "@" + Math.floor(atMs / 600000);
}

/* ---------------------------------------------------------------- géométrie */

/** Décode une polyligne encodée (Google / MOTIS) → [[lat, lon], …]. */
export function decodePolyline(encoded, precision = 6) {
  const factor = Math.pow(10, precision), coords = [];
  let index = 0, lat = 0, lon = 0;
  const next = () => {
    let result = 0, shift = 0, byte;
    do {
      if (index >= encoded.length) throw new Error("polyligne tronquée");
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return result & 1 ? ~(result >> 1) : result >> 1;
  };
  while (index < encoded.length) {
    lat += next(); lon += next();
    coords.push([lat / factor, lon / factor]);
  }
  return coords;
}

function pathLength(coords) {
  let sum = 0;
  for (let i = 1; i < coords.length; i++) sum += haversine({ lat: coords[i - 1][0], lon: coords[i - 1][1] }, { lat: coords[i][0], lon: coords[i][1] });
  return sum;
}

/* ------------------------------------------------------------------- modes */

const KINDS = {
  SUBWAY: "metro", METRO: "metro",
  BUS: "bus", COACH: "bus",
  TRAM: "tram",
  REGIONAL_RAIL: "rer", SUBURBAN: "rer",
  RAIL: "train", HIGHSPEED_RAIL: "train", LONG_DISTANCE: "train", NIGHT_RAIL: "train", REGIONAL_FAST_RAIL: "train",
  FERRY: "boat",
  FUNICULAR: "cable", CABLE_CAR: "cable", GONDOLA: "cable", AERIAL_LIFT: "cable"
};
const KIND_COLORS = { metro: "#0055c8", bus: "#1f8a4c", tram: "#2f7df0", rer: "#e2231a", train: "#8a8f98", boat: "#2a8fbd", cable: "#9b5cf0", walk: "#8a8f98" };
const KIND_NAMES = { metro: "Métro", bus: "Bus", tram: "Tram", rer: "RER / Transilien", train: "Train", boat: "Bateau", cable: "Funiculaire", walk: "À pied" };
export const TRANSIT_KIND_LABELS = KIND_NAMES;

export function modeKind(mode) {
  if (mode === "WALK") return "walk";
  return KINDS[String(mode || "").toUpperCase()] || "bus";
}

function hexColor(value, fallback) {
  const v = String(value || "").replace(/^#/, "");
  return /^[0-9a-fA-F]{6}$/.test(v) ? "#" + v.toLowerCase() : fallback;
}

/** Noir ou blanc selon la luminance du fond (lisibilité du pictogramme de ligne). */
export function readableTextColor(background) {
  const v = hexColor(background, "#000000").slice(1);
  const [r, g, b] = [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#000000" : "#ffffff";
}

function luminance(hex) {
  const v = hexColor(hex, "#000000").slice(1);
  const [r, g, b] = [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function mix(hex, target, amount) {
  const a = hexColor(hex, "#000000").slice(1), b = target.slice(1);
  return "#" + [0, 2, 4].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - amount) + parseInt(b.slice(i, i + 2), 16) * amount).toString(16).padStart(2, "0")).join("");
}

/** Couleur d’une ligne sur la carte : éclaircie sur fond sombre, assombrie si elle est trop pâle sur fond clair. */
export function mapLineColor(color, darkMap) {
  let c = hexColor(color, "#0055c8");
  for (let i = 0; i < 6 && darkMap && luminance(c) < 0.16; i++) c = mix(c, "#ffffff", 0.18);
  for (let i = 0; i < 6 && !darkMap && luminance(c) > 0.5; i++) c = mix(c, "#000000", 0.14);
  return c;
}

/** Libellé complet d’une ligne : « Métro 2 », « RER C », « Bus 96 », « Tram T3a ». */
export function lineLabel(kind, line, agency) {
  const short = String(line || "").trim();
  if (kind === "rer") {
    if (/^[A-E]$/i.test(short)) return "RER " + short.toUpperCase();
    return short ? (/^(transilien)$/i.test(agency || "") ? "Transilien " : "") + short : "Train de banlieue";
  }
  if (!short) return KIND_NAMES[kind] || "Transport";
  if (kind === "tram") return /^t/i.test(short) ? "Tram " + short : "Tram T" + short;
  return (KIND_NAMES[kind] || "Ligne") + " " + short;
}

/* ----------------------------------------------------------- itinéraires */

function placeOf(p) {
  const name = p && typeof p.name === "string" && !/^(START|END)$/.test(p.name) ? p.name : "";
  return { name, lat: p && Number.isFinite(p.lat) ? p.lat : null, lon: p && Number.isFinite(p.lon) ? p.lon : null };
}

function legTime(leg, which) {
  const value = leg[which] || leg[which === "startTime" ? "scheduledStartTime" : "scheduledEndTime"];
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function legAlerts(leg) {
  const seen = new Set(), out = [];
  [leg.alerts, leg.from && leg.from.alerts].forEach(list => (list || []).forEach(alert => {
    if (!alert || alert.effect === "ACCESSIBILITY_ISSUE") return; // ascenseurs : hors sujet ici
    const text = String(alert.headerText || "").trim();
    if (text && !seen.has(text)) { seen.add(text); out.push(text); }
  }));
  return out.slice(0, 2);
}

/** Transforme un tronçon de la réponse en objet prêt pour l’affichage. */
export function normalizeLeg(leg) {
  const precision = leg.legGeometry && Number.isFinite(leg.legGeometry.precision) ? leg.legGeometry.precision : 6;
  let coords = [];
  try { coords = leg.legGeometry && leg.legGeometry.points ? decodePolyline(leg.legGeometry.points, precision) : []; } catch (error) { coords = []; }
  const from = placeOf(leg.from), to = placeOf(leg.to);
  const stops = (leg.intermediateStops || []).map(placeOf).filter(p => p.name);
  if (coords.length < 2 && from.lat != null && to.lat != null) {
    // Pas de tracé détaillé : on relie les arrêts dans l’ordre (le métro reste sur sa ligne, en lignes droites).
    coords = [from, ...stops, to].filter(p => p.lat != null).map(p => [p.lat, p.lon]);
  }
  const kind = modeKind(leg.mode);
  const line = kind === "walk" ? "" : String(leg.routeShortName || leg.displayName || "").trim();
  const color = kind === "walk" ? KIND_COLORS.walk : hexColor(leg.routeColor, KIND_COLORS[kind] || KIND_COLORS.bus);
  const start = legTime(leg, "startTime"), end = legTime(leg, "endTime");
  return {
    kind, line, label: kind === "walk" ? KIND_NAMES.walk : lineLabel(kind, line, leg.agencyName),
    color, textColor: kind === "walk" ? "#ffffff" : (leg.routeTextColor ? hexColor(leg.routeTextColor, readableTextColor(color)) : readableTextColor(color)),
    headsign: String(leg.headsign || "").trim(), agency: String(leg.agencyName || "").trim(),
    from, to, start, end,
    duration: Number.isFinite(leg.duration) ? leg.duration : (start != null && end != null ? (end - start) / 1000 : 0),
    distance: Number.isFinite(leg.distance) ? leg.distance : pathLength(coords),
    coords, stops, stopCount: stops.length + 1,
    realTime: !!leg.realTime, cancelled: !!leg.cancelled, alerts: legAlerts(leg)
  };
}

/** Un itinéraire complet : tronçons, horaires, durée, correspondances et tracé continu. */
export function normalizeItinerary(it) {
  const legs = (it.legs || []).map(normalizeLeg).filter(l => l.coords.length >= 2);
  if (!legs.length) return null;
  const start = Date.parse(it.startTime) || legs[0].start, end = Date.parse(it.endTime) || legs[legs.length - 1].end;
  const coords = [];
  legs.forEach(l => l.coords.forEach(c => {
    const last = coords[coords.length - 1];
    if (!last || last[0] !== c[0] || last[1] !== c[1]) coords.push(c);
  }));
  const ride = legs.filter(l => l.kind !== "walk");
  const walk = legs.filter(l => l.kind === "walk");
  return {
    start, end,
    duration: Number.isFinite(it.duration) ? it.duration : Math.max(0, (end - start) / 1000),
    transfers: Number.isFinite(it.transfers) ? it.transfers : Math.max(0, ride.length - 1),
    legs, coords, distance: legs.reduce((sum, l) => sum + l.distance, 0),
    walkSeconds: walk.reduce((sum, l) => sum + l.duration, 0), walkMeters: walk.reduce((sum, l) => sum + l.distance, 0),
    rides: ride.length, walkOnly: ride.length === 0, realTime: ride.some(l => l.realTime)
  };
}

/**
 * Meilleur trajet d’une réponse Transitous, à partir de l’instant `departMs` :
 * l’arrivée la plus tôt (attente comprise), puis le moins de correspondances ; la marche directe
 * l’emporte si elle n’est pas plus lente de plus de trois minutes. Renvoie null si rien n’est exploitable.
 */
export function pickItinerary(response, departMs) {
  const list = ((response && response.itineraries) || []).map(normalizeItinerary).filter(Boolean).filter(it => !it.legs.some(l => l.cancelled));
  const best = list.reduce((a, b) => {
    if (!a) return b;
    if (b.end !== a.end) return b.end < a.end ? b : a;
    return b.transfers < a.transfers ? b : a;
  }, null);
  const direct = ((response && response.direct) || []).map(normalizeItinerary).filter(Boolean).sort((a, b) => a.duration - b.duration)[0] || null;
  if (direct) {
    direct.start = departMs; direct.end = departMs + direct.duration * 1000;
    if (!best || direct.duration <= (best.end - departMs) / 1000 + WALK_SLACK_S) return direct;
  }
  return best;
}

/** Résumé en pastilles : à pied, puis chaque ligne empruntée. */
export function itineraryChips(it) {
  return it.legs.filter(l => l.kind !== "walk" || l.duration >= 120).map(l => (
    l.kind === "walk"
      ? { kind: "walk", text: Math.max(1, Math.round(l.duration / 60)) + " min" }
      : { kind: l.kind, text: l.line || KIND_NAMES[l.kind], label: l.label, color: l.color, textColor: l.textColor }
  ));
}

/** Estimation de secours (service indisponible) : ligne droite, vitesse moyenne d’un trajet en commun. */
export function estimateTransit(points) {
  let distance = 0;
  for (let i = 1; i < points.length; i++) distance += haversine(points[i - 1], points[i]) * 1.3;
  const duration = distance / 3.2 + (distance > 1200 ? 300 : 0);
  return { coords: points.map(p => [p.lat, p.lon]), distance, duration, approx: true, transit: null };
}

/** Liens vers des applications de trajet (si le service intégré ne répond pas). */
export function externalTransitLinks(from, to) {
  const coord = p => p.lat.toFixed(5) + "," + p.lon.toFixed(5);
  return {
    google: "https://www.google.com/maps/dir/?" + new URLSearchParams({ api: "1", origin: coord(from), destination: coord(to), travelmode: "transit" }),
    citymapper: "https://citymapper.com/directions?" + new URLSearchParams({ startcoord: coord(from), endcoord: coord(to) }),
    trafic: "https://www.ratp.fr/aide-contact/questions/preparer-mon-trajet/information-trafic/ou-minformer-cas-perturbation"
  };
}
