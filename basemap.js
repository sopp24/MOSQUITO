/* =========================================================================
   Fonds de carte de MOSQUITO — les mêmes que PEPPER : MapLibre GL, styles MapTiler
   « Sombre » (Dark Matter), « Plan » (Streets) et « Satellite » (hybride), avec un repli
   automatique (Dark Matter embarqué + OpenFreeMap, Esri, puis tuiles raster) si MapTiler ne répond pas.
   Fonctions pures : aucun accès au DOM ni à MapLibre, donc testables sous Node.
   ========================================================================= */

/** Clé « navigateur » MapTiler, publique par nature (comme dans PEPPER) : à restreindre au domaine dans le tableau de bord MapTiler. */
export const MAPTILER_KEY = "e93CAeqKjL5iGUGW9N4i";

export const BASEMAP_CHOICES = ["auto", "plan", "satellite"];
export const BASEMAP_LABELS = { auto: "Auto", dark: "Sombre", plan: "Plan", satellite: "Satellite" };
const MAPTILER_MAPS = { dark: "darkmatter", plan: "streets-v2", satellite: "hybrid" };

export const DARK_MATTER_URL = "./assets/vendor/dark-matter/style.json";
export const DARK_MATTER_ICONS = { "circle-11": "./assets/vendor/dark-matter/circle-11.svg", oneway: "./assets/vendor/dark-matter/oneway.svg" };
export const OPENFREEMAP_LIBERTY = "https://tiles.openfreemap.org/styles/liberty";
const OPENMAPTILES_TILEJSON = "https://tiles.openfreemap.org/planet";
const OPENMAPTILES_GLYPHS = "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf";
const OPENMAPTILES_ATTRIBUTION = '<a href="https://openmaptiles.org/" target="_blank" rel="noopener noreferrer">© OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>';
const ESRI_IMAGERY = "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}";
const ESRI_PLACES = "https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}";

/**
 * « Auto » (le choix par défaut) suit le thème : fond sombre en thème sombre, plan en thème clair.
 * Plan et Satellite sont des choix fixes. Il n’y a plus de choix « Sombre » à part : le fond sombre
 * n’est utilisé que par Auto, en thème sombre.
 */
export function resolveBasemap(pref, theme) {
  if (pref === "plan" || pref === "satellite") return pref;
  return theme === "dark" ? "dark" : "plan";
}

export function maptilerStyleUrl(name, key = MAPTILER_KEY) {
  return "https://api.maptiler.com/maps/" + (MAPTILER_MAPS[name] || MAPTILER_MAPS.dark) + "/style.json?key=" + encodeURIComponent(key);
}

/** Dernier recours : tuiles raster (aucun style vectoriel à charger). */
export function rasterFallbackStyle(name) {
  if (name === "satellite") {
    return {
      version: 8,
      sources: {
        sat: { type: "raster", tiles: [ESRI_IMAGERY], tileSize: 256, maxzoom: 19, attribution: "Imagerie © Esri, Maxar, Earthstar Geographics" },
        places: { type: "raster", tiles: [ESRI_PLACES], tileSize: 256, maxzoom: 19 }
      },
      layers: [{ id: "sat", type: "raster", source: "sat" }, { id: "places", type: "raster", source: "places" }]
    };
  }
  const tiles = name === "plan"
    ? ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"]
    : ["https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png", "https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png"];
  return {
    version: 8,
    sources: { base: { type: "raster", tiles, tileSize: 256, maxzoom: 19, attribution: "© OpenStreetMap contributors" + (name === "plan" ? "" : " © CARTO") } },
    layers: [{ id: "base", type: "raster", source: "base" }]
  };
}

/**
 * Style Dark Matter embarqué, rebranché sur les tuiles et polices libres d’OpenFreeMap
 * (la clé MapTiler n’est pas nécessaire pour ce repli).
 */
export function prepareDarkMatter(original) {
  const style = JSON.parse(JSON.stringify(original));
  style.sources = { openmaptiles: { type: "vector", url: OPENMAPTILES_TILEJSON, attribution: OPENMAPTILES_ATTRIBUTION } };
  style.glyphs = OPENMAPTILES_GLYPHS;
  delete style.sprite;
  for (const layer of style.layers || []) {
    if (layer.layout && layer.layout["text-font"]) {
      layer.layout["text-font"] = JSON.stringify(layer.layout["text-font"]).includes("Italic") ? ["Noto Sans Italic"] : ["Noto Sans Regular"];
    }
    if (layer.paint && layer.paint["fill-pattern"]) delete layer.paint["fill-pattern"];
  }
  return style;
}

/**
 * Style de repli (niveau 1) : Dark Matter embarqué pour « Sombre », OpenFreeMap pour « Plan »,
 * Esri pour « Satellite ». `loadJson` charge le style embarqué ; en cas d’échec, tuiles raster.
 */
export async function fallbackStyle(name, loadJson) {
  if (name === "dark") {
    try { return prepareDarkMatter(await loadJson(DARK_MATTER_URL)); } catch (error) { return rasterFallbackStyle("dark"); }
  }
  if (name === "plan") return OPENFREEMAP_LIBERTY;
  return rasterFallbackStyle("satellite");
}

/**
 * Où ajouter les bâtiments 3D dans un style chargé ?
 * - déjà des extrusions dans le style → rien à ajouter ;
 * - une couche « building » vectorielle (schéma OpenMapTiles) → on réutilise sa source ;
 * - sinon (satellite, tuiles raster) → pas de bâtiments.
 * Les bâtiments sont insérés sous la première couche de texte pour que les noms restent lisibles.
 */
export function findBuildingTarget(style) {
  const layers = (style && style.layers) || [];
  if (layers.some(l => l.type === "fill-extrusion")) return { has3d: true };
  const building = layers.find(l => l["source-layer"] === "building" && l.source);
  if (!building) return { has3d: false, source: null };
  const firstSymbol = layers.find(l => l.type === "symbol");
  return { has3d: false, source: building.source, sourceLayer: "building", beforeId: firstSymbol ? firstSymbol.id : undefined };
}

export const BUILDINGS_LAYER_ID = "spaniel-3d-buildings";

/** Couche d’extrusion des bâtiments (hauteurs OpenMapTiles : render_height / render_min_height). */
export function buildingLayerSpec({ source, sourceLayer = "building" }, theme = "light") {
  return {
    id: BUILDINGS_LAYER_ID,
    type: "fill-extrusion",
    source,
    "source-layer": sourceLayer,
    minzoom: 14,
    paint: {
      "fill-extrusion-color": theme === "dark" ? "#3b4452" : "#d8d2c8",
      "fill-extrusion-height": ["to-number", ["coalesce", ["get", "render_height"], ["get", "height"], 8]],
      "fill-extrusion-base": ["to-number", ["coalesce", ["get", "render_min_height"], ["get", "min_height"], 0]],
      "fill-extrusion-opacity": 0.86,
      "fill-extrusion-vertical-gradient": true
    }
  };
}
