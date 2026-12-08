import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  parisInstant, parisClock, transitUrl, transitCacheKey, decodePolyline, modeKind, lineLabel, readableTextColor,
  normalizeItinerary, pickItinerary, mapLineColor, itineraryChips, estimateTransit, externalTransitLinks, WALK_SLACK_S
} from "../transit.js";

const fixtures = JSON.parse(await readFile(new URL("./fixtures/transitous-plan.json", import.meta.url), "utf8"));
const iso = ms => new Date(ms).toISOString();

test("parisInstant : heure d’hiver (UTC+1) et heure d’été (UTC+2)", () => {
  assert.equal(iso(parisInstant("2026-12-11", 570)), "2026-12-11T08:30:00.000Z");
  assert.equal(iso(parisInstant("2026-07-11", 570)), "2026-07-11T07:30:00.000Z");
  assert.equal(iso(parisInstant("2026-12-11", 0)), "2026-12-10T23:00:00.000Z");
  assert.equal(parisClock(Date.parse("2026-12-11T09:05:00Z")), "10:05");
});

test("transitUrl : coordonnées, heure UTC à la minute et nombre d’itinéraires", () => {
  const url = transitUrl({ lat: 48.8664, lon: 2.3727 }, { lat: 48.8743, lon: 2.3252 }, Date.parse("2026-12-11T18:30:42Z"), { itineraries: 3 });
  assert.ok(url.startsWith("https://api.transitous.org/api/v5/plan?"));
  assert.ok(url.includes("fromPlace=48.866400,2.372700") && url.includes("toPlace=48.874300,2.325200"));
  assert.ok(url.includes("time=2026-12-11T18%3A30%3A00Z") && url.includes("numItineraries=3"));
  assert.ok(!url.includes("detailedLegs"), "le tracé détaillé est nécessaire pour suivre les lignes");
  const a = { lat: 48.8664, lon: 2.3727 }, b = { lat: 48.87, lon: 2.33 };
  assert.equal(transitCacheKey(a, b, 0), transitCacheKey(a, b, 599999));
  assert.notEqual(transitCacheKey(a, b, 0), transitCacheKey(a, b, 600000));
});

test("decodePolyline : exemple de référence et précision 6", () => {
  const ref = decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@", 5);
  assert.deepEqual(ref.map(p => p.map(v => Math.round(v * 1e3) / 1e3)), [[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
  assert.throws(() => decodePolyline("_p~iF~ps|", 5));
  assert.deepEqual(decodePolyline("", 6), []);
});

test("modes, libellés de ligne et couleurs lisibles", () => {
  assert.equal(modeKind("SUBWAY"), "metro");
  assert.equal(modeKind("REGIONAL_RAIL"), "rer");
  assert.equal(modeKind("TRAM"), "tram");
  assert.equal(modeKind("WALK"), "walk");
  assert.equal(modeKind("QUELQUE_CHOSE"), "bus");
  assert.equal(lineLabel("metro", "7bis"), "Métro 7bis");
  assert.equal(lineLabel("rer", "C", "RER"), "RER C");
  assert.equal(lineLabel("bus", "96"), "Bus 96");
  assert.equal(lineLabel("tram", "T3a"), "Tram T3a");
  assert.equal(lineLabel("tram", "3"), "Tram T3");
  assert.equal(readableTextColor("#ffffff"), "#000000");
  assert.equal(readableTextColor("#0055c8"), "#ffffff");
  assert.equal(readableTextColor("#ffbe00"), "#000000");
});

test("pickItinerary : trajet en métro réel (ligne 3), tracé continu et horaires", () => {
  const response = fixtures.metro, departMs = Date.parse(response.itineraries[0].startTime) - 300000;
  const it = pickItinerary(response, departMs);
  assert.equal(it.walkOnly, false);
  assert.deepEqual(it.legs.map(l => l.kind), ["walk", "metro", "walk"]);
  const metro = it.legs[1];
  assert.equal(metro.line, "3");
  assert.equal(metro.label, "Métro 3");
  assert.match(metro.color, /^#[0-9a-f]{6}$/);
  assert.ok(metro.headsign.length > 0 && metro.stops.length > 3);
  assert.ok(it.coords.length > 40, "le tracé suit la ligne");
  assert.ok(it.end > it.start && it.duration > 600 && it.duration < 3600);
  assert.ok(it.distance > 3000);
  assert.equal(it.legs[0].from.name, "", "START n’est pas un nom d’arrêt");
  assert.deepEqual(itineraryChips(it).map(c => c.kind), ["walk", "metro", "walk"]);
});

test("pickItinerary : la marche directe l’emporte sur un trajet très court", () => {
  const it = pickItinerary(fixtures.walk, Date.parse("2026-12-11T09:00:00Z"));
  assert.equal(it.walkOnly, true);
  assert.equal(it.legs[0].kind, "walk");
  assert.equal(it.end - it.start, it.duration * 1000);
});

test("pickItinerary : arrivée la plus tôt, puis moins de correspondances ; marche si presque aussi rapide", () => {
  const leg = (mode, from, to, start, end) => ({ mode, from: { name: "A", lat: 48.85, lon: 2.35 }, to: { name: "B", lat: 48.86, lon: 2.36 }, startTime: start, endTime: end, duration: (Date.parse(end) - Date.parse(start)) / 1000, routeShortName: "1" });
  const itin = (start, end, transfers) => ({ startTime: start, endTime: end, duration: (Date.parse(end) - Date.parse(start)) / 1000, transfers, legs: [leg("SUBWAY", 0, 0, start, end)] });
  const departMs = Date.parse("2026-12-11T09:00:00Z");
  const late = itin("2026-12-11T09:05:00Z", "2026-12-11T09:40:00Z", 0);
  const early = itin("2026-12-11T09:10:00Z", "2026-12-11T09:35:00Z", 2);
  const sameEnd = itin("2026-12-11T09:12:00Z", "2026-12-11T09:35:00Z", 1);
  const pick = pickItinerary({ itineraries: [late, early, sameEnd] }, departMs);
  assert.equal(iso(pick.end), "2026-12-11T09:35:00.000Z");
  assert.equal(pick.transfers, 1);
  const walk = { duration: 36 * 60 - 1, legs: [leg("WALK", 0, 0, "2026-12-11T09:00:00Z", "2026-12-11T09:36:00Z")] };
  assert.equal(pickItinerary({ itineraries: [early], direct: [walk] }, departMs).walkOnly, true, "35 min de transit contre 36 min à pied : on marche (marge 3 min)");
  const longWalk = { duration: 35 * 60 + WALK_SLACK_S + 60, legs: [leg("WALK", 0, 0, "2026-12-11T09:00:00Z", "2026-12-11T09:39:00Z")] };
  assert.equal(pickItinerary({ itineraries: [early], direct: [longWalk] }, departMs).walkOnly, false);
  assert.equal(pickItinerary({ itineraries: [], direct: [] }, departMs), null);
  assert.equal(pickItinerary(null, departMs), null);
  const cancelled = { ...early, legs: [{ ...early.legs[0], cancelled: true }] };
  assert.equal(pickItinerary({ itineraries: [cancelled] }, departMs), null);
});

test("normalizeItinerary : sans tracé détaillé, relie les arrêts ; ignore les alertes d’accessibilité", () => {
  const it = normalizeItinerary({
    startTime: "2026-12-11T09:00:00Z", endTime: "2026-12-11T09:10:00Z", duration: 600, transfers: 0,
    legs: [{
      mode: "SUBWAY", routeShortName: "9", routeColor: "d2d200", routeTextColor: "000000", agencyName: "RATP", headsign: "Pont de Sèvres",
      from: { name: "Oberkampf", lat: 48.8648, lon: 2.3685, alerts: [{ effect: "ACCESSIBILITY_ISSUE", headerText: "Ascenseur HS" }, { effect: "NO_SERVICE", headerText: "Trafic interrompu" }] },
      to: { name: "Havre - Caumartin", lat: 48.8735, lon: 2.3281 },
      intermediateStops: [{ name: "République", lat: 48.8675, lon: 2.3637 }],
      legGeometry: { points: "", precision: 6, length: 0 }, startTime: "2026-12-11T09:00:00Z", endTime: "2026-12-11T09:10:00Z", duration: 600
    }]
  });
  const leg = it.legs[0];
  assert.equal(leg.coords.length, 3);
  assert.deepEqual(leg.alerts, ["Trafic interrompu"]);
  assert.equal(leg.color, "#d2d200");
  assert.equal(leg.textColor, "#000000");
  assert.equal(normalizeItinerary({ legs: [] }), null);
});

test("estimation de secours et liens d’applications de trajet", () => {
  const a = { lat: 48.8664, lon: 2.3727 }, b = { lat: 48.8743, lon: 2.3252 };
  const est = estimateTransit([a, b]);
  assert.equal(est.approx, true);
  assert.ok(est.distance > 3500 && est.duration > 600);
  assert.equal(est.transit, null);
  const links = externalTransitLinks(a, b);
  assert.ok(links.google.includes("travelmode=transit") && links.google.includes("48.86640%2C2.37270") || links.google.includes("48.86640,2.37270"));
  assert.ok(links.citymapper.startsWith("https://citymapper.com/"));
  assert.ok(links.trafic.startsWith("https://"));
});

test("mapLineColor : lignes sombres éclaircies sur fond sombre, lignes pâles assombries sur fond clair", () => {
  const lum = hex => { const v = hex.slice(1); return [0, 2, 4].map(i => parseInt(v.slice(i, i + 2), 16) / 255).reduce((a, c, i) => a + [0.2126, 0.7152, 0.0722][i] * (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)), 0); };
  assert.ok(lum(mapLineColor("#6e6e00", true)) > lum("#6e6e00"));
  assert.ok(lum(mapLineColor("#ffbe00", false)) < lum("#ffbe00"));
  assert.equal(mapLineColor("#0055c8", false), "#0055c8");
  assert.match(mapLineColor("n’importe quoi", true), /^#[0-9a-f]{6}$/);
});
