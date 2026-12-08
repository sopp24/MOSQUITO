import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const source = await readFile(new URL("../app.js", import.meta.url), "utf8");
const start = source.indexOf("  const DAYS = [");
const end = source.indexOf("\n\n  const $ =", start);
assert.ok(start >= 0 && end > start, "The itinerary data block must exist");
const DAYS = Function(source.slice(start, end) + "; return DAYS;")();
function minutes(value) { if (!value) return null; const p=value.split(":").map(Number); return p[0]*60+p[1]; }
test("three dates and unique itinerary stop identifiers", () => {
  assert.deepEqual(DAYS.map(d=>d.date),["2026-12-11","2026-12-12","2026-12-13"]);
  const ids=DAYS.flatMap(d=>d.stops.map(s=>s.id)); assert.equal(new Set(ids).size,ids.length);
});
test("daily schedules are chronological and have valid durations", () => {
  for (const d of DAYS) { let prev=-1; for(const s of d.stops){const start=minutes(s.start),end=minutes(s.end); if(start!==null){assert.ok(start>=prev,d.name+" "+s.title+" out of order");prev=start;} if(start!==null&&end!==null)assert.ok(end>start,d.name+" "+s.title+" invalid duration");}}
});
test("Saturday Christmas walk preserves its correct stop order", () => {
  const d=DAYS.find(x=>x.id==="sat"), expected=["sat-transfer","sat-samaritaine","sat-louvre","sat-vendome","sat-rue-paix","sat-opera-evening","sat-galeries","sat-printemps"];
  assert.deepEqual(d.stops.filter(s=>expected.includes(s.id)).map(s=>s.id),expected);
  assert.equal(d.stops.find(s=>s.id==="sat-samaritaine").start,"18:30");
});
test("metro and Seine cruise are not rendered as walking route segments", () => {
  const sat=DAYS.find(x=>x.id==="sat"),sun=DAYS.find(x=>x.id==="sun");
  assert.equal(sat.stops.find(s=>s.id==="sat-samaritaine").breakBefore,true);
  assert.equal(sun.stops.find(s=>s.id==="sun-trocadero").breakBefore,true);
});
test("all selected mapped stops have valid coordinates", () => {
  for(const d of DAYS)for(const s of d.stops){if(!s.selected)continue;assert.ok(Number.isFinite(s.lat)&&Number.isFinite(s.lon),d.name+" "+s.title+" missing coords");assert.ok(Math.abs(s.lat)<=90&&Math.abs(s.lon)<=180);}
});
