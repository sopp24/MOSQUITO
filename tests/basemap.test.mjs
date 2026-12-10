import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  BASEMAP_CHOICES, BASEMAP_LABELS, MAPTILER_KEY, BUILDINGS_LAYER_ID, resolveBasemap, maptilerStyleUrl, rasterFallbackStyle,
  prepareDarkMatter, fallbackStyle, findBuildingTarget, buildingLayerSpec, OPENFREEMAP_LIBERTY, DARK_MATTER_URL
} from "../basemap.js";

const readJson = async path => JSON.parse(await readFile(new URL("../" + path, import.meta.url), "utf8"));

test("« Auto » suit le thème (sombre / clair) ; Plan et Satellite sont fixes ; l’ancien choix Sombre n’existe plus", () => {
  assert.equal(resolveBasemap("auto", "dark"), "dark");
  assert.equal(resolveBasemap("auto", "light"), "plan");
  for (const fixed of ["plan", "satellite"]) {
    assert.equal(resolveBasemap(fixed, "dark"), fixed);
    assert.equal(resolveBasemap(fixed, "light"), fixed);
  }
  assert.ok(!BASEMAP_CHOICES.includes("dark"));
  assert.equal(resolveBasemap("n’importe quoi", "light"), "plan");
});

test("les choix ont un libellé français", () => {
  assert.deepEqual(BASEMAP_CHOICES, ["auto", "plan", "satellite"]);
  assert.deepEqual(Object.values(BASEMAP_LABELS), ["Auto", "Sombre", "Plan", "Satellite"]);
});

test("les styles MapTiler sont les mêmes que PEPPER (darkmatter, streets-v2, hybrid)", () => {
  assert.match(maptilerStyleUrl("dark"), /^https:\/\/api\.maptiler\.com\/maps\/darkmatter\/style\.json\?key=/);
  assert.match(maptilerStyleUrl("plan"), /\/maps\/streets-v2\/style\.json/);
  assert.match(maptilerStyleUrl("satellite"), /\/maps\/hybrid\/style\.json/);
  assert.ok(maptilerStyleUrl("dark").endsWith(encodeURIComponent(MAPTILER_KEY)));
  assert.match(maptilerStyleUrl("inconnu"), /darkmatter/);
});

test("repli raster : un style MapLibre valide pour chaque fond", () => {
  for (const name of ["dark", "plan", "satellite"]) {
    const style = rasterFallbackStyle(name);
    assert.equal(style.version, 8);
    assert.ok(style.layers.length >= 1);
    for (const layer of style.layers) assert.ok(style.sources[layer.source], "source manquante : " + layer.source);
  }
  assert.match(rasterFallbackStyle("satellite").sources.sat.tiles[0], /arcgisonline/);
  assert.match(rasterFallbackStyle("plan").sources.base.tiles[0], /openstreetmap/);
});

test("Dark Matter embarqué : rebranché sur OpenFreeMap, sans clé MapTiler", async () => {
  const original = await readJson("assets/vendor/dark-matter/style.json");
  const before = JSON.stringify(original);
  const style = prepareDarkMatter(original);
  assert.equal(JSON.stringify(original), before, "le style d’origine ne doit pas être modifié");
  assert.deepEqual(Object.keys(style.sources), ["openmaptiles"]);
  assert.match(style.sources.openmaptiles.url, /openfreemap/);
  assert.match(style.glyphs, /openfreemap/);
  assert.equal(style.sprite, undefined);
  assert.ok(!JSON.stringify(style).includes("maptiler.com"), "aucune URL MapTiler dans le repli");
  for (const layer of style.layers) {
    if (layer.layout && layer.layout["text-font"]) assert.ok(/^Noto Sans (Regular|Italic)$/.test(layer.layout["text-font"][0]));
    assert.equal(layer.paint && layer.paint["fill-pattern"], undefined);
  }
});

test("style de repli : Dark Matter pour Sombre, OpenFreeMap pour Plan, Esri pour Satellite", async () => {
  const original = await readJson("assets/vendor/dark-matter/style.json");
  const dark = await fallbackStyle("dark", async url => { assert.equal(url, DARK_MATTER_URL); return original; });
  assert.ok(dark.sources.openmaptiles);
  assert.equal(await fallbackStyle("plan", async () => { throw new Error("inutile"); }), OPENFREEMAP_LIBERTY);
  assert.ok((await fallbackStyle("satellite", async () => { throw new Error("inutile"); })).sources.sat);
  // style embarqué illisible → tuiles raster
  const raster = await fallbackStyle("dark", async () => { throw new Error("hors ligne"); });
  assert.ok(raster.sources.base);
});

test("bâtiments 3D : extrusions existantes, couche « building » réutilisée, ou rien", async () => {
  assert.deepEqual(findBuildingTarget({ layers: [{ id: "x", type: "fill-extrusion" }] }), { has3d: true });
  assert.deepEqual(findBuildingTarget({ layers: [{ id: "bg", type: "background" }] }), { has3d: false, source: null });
  assert.deepEqual(findBuildingTarget(null), { has3d: false, source: null });
  const dark = prepareDarkMatter(await readJson("assets/vendor/dark-matter/style.json"));
  const target = findBuildingTarget(dark);
  assert.equal(target.source, "openmaptiles");
  assert.equal(target.sourceLayer, "building");
  assert.ok(dark.layers.some(l => l.id === target.beforeId && l.type === "symbol"), "insérés sous les textes");
});

test("couche des bâtiments : hauteurs OpenMapTiles et couleur selon le fond", () => {
  const spec = buildingLayerSpec({ source: "openmaptiles" }, "dark");
  assert.equal(spec.id, BUILDINGS_LAYER_ID);
  assert.equal(spec.type, "fill-extrusion");
  assert.equal(spec["source-layer"], "building");
  assert.match(JSON.stringify(spec.paint["fill-extrusion-height"]), /render_height/);
  assert.match(JSON.stringify(spec.paint["fill-extrusion-base"]), /render_min_height/);
  assert.notEqual(spec.paint["fill-extrusion-color"], buildingLayerSpec({ source: "openmaptiles" }, "light").paint["fill-extrusion-color"]);
});
