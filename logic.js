/*
 * Logique pure de MOSQUITO : aucune dépendance au DOM, à la carte ni au réseau.
 * Tout ce qui décide « où en est-on ? », « quel trajet tracer ? » et « suis-je sorti du parcours ? »
 * vit ici pour pouvoir être testé avec `node --test`.
 */

/** Durée supposée (min) d’une étape sans heure de fin quand rien ne la suit. */
export const DEFAULT_DURATION_MIN = 60;
/** Rayon (m) en dessous duquel on considère être arrivé sur une étape. */
export const ARRIVAL_RADIUS_M = 55;
/** Au-delà de cette distance (m), on ne trace pas de tronçon depuis la position (hors de Paris). */
export const MAX_LEG_M = 40000;

/* ------------------------------------------------------------------ heures */

/** « 09:30 » → 570. Renvoie null si vide ou invalide. */
export function parseMinutes(value) {
  if (typeof value !== "string") return null;
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/** 570 → « 09:30 » (au-delà de 24 h : modulo 24 h). */
export function formatClock(minutes) {
  const total = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");
}

/** 75 → « 1 h 15 » ; 8 → « 8 min » ; 120 → « 2 h ». */
export function formatSpan(minutes) {
  const mins = Math.max(0, Math.round(minutes));
  if (mins < 60) return mins + " min";
  const h = Math.floor(mins / 60), m = mins % 60;
  return h + " h" + (m ? " " + String(m).padStart(2, "0") : "");
}

/** Compte à rebours lisible : « maintenant », « dans 12 min », « dans 1 h 05 ». */
export function formatIn(minutes) {
  if (minutes <= 0.5) return "maintenant";
  return "dans " + formatSpan(Math.ceil(minutes));
}

export function formatDistance(meters) {
  if (!Number.isFinite(meters)) return "—";
  if (meters < 1000) return Math.max(10, Math.round(meters / 10) * 10) + " m";
  return (meters / 1000).toFixed(1).replace(".", ",") + " km";
}

export function formatDuration(seconds) {
  if (!Number.isFinite(seconds)) return "—";
  return formatSpan(seconds / 60);
}

/**
 * Heure murale d’un fuseau (par défaut Paris) sous forme de Date « locale » : ses getters (getHours, getDate…)
 * renvoient l’heure qu’il est dans ce fuseau, quel que soit le fuseau de l’appareil. Le programme est
 * parisien : « en cours », « ensuite » et « aujourd’hui » doivent suivre Paris, pas l’horloge du téléphone.
 */
export const PROGRAM_TZ = "Europe/Paris";
const wallFormats = new Map();
export function wallClockIn(timeZone = PROGRAM_TZ, ms = Date.now()) {
  let fmt = wallFormats.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    wallFormats.set(timeZone, fmt);
  }
  const p = {};
  for (const part of fmt.formatToParts(ms)) p[part.type] = Number(part.value);
  return new Date(p.year, p.month - 1, p.day, p.hour % 24, p.minute, p.second);
}

/** Date locale → « 2026-12-11 ». */
export function isoDate(date) {
  return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0");
}

/** Minutes écoulées depuis minuit (secondes incluses, en fraction). */
export function minutesOfDay(date) {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

/* --------------------------------------------------------------- géométrie */

const EARTH_RADIUS_M = 6371008.8;
const rad = n => n * Math.PI / 180;

export function hasPosition(point) {
  return !!point && Number.isFinite(point.lat) && Number.isFinite(point.lon);
}

export function haversine(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return EARTH_RADIUS_M * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Projette le point sur le segment [a, b] ; renvoie la distance (m) et la position relative t ∈ [0, 1]. */
export function projectOnSegment(p, a, b) {
  const k = Math.cos(rad(p.lat));
  const x = q => rad(q.lon) * k * EARTH_RADIUS_M, y = q => rad(q.lat) * EARTH_RADIUS_M;
  const px = x(p), py = y(p), ax = x(a), ay = y(a), bx = x(b), by = y(b);
  const dx = bx - ax, dy = by - ay, len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
  return { distance: Math.hypot(px - (ax + t * dx), py - (ay + t * dy)), t };
}

/**
 * Position du point par rapport à une ligne [[lat, lon], …] :
 * distance à la ligne, et longueur restante (m) le long de la ligne jusqu’à son extrémité.
 */
export function projectOnLine(point, coords) {
  if (!Array.isArray(coords) || coords.length < 2) return { distance: Infinity, remaining: 0, total: 0, index: 0, t: 0 };
  const pts = coords.map(c => ({ lat: c[0], lon: c[1] }));
  const lengths = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) { const l = haversine(pts[i], pts[i + 1]); lengths.push(l); total += l; }
  let best = { distance: Infinity, index: 0, t: 0 };
  for (let i = 0; i < pts.length - 1; i++) {
    const r = projectOnSegment(point, pts[i], pts[i + 1]);
    if (r.distance < best.distance) best = { distance: r.distance, index: i, t: r.t };
  }
  let remaining = lengths[best.index] * (1 - best.t);
  for (let i = best.index + 1; i < lengths.length; i++) remaining += lengths[i];
  return { distance: best.distance, remaining, total, index: best.index, t: best.t };
}

/** Partie du tracé encore devant soi : la position, puis les points restants. */
export function remainingLine(position, coords) {
  if (!Array.isArray(coords) || coords.length < 2) return coords || [];
  const { index } = projectOnLine(position, coords);
  return [[position.lat, position.lon], ...coords.slice(index + 1)];
}

export function distanceToLine(point, coords) {
  return projectOnLine(point, coords).distance;
}

/* ------------------------------------------------------- étapes et horaires */

const isTimed = s => parseMinutes(s.start) != null;

/**
 * Fenêtre horaire de chaque étape datée : { start, end, explicitEnd }.
 * Sans heure de fin : jusqu’au début de l’étape suivante, sinon DEFAULT_DURATION_MIN.
 * @returns {Map<string, {start:number, end:number, explicitEnd:boolean}>}
 */
export function computeWindows(stops) {
  const timed = stops.filter(isTimed).map(s => ({ s, start: parseMinutes(s.start) }));
  const windows = new Map();
  timed.forEach((item, i) => {
    const declared = parseMinutes(item.s.end);
    let end, explicitEnd = false;
    if (declared != null && declared > item.start) { end = declared; explicitEnd = true; }
    else {
      const next = timed.slice(i + 1).find(n => n.start > item.start);
      end = next ? next.start : item.start + DEFAULT_DURATION_MIN;
    }
    windows.set(item.s.id, { start: item.start, end, explicitEnd });
  });
  return windows;
}

/**
 * Où en est la journée à l’heure `nowMin` ?
 * phase : "empty" (aucune étape datée) · "before" · "during" · "between" · "after".
 * Les étapes marquées « fait » sont ignorées pour « en cours » et « ensuite ».
 */
export function getDayStatus(stops, nowMin) {
  const windows = computeWindows(stops);
  const timed = stops.filter(s => windows.has(s.id));
  if (!timed.length) return { phase: "empty", current: null, next: null, windows, progress: 0, minutesToEnd: null, minutesToNext: null, total: 0, doneCount: 0 };
  const open = timed.filter(s => !s.done);
  let current = null;
  open.forEach(s => {
    const w = windows.get(s.id);
    if (w.start <= nowMin && nowMin < w.end && (!current || w.start >= windows.get(current.id).start)) current = s;
  });
  const next = open.find(s => s !== current && windows.get(s.id).start > nowMin) || null;
  const firstStart = Math.min(...timed.map(s => windows.get(s.id).start));
  let phase;
  if (current) phase = "during";
  else if (nowMin < firstStart) phase = "before";
  else if (next) phase = "between";
  else phase = "after";
  const cw = current && windows.get(current.id), nw = next && windows.get(next.id);
  return {
    phase, current, next, windows,
    progress: cw ? Math.max(0, Math.min(1, (nowMin - cw.start) / (cw.end - cw.start))) : 0,
    minutesToEnd: cw ? cw.end - nowMin : null,
    minutesToNext: nw ? nw.start - nowMin : null,
    total: timed.length,
    doneCount: timed.filter(s => s.done).length
  };
}

/* ---------------------------------------------------------------- agenda */

/**
 * Disposition « Google Agenda » d’une journée : blocs horaires avec colonnes pour les chevauchements.
 * @returns {{blocks: Array<{stop:object,start:number,end:number,explicitEnd:boolean,col:number,cols:number}>, untimed: object[]}}
 */
export function layoutDayEvents(stops, { minSpan = 0 } = {}) {
  const windows = computeWindows(stops);
  // `minSpan` (min) : durée minimale occupée à l’écran. Une étape plus courte (5 min, par exemple)
  // est affichée plus haute que sa durée : on la traite comme si elle durait `minSpan` pour la mettre
  // à côté de ses voisines au lieu de la superposer.
  const items = stops.filter(s => windows.has(s.id)).map(s => ({ stop: s, ...windows.get(s.id), col: 0, cols: 1 }))
    .map(item => ({ ...item, shownEnd: Math.max(item.end, item.start + minSpan) }))
    .sort((a, b) => a.start - b.start || a.shownEnd - b.shownEnd);
  let cluster = [], clusterEnd = -1;
  const flush = () => {
    if (!cluster.length) return;
    const colEnds = [];
    cluster.forEach(item => {
      let col = colEnds.findIndex(end => end <= item.start);
      if (col < 0) { col = colEnds.length; colEnds.push(item.shownEnd); } else colEnds[col] = item.shownEnd;
      item.col = col;
    });
    cluster.forEach(item => { item.cols = colEnds.length; });
    cluster = []; clusterEnd = -1;
  };
  items.forEach(item => {
    if (cluster.length && item.start >= clusterEnd) flush();
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.shownEnd);
  });
  flush();
  return { blocks: items, untimed: stops.filter(s => !windows.has(s.id)) };
}

/** Plage horaire (en heures entières) à afficher pour une ou plusieurs journées. */
export function agendaRange(daysOfStops) {
  let lo = Infinity, hi = -Infinity;
  daysOfStops.forEach(stops => layoutDayEvents(stops).blocks.forEach(b => { lo = Math.min(lo, b.start); hi = Math.max(hi, b.end); }));
  if (!Number.isFinite(lo)) return { from: 8, to: 20 };
  return { from: Math.max(0, Math.floor(lo / 60)), to: Math.min(24, Math.ceil(hi / 60)) };
}

/* -------------------------------------------------------------- itinéraire */

/** Découpe une suite d’étapes en tronçons continus (une rupture = transfert non tracé). */
export function splitSegments(stops) {
  const result = [];
  let current = [];
  stops.forEach(s => {
    if (s.breakBefore && current.length) { result.push(current); current = []; }
    current.push(s);
  });
  if (current.length) result.push(current);
  return result;
}

/**
 * Plan du trajet à calculer.
 *  - Aperçu (hors journée en cours) : toutes les étapes retenues, tronçon par tronçon.
 *  - Journée en cours (`live`) : seulement ce qui reste à faire ; si la position est connue, un
 *    « tronçon actif » position → prochaine cible est ajouté (sauf si la cible suit un transfert
 *    non tracé, par exemple un trajet en métro).
 *  - `withLeg` : demande explicite (bouton « Recalculer ») d’un tronçon actif même hors journée en
 *    cours, par exemple pour voir comment rejoindre la première étape depuis ici.
 *  - Aucun tronçon actif si la position est à plus de `maxLegM` de la cible (on n’est pas à Paris).
 *
 * @returns {{segments: Array<Array<{id:string,lat:number,lon:number}>>, leg: null|{from:{lat:number,lon:number},to:{id:string,lat:number,lon:number}}, target: object|null, remaining: object[]}}
 */
export function planRoute(stops, { live = false, nowMin = null, position = null, withLeg = false, maxLegM = MAX_LEG_M } = {}) {
  const windows = computeWindows(stops);
  let list = stops.filter(s => s.selected && !s.done && hasPosition(s));
  if (live && nowMin != null) {
    list = list.filter(s => { const w = windows.get(s.id); return !w || w.end > nowMin; });
    if (hasPosition(position) && list.length > 1) {
      const first = list[0], w = windows.get(first.id);
      const radius = Math.max(ARRIVAL_RADIUS_M, first.kind === "zone" ? (first.radius || 0) : 0);
      // Déjà sur place : l’étape en cours n’est plus une cible, on prépare la suivante.
      if (w && w.start <= nowMin && nowMin < w.end && haversine(position, first) <= radius) list = list.slice(1);
    }
  }
  const point = s => ({ id: s.id, lat: s.lat, lon: s.lon });
  const target = list[0] || null;
  const wantLeg = (live || withLeg) && hasPosition(position) && target && !target.breakBefore;
  const leg = wantLeg && haversine(position, target) <= maxLegM
    ? { from: { lat: position.lat, lon: position.lon }, to: point(target) }
    : null;
  return { segments: splitSegments(list).map(seg => seg.map(point)), leg, target, remaining: list };
}

/** Choisit le trajet le plus court (distance) à pied/vélo, le plus rapide en voiture. */
export function pickShortestRoute(routes, mode) {
  const list = (routes || []).filter(r => r && Number.isFinite(r.distance) && Number.isFinite(r.duration));
  if (!list.length) return null;
  const key = mode === "car" ? (r => [r.duration, r.distance]) : (r => [r.distance, r.duration]);
  return list.reduce((best, r) => {
    const a = key(r), b = key(best);
    return a[0] < b[0] || (a[0] === b[0] && a[1] < b[1]) ? r : best;
  });
}

/** Estimation de secours quand le service d’itinéraire est indisponible. */
export const SPEED_MS = { walk: 1.25, bike: 4.2, car: 8.5 };
/** Une route est en moyenne ~28 % plus longue que la ligne droite. */
export const DETOUR = 1.28;

export function estimateRoute(points, mode) {
  let distance = 0;
  for (let i = 1; i < points.length; i++) distance += haversine(points[i - 1], points[i]) * DETOUR;
  const speed = SPEED_MS[mode] || SPEED_MS.car;
  return { coords: points.map(p => [p.lat, p.lon]), distance, duration: distance / speed, approx: true };
}

/**
 * Transitions du programme où le trajet estimé ne tient pas dans la marge prévue : étape précédente
 * (localisée, retenue, sans transfert non tracé entre les deux) → étape. Estimation à vol d’oiseau
 * (× DETOUR), rayon des zones de balade déduit ; on ne signale qu’un retard d’au moins `margin` min.
 * @returns {Map<string, {minutes:number, slack:number, from:string}>}
 */
export function tightLegs(stops, mode = "walk", margin = 10) {
  const windows = computeWindows(stops), result = new Map();
  const speed = SPEED_MS[mode] || SPEED_MS.walk;
  let prev = null;
  for (const s of stops) {
    if (!(s.selected && hasPosition(s) && windows.has(s.id))) continue;
    if (prev && !s.breakBefore) {
      const edge = p => (p.kind === "zone" ? p.radius || 0 : 0);
      const meters = Math.max(0, haversine(prev, s) * DETOUR - edge(prev) - edge(s));
      const minutes = Math.round(meters / speed / 60);
      const slack = Math.max(0, windows.get(s.id).start - windows.get(prev.id).end);
      if (minutes >= slack + margin) result.set(s.id, { minutes, slack, from: prev.id });
    }
    prev = s;
  }
  return result;
}

/** Clé de cache d’un trajet (mode + coordonnées arrondies à ~1 m). */
export function routeCacheKey(mode, points) {
  return mode + "|" + points.map(p => p.lat.toFixed(5) + "," + p.lon.toFixed(5)).join(";");
}

/* ------------------------------------------------------ sortie de parcours */

const TOLERANCE_M = { walk: 60, bike: 90, car: 140 };
export const MAX_RELIABLE_ACCURACY_M = 150;

/**
 * Le point est-il trop loin du tracé ?
 * La tolérance s’adapte à l’imprécision du GPS ; on ne juge pas si la précision est trop mauvaise
 * ou si l’on se trouve dans une zone de balade prévue.
 */
export function checkOffRoute(position, coords, { mode = "walk", insideZone = false } = {}) {
  const accuracy = Number.isFinite(position.accuracy) ? position.accuracy : 0;
  const { distance } = projectOnLine(position, coords);
  const tolerance = Math.min(250, Math.max(TOLERANCE_M[mode] || TOLERANCE_M.walk, accuracy * 1.5));
  const reliable = accuracy <= MAX_RELIABLE_ACCURACY_M && Number.isFinite(distance);
  return { off: reliable && !insideZone && distance > tolerance, distance, tolerance, reliable };
}

/** Zone de balade prévue (non terminée) contenant la position, ou null. */
export function zoneContaining(stops, position) {
  if (!hasPosition(position)) return null;
  return stops.find(s => s.kind === "zone" && s.selected && !s.done && hasPosition(s) && haversine(position, s) <= (s.radius || 200)) || null;
}

/* ----------------------------------------------------------------- thème */

/**
 * Thème effectif. En « auto », on suit le réglage du système ; s’il n’en annonce aucun, on se
 * rabat sur l’heure : sombre de 18 h à 7 h 30.
 * @param {{pref:"auto"|"light"|"dark", system:"dark"|"light"|null, minutes:number}} input
 */
export function resolveTheme({ pref = "auto", system = null, minutes = 12 * 60 } = {}) {
  if (pref === "dark" || pref === "light") return pref;
  if (system === "dark" || system === "light") return system;
  return minutes >= 18 * 60 || minutes < 7.5 * 60 ? "dark" : "light";
}

/* ----------------------------------------------- géométrie de carte et caméra 3D */

const deg = r => r * 180 / Math.PI;

/** Cap (0–360°, 0 = nord) du point a vers le point b. */
export function bearingDeg(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}

/** Point atteint en partant de p dans la direction `bearing` (°) sur `distance` mètres. */
export function destinationPoint(p, bearing, distance) {
  const d = distance / EARTH_RADIUS_M, b = rad(bearing), lat1 = rad(p.lat), lon1 = rad(p.lon);
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lon2 = lon1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: deg(lat2), lon: ((deg(lon2) + 540) % 360) - 180 };
}

/** Cercle (anneau fermé de [lon, lat], format GeoJSON) : zones de balade et précision du GPS. */
export function circlePolygon(center, radiusM, steps = 64) {
  const ring = [];
  for (let i = 0; i < steps; i++) {
    const p = destinationPoint(center, (360 * i) / steps, radiusM);
    ring.push([p.lon, p.lat]);
  }
  ring.push(ring[0]);
  return ring;
}

/** Point situé à `distance` mètres du début d’une ligne [[lat, lon], …] (ou son extrémité). */
export function pointAlong(coords, distance) {
  if (!Array.isArray(coords) || !coords.length) return null;
  let left = Math.max(0, distance);
  for (let i = 0; i < coords.length - 1; i++) {
    const a = { lat: coords[i][0], lon: coords[i][1] }, b = { lat: coords[i + 1][0], lon: coords[i + 1][1] };
    const len = haversine(a, b);
    if (len >= left && len > 0) { const t = left / len; return { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t }; }
    left -= len;
  }
  const last = coords[coords.length - 1];
  return { lat: last[0], lon: last[1] };
}

/** Écart angulaire signé le plus court (−180…180) de `from` vers `to`. */
export function angleDelta(from, to) {
  return ((to - from + 540) % 360) - 180;
}

/** Interpole un cap vers un autre par le plus court chemin (k = part du chemin parcourue). */
export function smoothBearing(previous, next, k = 0.35) {
  if (!Number.isFinite(previous)) return Number.isFinite(next) ? next : 0;
  if (!Number.isFinite(next)) return previous;
  return (previous + angleDelta(previous, next) * Math.max(0, Math.min(1, k)) + 360) % 360;
}

export const MIN_MOVING_SPEED_MS = 0.8;
export const MIN_TRACK_DISTANCE_M = 8;
export const LOOK_AHEAD_M = 60;

/**
 * Cap de la caméra en vue 3D « navigation » : on regarde dans le sens de la marche.
 * Priorité : le tracé devant soi → le cap du GPS (si l’on avance) → le dernier déplacement →
 * la direction de la cible → le début du tracé affiché. null s’il n’y a rien à suivre.
 * @param {{position?:object, heading?:number|null, speed?:number|null, previous?:object|null,
 *          leg?:number[][]|null, target?:object|null, route?:number[][]|null}} input
 */
export function navigationBearing({ position = null, heading = null, speed = null, previous = null, leg = null, target = null, route = null } = {}) {
  if (hasPosition(position)) {
    if (Array.isArray(leg) && leg.length > 1) {
      const { remaining } = projectOnLine(position, leg);
      if (remaining > 15) {
        const ahead = remainingLine(position, leg);
        const p = pointAlong(ahead, Math.min(LOOK_AHEAD_M, remaining));
        if (p && haversine(position, p) > 5) return bearingDeg(position, p);
      }
    }
    if (Number.isFinite(heading) && Number.isFinite(speed) && speed >= MIN_MOVING_SPEED_MS) return (heading + 360) % 360;
    if (hasPosition(previous) && haversine(previous, position) >= MIN_TRACK_DISTANCE_M) return bearingDeg(previous, position);
    if (hasPosition(target) && haversine(position, target) > 10) return bearingDeg(position, target);
  }
  const line = Array.isArray(leg) && leg.length > 1 ? leg : Array.isArray(route) && route.length > 1 ? route : null;
  if (line) {
    const start = { lat: line[0][0], lon: line[0][1] };
    const p = pointAlong(line, 250);
    if (p && haversine(start, p) > 5) return bearingDeg(start, p);
  }
  return null;
}

/**
 * Texte brut d’une journée (partage, presse-papiers) : titre, puis une ligne par étape
 * « 10:00–10:45 · Titre — lieu ». Les étapes sans horaire sont listées à la fin.
 */
export function dayText(day) {
  const lines = [day.name + " — " + day.subtitle, ""];
  const timed = day.stops.filter(s => s.start), untimed = day.stops.filter(s => !s.start);
  for (const s of [...timed, ...untimed]) {
    const when = s.start ? s.start + (s.end ? "–" + s.end : "") : "Sans horaire";
    lines.push(when + " · " + s.title + (s.place ? " — " + s.place : ""));
  }
  return lines.join("\n");
}

/** Famille d’icône d’une étape (mêmes familles que PEPPER) : manger, visite, balade, sortie, boutiques, trajet, hébergement. */
const KIND_BY_CATEGORY = {
  "Café": "food", "Brunch": "food", "Déjeuner": "food", "Dîner": "food", "Gourmandise": "food", "Zone de pause": "food",
  "Patrimoine": "culture", "Culture": "culture", "Spectacle": "culture",
  "Zone de balade": "nature",
  "Noël": "fun", "Moment photo": "fun", "Souvenir": "fun",
  "Vitrines & illuminations": "shop",
  "Métro": "move", "Trajet": "move", "Train": "move", "Gare": "move", "Embarcadère": "move", "Croisière": "move",
  "Départ": "stay", "Bagages": "stay", "Pause": "stay", "Hébergement": "stay"
};
const KIND_BY_ID = { "sun-station": "move" };

export function stopKind(stop) {
  if (!stop) return "other";
  return KIND_BY_ID[stop.id] || KIND_BY_CATEGORY[stop.category] || "other";
}

/* ---------------------------------------------------------------- guidage pas à pas */

/** Aplatit les étapes d’une route OSRM (toutes sections) en manœuvres simples, avec la distance cumulée au point de manœuvre. */
export function compactSteps(route) {
  const raw = ((route && route.legs) || []).flatMap(leg => (leg && leg.steps) || []);
  let along = 0;
  return raw.map(step => {
    const m = step.maneuver || {}, loc = Array.isArray(m.location) ? m.location : [null, null];
    const item = {
      type: String(m.type || "continue"), modifier: m.modifier ? String(m.modifier) : "", exit: Number.isFinite(m.exit) ? m.exit : null,
      name: String(step.name || "").trim(), distance: Number(step.distance) || 0, duration: Number(step.duration) || 0,
      lat: loc[1], lon: loc[0], along
    };
    along += item.distance;
    return item;
  });
}

const SIDE = { left: "à gauche", right: "à droite", "slight left": "légèrement à gauche", "slight right": "légèrement à droite", "sharp left": "franchement à gauche", "sharp right": "franchement à droite" };

/** Icône (id du sprite « i-m-… ») d’une manœuvre. */
export function maneuverIcon(step) {
  if (!step) return "m-straight";
  const mod = step.modifier || "";
  if (step.type === "arrive") return mod === "left" ? "m-arrive-left" : mod === "right" ? "m-arrive-right" : "m-arrive";
  if (step.type === "depart") return "m-depart";
  if (/roundabout|rotary/.test(step.type)) return "m-roundabout";
  if (mod === "uturn") return "m-uturn";
  if (mod === "left" || mod === "right" || mod === "slight left" || mod === "slight right" || mod === "sharp left" || mod === "sharp right") return "m-" + mod.replace(" ", "-");
  return "m-straight";
}

/** Consigne en français d’une manœuvre (sans le nom de la rue, que l’interface affiche à part). */
export function stepInstruction(step) {
  if (!step) return "";
  const mod = step.modifier || "", side = SIDE[mod] || "";
  switch (step.type) {
    case "arrive": return mod === "left" ? "Vous êtes arrivé, la destination est à gauche" : mod === "right" ? "Vous êtes arrivé, la destination est à droite" : "Vous êtes arrivé";
    case "depart": return "Départ";
    case "roundabout": case "rotary": return step.exit ? "Au rond-point, prenez la " + (step.exit === 1 ? "1re" : step.exit + "e") + " sortie" : "Au rond-point, continuez";
    case "roundabout turn": return "Au rond-point, tournez " + (side || "à droite");
    case "exit roundabout": case "exit rotary": return "Quittez le rond-point";
    case "fork": return mod.includes("left") ? "Prenez à gauche à l’embranchement" : mod.includes("right") ? "Prenez à droite à l’embranchement" : "Continuez à l’embranchement";
    case "merge": return "Insérez-vous";
    case "on ramp": case "off ramp": return "Prenez la bretelle" + (side ? " " + side : "");
    case "end of road": return side ? "Au bout de la rue, tournez " + side : "Au bout de la rue, continuez";
    default:
      if (mod === "uturn") return "Faites demi-tour";
      if (mod === "straight" || !mod) return "Continuez tout droit";
      return "Tournez " + side;
  }
}

/**
 * Où en est-on sur le trajet ? `steps` vient de compactSteps ; `travelled` est la distance déjà parcourue (m).
 * Renvoie la prochaine manœuvre à annoncer, la distance qui l’en sépare et la suivante si elle est toute proche.
 */
export function locateStep(steps, travelled, { thenWithin = 120 } = {}) {
  if (!Array.isArray(steps) || steps.length < 2) return null;
  const done = Math.max(0, Number(travelled) || 0);
  let j = 1;
  while (j < steps.length - 1 && steps[j].along <= done) j++;
  const step = steps[j], last = steps[steps.length - 1];
  const dist = Math.max(0, Math.round(step.along - done));
  const upcoming = steps[j + 1];
  const then = upcoming && upcoming.type !== "arrive" && step.type !== "arrive" && (upcoming.along - step.along) <= thenWithin ? upcoming : null;
  return { index: j, step, dist, then, arrived: step.type === "arrive" && dist <= 15, toEnd: Math.max(0, last.along - done) };
}

/* ---------------------------------------------------------------- boussole (capteurs d’orientation) */

/**
 * Cap (° depuis le nord, sens horaire) vers lequel regarde l’utilisateur, d’après un événement d’orientation.
 *  - iOS : `webkitCompassHeading` (déjà par rapport au nord magnétique, haut de l’appareil).
 *  - Android / autres : `alpha`, `beta`, `gamma` d’un événement **absolu** (par rapport au nord).
 * Téléphone tenu à plat : direction du haut de l’appareil ; tenu debout (écran vers soi) : direction de la vue arrière,
 * donc celle où l’on regarde. `screenAngle` (0, 90, 180, 270) corrige l’écran en paysage. Renvoie null sans mesure fiable.
 */
export function headingFromOrientation(event, screenAngle = 0) {
  if (!event) return null;
  const extra = Number.isFinite(screenAngle) ? screenAngle : 0;
  const norm = h => ((h % 360) + 360) % 360;
  if (Number.isFinite(event.webkitCompassHeading)) return norm(event.webkitCompassHeading + extra);
  if (event.absolute !== true || !Number.isFinite(event.alpha)) return null;
  const rad = Math.PI / 180, beta = Number.isFinite(event.beta) ? event.beta : 0, gamma = Number.isFinite(event.gamma) ? event.gamma : 0;
  const z = event.alpha * rad, x = beta * rad, y = gamma * rad;
  const vx = -Math.cos(z) * Math.sin(y) - Math.sin(z) * Math.sin(x) * Math.cos(y);
  const vy = -Math.sin(z) * Math.sin(y) + Math.cos(z) * Math.sin(x) * Math.cos(y);
  if (Math.hypot(vx, vy) < 0.3) return norm(360 - event.alpha + extra); // à plat : haut de l’appareil
  return norm(Math.atan2(vx, vy) / rad + extra);
}
