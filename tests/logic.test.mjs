import test from "node:test";
import assert from "node:assert/strict";
import { DAYS } from "../data.js";
import {
  parseMinutes, formatClock, formatSpan, formatIn, formatDistance, formatDuration, isoDate,
  haversine, projectOnLine, computeWindows, getDayStatus, layoutDayEvents, agendaRange,
  splitSegments, planRoute, pickShortestRoute, estimateRoute, routeCacheKey, checkOffRoute,
  zoneContaining, resolveTheme, remainingLine, tightLegs, wallClockIn
} from "../logic.js";

const FRI = DAYS.find(d => d.id === "fri").stops;
const SAT = DAYS.find(d => d.id === "sat").stops;
const SUN = DAYS.find(d => d.id === "sun").stops;
const at = (h, m = 0) => h * 60 + m;
const clone = stops => stops.map(s => ({ ...s }));

test("les heures s’analysent et se formatent en français", () => {
  assert.equal(parseMinutes("09:30"), 570);
  assert.equal(parseMinutes("9:05"), 545);
  assert.equal(parseMinutes(""), null);
  assert.equal(parseMinutes("25:00"), null);
  assert.equal(parseMinutes(undefined), null);
  assert.equal(formatClock(570), "09:30");
  assert.equal(formatSpan(8), "8 min");
  assert.equal(formatSpan(75), "1 h 15");
  assert.equal(formatSpan(120), "2 h");
  assert.equal(formatIn(0), "maintenant");
  assert.equal(formatIn(12.2), "dans 13 min");
  assert.equal(formatIn(65), "dans 1 h 05");
  assert.equal(formatDistance(640), "640 m");
  assert.equal(formatDistance(8230), "8,2 km");
  assert.equal(formatDuration(1500), "25 min");
  assert.equal(isoDate(new Date(2026, 11, 11, 23, 59)), "2026-12-11");
});

test("la durée d’une étape sans heure de fin va jusqu’à l’étape suivante, ou 1 h pour la dernière", () => {
  const w = computeWindows(FRI);
  assert.deepEqual(w.get("fri-theatre"), { start: at(21), end: at(22), explicitEnd: false });
  assert.deepEqual(w.get("fri-hotel-start"), { start: at(9, 30), end: at(10), explicitEnd: true });
  const sparse = [
    { id: "a", start: "10:00", end: "" }, { id: "b", start: "10:40", end: "11:00" }, { id: "x", start: "", end: "" }
  ];
  const ws = computeWindows(sparse);
  assert.equal(ws.get("a").end, at(10, 40));
  assert.equal(ws.has("x"), false, "une étape sans horaire n’a pas de fenêtre");
});

test("état de la journée : avant, pendant, entre deux étapes, après", () => {
  const before = getDayStatus(FRI, at(8, 40));
  assert.equal(before.phase, "before");
  assert.equal(before.next.id, "fri-hotel-start");
  assert.ok(Math.abs(before.minutesToNext - 50) < 1e-9);

  const during = getDayStatus(FRI, at(10, 20));
  assert.equal(during.phase, "during");
  assert.equal(during.current.id, "fri-breakfast");
  assert.equal(during.next.id, "fri-notredame");
  assert.ok(Math.abs(during.progress - 20 / 45) < 1e-9);
  assert.ok(Math.abs(during.minutesToEnd - 25) < 1e-9);

  // 14:30 → 15:00 : trou entre le 59 Rivoli et le photomaton
  const between = getDayStatus(FRI, at(14, 40));
  assert.equal(between.phase, "between");
  assert.equal(between.current, null);
  assert.equal(between.next.id, "fri-photobooth");

  const after = getDayStatus(FRI, at(22, 30));
  assert.equal(after.phase, "after");
  assert.equal(after.next, null);
});

test("une étape marquée « fait » est sautée pour « en cours » et « ensuite »", () => {
  const stops = clone(FRI);
  stops.find(s => s.id === "fri-breakfast").done = true;
  const status = getDayStatus(stops, at(10, 20));
  assert.equal(status.phase, "between");
  assert.equal(status.current, null);
  assert.equal(status.next.id, "fri-notredame");
  assert.equal(status.doneCount, 1);
});

test("une journée sans horaire est « vide »", () => {
  assert.equal(getDayStatus([{ id: "z", start: "" }], at(12)).phase, "empty");
  assert.equal(getDayStatus([], at(12)).phase, "empty");
});

test("l’agenda place les blocs et répartit les chevauchements en colonnes", () => {
  const stops = [
    { id: "a", start: "10:00", end: "11:30" },
    { id: "b", start: "10:30", end: "11:00" },
    { id: "c", start: "11:00", end: "12:00" },
    { id: "d", start: "13:00", end: "14:00" },
    { id: "e", start: "", end: "" }
  ];
  const { blocks, untimed } = layoutDayEvents(stops);
  const by = Object.fromEntries(blocks.map(b => [b.stop.id, b]));
  assert.equal(by.a.cols, 2); assert.equal(by.b.cols, 2); assert.equal(by.c.cols, 2);
  assert.notEqual(by.a.col, by.b.col);
  assert.equal(by.c.col, by.b.col, "c réutilise la colonne libérée par b");
  assert.equal(by.d.cols, 1);
  assert.deepEqual(untimed.map(s => s.id), ["e"]);
  assert.deepEqual(agendaRange([stops]), { from: 10, to: 14 });
  assert.deepEqual(agendaRange([[]]), { from: 8, to: 20 });
  for (const day of DAYS) {
    const { blocks: all } = layoutDayEvents(day.stops);
    assert.equal(all.length, day.stops.length, day.name + " : chaque étape datée a un bloc");
    assert.ok(all.every(b => b.cols >= 1 && b.col < b.cols));
  }
});

test("les tronçons se coupent aux transferts non tracés", () => {
  const segments = splitSegments(SAT.filter(s => s.selected));
  assert.equal(segments.length, 2, "avant / après le transfert en métro");
  assert.equal(segments[1][0].id, "sat-samaritaine");
  const sunday = splitSegments(SUN.filter(s => s.selected));
  assert.equal(sunday.length, 4, "croisière, Trocadéro, retour à l’hôtel en métro/taxi, puis métro vers la gare");
  assert.equal(sunday[1][0].id, "sun-trocadero");
  assert.equal(sunday[2].length, 1, "un tronçon d’un seul point ne donne aucun trait");
  assert.equal(sunday[3][0].id, "sun-station");
});

test("aperçu d’une journée : toutes les étapes retenues, aucun tronçon actif", () => {
  const plan = planRoute(FRI, { live: false });
  assert.equal(plan.leg, null);
  assert.equal(plan.segments.flat().length, FRI.filter(s => s.selected && Number.isFinite(s.lat)).length);
});

test("journée en cours : on ne trace que ce qui reste, depuis la position de l’utilisateur", () => {
  const position = { lat: 48.8585, lon: 2.3470, accuracy: 15 }; // quelque part près du Louvre/Notre-Dame
  const plan = planRoute(FRI, { live: true, nowMin: at(11, 0), position });
  assert.equal(plan.target.id, "fri-notredame", "Notre-Dame est en cours (10:45–12:15) et on n’y est pas encore");
  assert.equal(plan.leg.to.id, "fri-notredame");
  assert.deepEqual(plan.leg.from, { lat: position.lat, lon: position.lon });
  assert.ok(!plan.segments.flat().some(s => s.id === "fri-breakfast"), "les étapes passées sont exclues");
});

test("déjà sur place : la cible devient l’étape suivante", () => {
  const notreDame = FRI.find(s => s.id === "fri-notredame");
  const plan = planRoute(FRI, { live: true, nowMin: at(11, 0), position: { lat: notreDame.lat, lon: notreDame.lon, accuracy: 10 } });
  assert.notEqual(plan.target.id, "fri-notredame");
  assert.equal(plan.target.id, "fri-lunch");
});

test("pas de tronçon actif à pied vers une étape qui suit un transfert en métro", () => {
  const plan = planRoute(SAT, { live: true, nowMin: at(18, 10), position: { lat: 48.872, lon: 2.307, accuracy: 20 } });
  assert.equal(plan.target.id, "sat-samaritaine");
  assert.equal(plan.leg, null);
  assert.ok(plan.segments.length >= 1);
});

test("sans position, la journée en cours est tracée depuis l’étape à venir", () => {
  const plan = planRoute(FRI, { live: true, nowMin: at(16, 0), position: null });
  assert.equal(plan.leg, null);
  assert.equal(plan.segments[0][0].id, "fri-marais", "le Marais (15:15–16:45) est en cours");
});

test("une étape décochée ou terminée n’est jamais tracée", () => {
  const stops = clone(FRI);
  stops.find(s => s.id === "fri-rivoli").selected = false;
  stops.find(s => s.id === "fri-photobooth").done = true;
  const ids = planRoute(stops, { live: false }).segments.flat().map(s => s.id);
  assert.ok(!ids.includes("fri-rivoli") && !ids.includes("fri-photobooth"));
});

test("le trajet le plus court l’emporte à pied ; le plus rapide en voiture", () => {
  const short = { distance: 900, duration: 800 }, fast = { distance: 1200, duration: 300 };
  assert.equal(pickShortestRoute([fast, short], "walk"), short);
  assert.equal(pickShortestRoute([short, fast], "bike"), short);
  assert.equal(pickShortestRoute([short, fast], "car"), fast);
  assert.equal(pickShortestRoute([], "walk"), null);
  assert.equal(pickShortestRoute([{ distance: NaN, duration: 1 }], "walk"), null);
});

test("l’estimation de secours est marquée approximative", () => {
  const est = estimateRoute([{ lat: 48.85, lon: 2.35 }, { lat: 48.86, lon: 2.36 }], "walk");
  assert.equal(est.approx, true);
  assert.ok(est.distance > haversine({ lat: 48.85, lon: 2.35 }, { lat: 48.86, lon: 2.36 }));
  assert.equal(est.coords.length, 2);
  assert.notEqual(routeCacheKey("walk", [{ lat: 1, lon: 2 }]), routeCacheKey("bike", [{ lat: 1, lon: 2 }]));
});

test("sortie de parcours : tolérance liée à la précision GPS, zones et mauvais signal ignorés", () => {
  // Ligne est-ouest d’environ 1 km à la latitude de Paris.
  const line = [[48.8600, 2.3400], [48.8600, 2.3540]];
  const onRoute = { lat: 48.8601, lon: 2.3470, accuracy: 10 };
  const farOff = { lat: 48.8650, lon: 2.3470, accuracy: 10 }; // ≈ 555 m au nord
  assert.equal(checkOffRoute(onRoute, line).off, false);
  const off = checkOffRoute(farOff, line, { mode: "walk" });
  assert.equal(off.off, true);
  assert.ok(off.distance > 500 && off.distance < 600);
  assert.equal(checkOffRoute(farOff, line, { insideZone: true }).off, false);
  assert.equal(checkOffRoute({ ...farOff, accuracy: 400 }, line).off, false, "précision trop mauvaise pour juger");
  const nearEdge = { lat: 48.8607, lon: 2.3470, accuracy: 10 }; // ≈ 78 m : hors tolérance à pied, dans celle du vélo/voiture
  assert.equal(checkOffRoute(nearEdge, line, { mode: "walk" }).off, true);
  assert.equal(checkOffRoute(nearEdge, line, { mode: "car" }).off, false);
});

test("la longueur restante est mesurée le long du tracé", () => {
  const line = [[48.8600, 2.3400], [48.8600, 2.3500], [48.8600, 2.3600]];
  const total = haversine({ lat: 48.86, lon: 2.34 }, { lat: 48.86, lon: 2.36 });
  const mid = projectOnLine({ lat: 48.8600, lon: 2.3500 }, line);
  assert.ok(Math.abs(mid.total - total) < 1);
  assert.ok(Math.abs(mid.remaining - total / 2) < 2);
  assert.equal(projectOnLine({ lat: 0, lon: 0 }, [[0, 0]]).distance, Infinity);
});

test("zone de balade : détectée si on est dedans, ignorée si terminée", () => {
  const marais = FRI.find(s => s.id === "fri-marais");
  assert.equal(zoneContaining(FRI, { lat: marais.lat, lon: marais.lon }).id, "fri-marais");
  const stops = clone(FRI); stops.find(s => s.id === "fri-marais").done = true;
  assert.equal(zoneContaining(stops, { lat: marais.lat, lon: marais.lon }), null);
  assert.equal(zoneContaining(FRI, null), null);
});

test("thème automatique : suit le système, puis l’heure à défaut", () => {
  assert.equal(resolveTheme({ pref: "dark", system: "light" }), "dark");
  assert.equal(resolveTheme({ pref: "light", system: "dark" }), "light");
  assert.equal(resolveTheme({ pref: "auto", system: "dark", minutes: at(12) }), "dark");
  assert.equal(resolveTheme({ pref: "auto", system: "light", minutes: at(23) }), "light");
  assert.equal(resolveTheme({ pref: "auto", system: null, minutes: at(12) }), "light");
  assert.equal(resolveTheme({ pref: "auto", system: null, minutes: at(19) }), "dark");
  assert.equal(resolveTheme({ pref: "auto", system: null, minutes: at(6) }), "dark");
  assert.equal(resolveTheme({ pref: "auto", system: null, minutes: at(7, 30) }), "light");
});

test("aperçu avec tronçon actif demandé : de la position à la première étape retenue", () => {
  const position = { lat: 48.8700, lon: 2.3500, accuracy: 20 };
  assert.equal(planRoute(FRI, { live: false, position }).leg, null, "pas de tronçon sans demande explicite");
  const plan = planRoute(FRI, { live: false, position, withLeg: true });
  assert.equal(plan.leg.to.id, "fri-hotel-start");
  assert.equal(plan.segments.flat().length, FRI.filter(s => s.selected && Number.isFinite(s.lat)).length, "l’aperçu reste complet");
});

test("pas de tronçon actif quand l’utilisateur est loin de Paris", () => {
  const lyon = { lat: 45.764, lon: 4.8357, accuracy: 20 };
  const plan = planRoute(FRI, { live: true, nowMin: at(11), position: lyon });
  assert.equal(plan.leg, null);
  assert.ok(plan.segments.length > 0, "le parcours du jour reste tracé");
});

test("le tracé restant part de la position et ne garde que ce qui est devant", () => {
  const line = [[48.8600, 2.3400], [48.8600, 2.3450], [48.8600, 2.3500], [48.8600, 2.3550]];
  const pos = { lat: 48.8601, lon: 2.3460 };
  const rest = remainingLine(pos, line);
  assert.deepEqual(rest[0], [pos.lat, pos.lon]);
  assert.deepEqual(rest.slice(1), [[48.8600, 2.3500], [48.8600, 2.3550]]);
  assert.deepEqual(remainingLine(pos, [[1, 1]]), [[1, 1]]);
});

/* ------------------------------------------------ géométrie de carte et caméra 3D */

import {
  bearingDeg, destinationPoint, circlePolygon, pointAlong, angleDelta, smoothBearing, navigationBearing,
  MIN_MOVING_SPEED_MS, MIN_TRACK_DISTANCE_M
} from "../logic.js";

const near = (a, b, eps = 0.6) => assert.ok(Math.abs(a - b) <= eps, `${a} ≉ ${b}`);

test("cap : nord, est, sud, ouest et diagonale", () => {
  const o = { lat: 48.86, lon: 2.34 };
  near(bearingDeg(o, { lat: 48.87, lon: 2.34 }), 0);
  near(bearingDeg(o, { lat: 48.86, lon: 2.35 }), 90, 0.5);
  near(bearingDeg(o, { lat: 48.85, lon: 2.34 }), 180);
  near(bearingDeg(o, { lat: 48.86, lon: 2.33 }), 270, 0.5);
  // hôtel → petit-déjeuner du vendredi : vers le sud-ouest
  near(bearingDeg({ lat: 48.8664, lon: 2.3727 }, { lat: 48.8539, lon: 2.3447 }), 235.8, 1);
});

test("point d’arrivée : aller puis retour, et distance respectée", () => {
  const o = { lat: 48.86, lon: 2.34 };
  const p = destinationPoint(o, 90, 500);
  near(haversine(o, p), 500, 1);
  near(bearingDeg(o, p), 90, 0.5);
  const back = destinationPoint(p, 270, 500);
  near(back.lat, o.lat, 1e-5); near(back.lon, o.lon, 1e-5);
});

test("cercle GeoJSON : fermé, ordre [lon, lat], rayon exact", () => {
  const c = { lat: 48.855, lon: 2.346 }, ring = circlePolygon(c, 220, 48);
  assert.equal(ring.length, 49);
  assert.deepEqual(ring[0], ring[48]);
  for (const [lon, lat] of ring) near(haversine(c, { lat, lon }), 220, 0.5);
});

test("point le long d’une ligne : début, milieu, au-delà de la fin", () => {
  const line = [[48.86, 2.34], [48.861, 2.34], [48.862, 2.34]]; // ≈ 222 m
  const len = haversine({ lat: 48.86, lon: 2.34 }, { lat: 48.862, lon: 2.34 });
  assert.deepEqual(pointAlong(line, 0), { lat: 48.86, lon: 2.34 });
  near(pointAlong(line, len / 2).lat, 48.861, 1e-5);
  assert.deepEqual(pointAlong(line, 99999), { lat: 48.862, lon: 2.34 });
  assert.equal(pointAlong([], 10), null);
});

test("écart d’angle et lissage du cap par le plus court chemin", () => {
  near(angleDelta(350, 10), 20); near(angleDelta(10, 350), -20); near(angleDelta(90, 270), -180, 180);
  near(smoothBearing(350, 10, 0.5), 0, 0.001);
  near(smoothBearing(10, 350, 0.5), 0, 0.001);
  assert.equal(smoothBearing(undefined, 123), 123);
  assert.equal(smoothBearing(45, NaN), 45);
  near(smoothBearing(100, 200, 1), 200, 1e-9);
  near(smoothBearing(100, 200, 0), 100, 1e-9);
});

test("cap de navigation : tracé devant soi, cap GPS, déplacement, cible, début du tracé", () => {
  const here = { lat: 48.86, lon: 2.34 };
  const north = [[48.86, 2.34], [48.865, 2.34]];
  // 1) tracé devant soi (vers le nord), même si le GPS annonce autre chose
  near(navigationBearing({ position: here, heading: 180, speed: 1.4, leg: north }), 0, 1);
  // 2) sans tracé : cap du GPS si l’on avance
  near(navigationBearing({ position: here, heading: 123, speed: MIN_MOVING_SPEED_MS + 0.5 }), 123, 0.001);
  // …mais pas si l’on est à l’arrêt : on retombe sur le dernier déplacement
  const prev = destinationPoint(here, 270, MIN_TRACK_DISTANCE_M + 12); // venu de l’ouest → cap 90
  near(navigationBearing({ position: here, heading: 123, speed: 0.1, previous: prev }), 90, 1);
  // 3) à l’arrêt, sans historique : direction de la cible
  near(navigationBearing({ position: here, heading: null, speed: 0, target: { lat: 48.86, lon: 2.35 } }), 90, 1);
  // 4) sans position : début du tracé
  near(navigationBearing({ leg: north }), 0, 1);
  near(navigationBearing({ route: [[48.86, 2.34], [48.86, 2.35]] }), 90, 1);
  // 5) rien à suivre
  assert.equal(navigationBearing({}), null);
  assert.equal(navigationBearing({ position: here }), null);
});

test("cap de navigation : le tracé déjà parcouru n’influence pas le cap", () => {
  // tracé en L : nord puis est ; on se trouve sur la partie « est » → on regarde vers l’est
  const leg = [[48.86, 2.34], [48.865, 2.34], [48.865, 2.35]];
  const onEast = { lat: 48.865, lon: 2.343 };
  near(navigationBearing({ position: onEast, leg }), 90, 2);
});

test("tightLegs : signale les transitions dont le trajet dépasse la marge, pas les autres", () => {
  const fri = tightLegs(FRI, "walk");
  // Hôtel → Saint-Michel : ~3 km pour 0 min de marge
  assert.ok(fri.has("fri-breakfast") && fri.get("fri-breakfast").minutes >= 35 && fri.get("fri-breakfast").slack === 0);
  assert.equal(fri.get("fri-breakfast").from, "fri-hotel-start");
  // 59 Rivoli → Photomaton : 17 min de marche pour 30 min de marge → rien à signaler
  assert.ok(!fri.has("fri-photobooth"));
  // Marche très courte, même sans marge
  assert.ok(!fri.has("fri-notredame"));
  // En voiture, les mêmes trajets passent
  assert.equal(tightLegs(FRI, "car").size, 0);
});

test("tightLegs : un transfert non tracé (breakBefore) n’est jamais signalé et les étapes non retenues sont ignorées", () => {
  const stops = [
    { id: "a", start: "10:00", end: "10:30", lat: 48.85, lon: 2.35, selected: true },
    { id: "b", start: "10:30", end: "11:00", lat: 48.88, lon: 2.30, selected: true, breakBefore: true },
    { id: "c", start: "11:00", end: "12:00", lat: 48.90, lon: 2.20, selected: false },
    { id: "d", start: "12:00", end: "13:00", lat: 48.8502, lon: 2.3502, selected: true }
  ];
  const result = tightLegs(stops, "walk");
  assert.ok(!result.has("b"), "transfert non tracé");
  assert.ok(!result.has("c"), "étape non retenue");
  assert.ok(result.has("d") && result.get("d").from === "b", "d est comparée à b (c est ignorée)");
});

test("wallClockIn : l’heure de Paris, quel que soit le fuseau de l’appareil, heure d’été comprise", () => {
  const at = (iso, tz) => { const d = wallClockIn(tz, Date.parse(iso)); return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes()].join("-"); };
  assert.equal(at("2026-12-12T09:00:00Z", "Europe/Paris"), "2026-12-12-10-0", "hiver : UTC+1");
  assert.equal(at("2026-07-01T10:00:00Z", "Europe/Paris"), "2026-7-1-12-0", "été : UTC+2");
  assert.equal(at("2026-12-11T23:30:00Z", "Europe/Paris"), "2026-12-12-0-30", "passage de minuit : on est déjà le lendemain à Paris");
  assert.equal(at("2026-12-12T09:00:00Z", "America/New_York"), "2026-12-12-4-0", "autre fuseau, pour comparaison");
  // Cohérent avec isoDate / minutesOfDay
  const d = wallClockIn("Europe/Paris", Date.parse("2026-12-12T09:05:30Z"));
  assert.equal(isoDate(d), "2026-12-12");
  assert.equal(Math.round(d.getHours() * 60 + d.getMinutes()), 10 * 60 + 5);
});

test("layoutDayEvents : une étape très courte passe à côté de ses voisines au lieu de les chevaucher", () => {
  const stops = [
    { id: "a", start: "18:30", end: "18:40", lat: 1, lon: 1, selected: true },
    { id: "b", start: "18:40", end: "19:00", lat: 1, lon: 1, selected: true },
    { id: "c", start: "19:00", end: "19:05", lat: 1, lon: 1, selected: true },
    { id: "d", start: "20:00", end: "21:00", lat: 1, lon: 1, selected: true }
  ];
  const plain = layoutDayEvents(stops).blocks;
  assert.ok(plain.every(b => b.col === 0 && b.cols === 1), "sans minSpan, mise en page inchangée");
  const spaced = layoutDayEvents(stops, { minSpan: 20 }).blocks;
  const byId = Object.fromEntries(spaced.map(b => [b.stop.id, b]));
  assert.notEqual(byId.a.col, byId.b.col);
  assert.equal(byId.a.cols, 2);
  assert.equal(byId.d.cols, 1, "une étape isolée garde toute la largeur");
  assert.equal(byId.c.end - byId.c.start, 5, "les horaires réels ne changent pas");
});
