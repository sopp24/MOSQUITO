import test from "node:test";
import assert from "node:assert/strict";
import { DAYS } from "../data.js";
import {
  parseMinutes, formatClock, formatSpan, formatIn, formatDistance, formatDuration, isoDate,
  haversine, projectOnLine, computeWindows, getDayStatus, layoutDayEvents, agendaRange,
  splitSegments, planRoute, pickShortestRoute, estimateRoute, routeCacheKey, checkOffRoute,
  zoneContaining, resolveTheme, remainingLine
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
  assert.equal(sunday.length, 3, "croisière, puis retour à l’hôtel en métro/taxi");
  assert.equal(sunday[1][0].id, "sun-trocadero");
  assert.equal(sunday[2].length, 1, "un tronçon d’un seul point ne donne aucun trait");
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
