import test from "node:test";
import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";

const read = path => readFile(new URL("../" + path, import.meta.url), "utf8");
const [source, html, css, serviceWorker] = await Promise.all([
  read("app.js"), read("index.html"), read("styles.css"), read("service-worker.js")
]);
const start = source.indexOf("  const DAYS = [");
const end = source.indexOf("\n\n  const $ =", start);
assert.ok(start >= 0 && end > start, "The itinerary data block must exist");
const DAYS = Function(source.slice(start, end) + "; return DAYS;")();

function minutes(value) {
  if (!value) return null;
  const parts = value.split(":").map(Number);
  return parts[0] * 60 + parts[1];
}

test("the three itinerary days exist and have stable unique stop identifiers", () => {
  assert.deepEqual(DAYS.map(day => day.date), ["2026-12-11","2026-12-12","2026-12-13"]);
  const ids = DAYS.flatMap(day => day.stops.map(stop => stop.id));
  assert.equal(new Set(ids).size, ids.length);
});

test("each day's schedule is chronological and has valid time ranges", () => {
  for (const day of DAYS) {
    let previous = -1;
    for (const stop of day.stops) {
      const start = minutes(stop.start);
      const end = minutes(stop.end);
      if (start !== null) {
        assert.ok(start >= previous, day.name + ": " + stop.title + " is out of order");
        previous = start;
      }
      if (start !== null && end !== null) assert.ok(end > start, day.name + ": " + stop.title + " has an invalid duration");
    }
  }
});

test("the Saturday Christmas walk starts at the Samaritaine and ends at the Haussmann stores", () => {
  const saturday = DAYS.find(day => day.id === "sat");
  const order = ["sat-transfer","sat-samaritaine","sat-louvre","sat-vendome","sat-rue-paix","sat-opera-evening","sat-galeries","sat-printemps"];
  const actual = saturday.stops.filter(stop => order.includes(stop.id)).map(stop => stop.id);
  assert.deepEqual(actual, order);
  assert.equal(saturday.stops.find(stop => stop.id === "sat-transfer").selected, false);
  assert.equal(saturday.stops.find(stop => stop.id === "sat-samaritaine").start, "18:30");
});

test("metro and Seine cruise are not rendered as false walking connections", () => {
  const saturday = DAYS.find(day => day.id === "sat");
  const sunday = DAYS.find(day => day.id === "sun");
  assert.equal(saturday.stops.find(stop => stop.id === "sat-samaritaine").breakBefore, true);
  assert.equal(sunday.stops.find(stop => stop.id === "sun-trocadero").breakBefore, true);
});

test("all selected stops have valid coordinates", () => {
  for (const day of DAYS) for (const stop of day.stops) {
    if (!stop.selected) continue;
    assert.ok(Number.isFinite(stop.lat) && Number.isFinite(stop.lon), day.name + ": " + stop.title + " has no coordinates");
    assert.ok(Math.abs(stop.lat) <= 90 && Math.abs(stop.lon) <= 180);
  }
});

test("the HTML has unique IDs and every app ID selector exists", () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, "HTML IDs must be unique");
  const missing = [...new Set([...source.matchAll(/\$\(["']#([A-Za-z0-9_-]+)["']\)/g)].map(match => match[1]))].filter(id => !ids.includes(id));
  assert.deepEqual(missing, [], "Every app selector should point to an existing HTML ID");
});

test("local HTML resources and service-worker pre-cache files exist", async () => {
  const localRefs = [...html.matchAll(/(?:src|href)="\.\/([^"]+)"/g)].map(match => match[1]);
  const cachedRefs = [...serviceWorker.matchAll(/"\.\/([^"]+)"/g)].map(match => match[1]);
  const missing = [];
  for (const path of new Set([...localRefs, ...cachedRefs])) {
    try { await access(new URL("../" + path, import.meta.url)); }
    catch { missing.push(path); }
  }
  assert.deepEqual(missing, [], "Every local HTML and service-worker asset must exist");
});

test("manifest icons exist, have the declared size and include a maskable PNG", async () => {
  const manifest = JSON.parse(await read("manifest.webmanifest"));
  const prefix = manifest.scope;
  assert.ok(manifest.icons.some(icon => icon.purpose === "maskable" && icon.type === "image/png"), "A maskable PNG icon is required");
  assert.ok(manifest.icons.every(icon => !icon.purpose.includes(" ")), "Icons must not mix purposes");
  for (const icon of manifest.icons) {
    assert.ok(icon.src.startsWith(prefix), icon.src + " must live under the manifest scope");
    const path = icon.src.slice(prefix.length);
    const data = await readFile(new URL("../" + path, import.meta.url));
    if (icon.type === "image/png") {
      assert.equal(data.readUInt32BE(16) + "x" + data.readUInt32BE(20), icon.sizes, path + " has an unexpected pixel size");
    }
  }
  const ico = await readFile(new URL("../favicon.ico", import.meta.url));
  assert.equal(ico.readUInt16LE(2), 1, "favicon.ico must be an ICO file");
  assert.ok(ico.readUInt16LE(4) >= 3, "favicon.ico should hold several sizes");
});

test("personal stops can be added, edited, removed, saved and exported", () => {
  for (const feature of ["submitPersonalStop","openPersonalStopDialog","removePersonalStop","customStops: DAYS.map","exportDayCalendar"]) {
    assert.ok(source.includes(feature), "Missing feature: " + feature);
  }
});

test("geolocation is user-triggered and the Nominatim lookup is rate limited", () => {
  assert.ok(source.includes('$("#location-button").addEventListener("click",startGps)'));
  assert.ok(source.includes("lastPersonalGeocodeAt"));
  assert.ok(source.includes("1100 - (Date.now() - lastPersonalGeocodeAt)"));
});

test("the responsive stylesheet is structurally balanced", () => {
  assert.equal((css.match(/{/g) || []).length, (css.match(/}/g) || []).length);
  assert.ok(css.includes("@media(max-width:980px)"));
  assert.ok(css.includes("@media(max-width:560px)"));
});
