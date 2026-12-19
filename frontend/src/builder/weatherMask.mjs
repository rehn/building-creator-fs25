// Dirt and moss the way the game does it (Lars, 2026-12-19: a soft fade at the foot of a wall). The game's buildingShader (data/shaders/buildingShader.xml) takes a mask map on the second uv set of a mesh and
// lerps the colour towards a dirt picture (mask blue) and a moss picture (mask red), the specular towards a rough one, the occlusion from green; the pictures are the game's own, laid out in the world.
// A material row can ask for dirt and moss (row.dirt, row.moss: how many metres up they reach). Every vertex then gets a second uv from where it is in the prop, and one mask picture for the prop is baked: a
// band for every different pair of reaches (the first band is empty), thick at the foot, thinning out upwards, uneven. The same pieces draw the editor's preview and make the export. Pure, no DOM.
import { partMesh, faceOfTriangle, faceMaterial, placedMesh, sanitize } from "./model.mjs";
import { fbm } from "./weathering.mjs";

export const BAND_WIDTH = 128, MAX_BANDS = 8, MASK_HEIGHT = 512;   // (pixels: the width of one band, the bands the picture has at most, its height)
const clamp01 = v => Math.min(1, Math.max(0, v));
const smoothstep = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** How much dirt (or moss, seed 2) there is at height y metres, `along` metres along the walls: 1 at the foot, thinning out upwards, an uneven edge, gone at about 1.4 times the reach. 0 without a reach. */
export function weatherMask(y, along, reach, seed = 1) {
  if (!(reach > 0)) return 0;
  const n = fbm(along * 0.9, y * 1.6 / Math.max(reach, 0.2) * 0.5, seed * 31);   // (the unevenness is about as tall as the reach)
  const t = (y + (n - 0.5) * reach * 0.9) / reach;
  return clamp01(1 - smoothstep(0.25, 1, t));
}

/** How many bands the mask picture has: the bands rounded up to a power of two (the game wants a picture of 2, 4 or 8 bands to be a power of two wide). */
export function bandCount(profiles) { let n = 1; while (n < profiles.bands.length) n *= 2; return n; }

/**
 * The bands of a project: {bands: [{dirt, moss}] (the first is the empty one), bandOf(row | null), plan}; null when no material row asks for dirt, moss or rust. dirt and moss of a band are the reaches on the
 * game shader's two layers (mask blue, the dirt layer, and mask red, the moss layer). Rust has no layer of its own: plan says what is on each layer: {dirt: "dirt" | "rust", moss: "moss" | "rust", shared, rust}.
 * Rust takes the dirt layer when no row has dirt, else the moss layer when no row has moss, else it shares the dirt layer (the dirt of such a prop looks like rust: shared). More pairs than MAX_BANDS: the rest get the empty band.
 */
export function weatherProfiles(model) {
  const m = sanitize(model), any = k => m.materials.some(r => r[k] > 0), hasDirt = any("dirt"), hasMoss = any("moss"), hasRust = any("rust");
  if (!hasDirt && !hasMoss && !hasRust) return null;
  const plan = {dirt: "dirt", moss: "moss", shared: false, rust: hasRust};
  if (hasRust) { if (!hasDirt) plan.dirt = "rust"; else if (!hasMoss) plan.moss = "rust"; else { plan.dirt = "rust"; plan.shared = true; } }
  const reach = r => ({dirt: plan.dirt === "rust" ? Math.max(r.dirt, r.rust) : r.dirt, moss: plan.moss === "rust" ? r.rust : r.moss});
  const bands = [{dirt: 0, moss: 0}], key = r => { const q = reach(r); return `${q.dirt}|${q.moss}`; }, index = new Map();
  for (const r of m.materials) {
    const q = reach(r);
    if (!(q.dirt > 0 || q.moss > 0) || index.has(key(r)) || bands.length >= MAX_BANDS) continue;
    index.set(key(r), bands.length); bands.push(q);
  }
  return {bands, bandOf: row => (row && index.has(key(row)) ? index.get(key(row)) : 0), plan};
}

/** The box that the second uvs are measured in: {h: the highest point, len: the extent along x plus the extent along z, x0, z0: the lowest x and z}, over every part as it stands in the prop. */
export function weatherBounds(model) {
  const m = sanitize(model), lo = [Infinity, 0, Infinity], hi = [-Infinity, 0, -Infinity];
  for (const p of m.parts) {
    const g = placedMesh(p);
    for (let k = 0; k < g.p.length; k += 3) {
      const x = g.p[k] + p.x, y = g.p[k + 1] + p.y, z = g.p[k + 2] + p.z;
      lo[0] = Math.min(lo[0], x); hi[0] = Math.max(hi[0], x); lo[2] = Math.min(lo[2], z); hi[2] = Math.max(hi[2], z); hi[1] = Math.max(hi[1], y);
    }
  }
  if (lo[0] === Infinity) return {h: 1, len: 1, x0: 0, z0: 0};
  return {h: Math.max(0.01, hi[1]), len: Math.max(0.01, hi[0] - lo[0] + hi[2] - lo[2]), x0: lo[0], z0: lo[2]};
}

/**
 * The second uvs of a part (partMesh order, two numbers a vertex): u inside the band of the vertex's face's material row (a little in from the edges), by how far along the walls it is; v its height as a
 * share of the prop's height. profiles: weatherProfiles(model), bounds: weatherBounds(model).
 */
export function weatherUv(model, part, profiles, bounds) {
  const m = sanitize(model), g = partMesh(part), placed = placedMesh(part), names = faceOfTriangle(part), n = bandCount(profiles), uv = new Array(g.p.length / 3 * 2).fill(0);
  names.forEach((f, t) => {
    const band = profiles.bandOf(faceMaterial(m, part, f));
    for (let k = 0; k < 3; k++) {
      const v = g.i[t * 3 + k], x = placed.p[v * 3] + part.x, y = placed.p[v * 3 + 1] + part.y, z = placed.p[v * 3 + 2] + part.z;
      const along = clamp01(((x - bounds.x0) + (z - bounds.z0)) / bounds.len);
      uv[v * 2] = (band + 0.04 + 0.92 * along) / n;
      uv[v * 2 + 1] = clamp01(y / bounds.h);
    }
  });
  return uv;
}

/** The mask picture as RGBA (image order, the top row first, which is v = 1): {width, height, rgba}. R moss, G open occlusion (255), B dirt. */
export function weatherMaskPixels(profiles, bounds) {
  const n = bandCount(profiles), width = BAND_WIDTH * n, height = MASK_HEIGHT, rgba = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const y = (1 - (row + 0.5) / height) * bounds.h;
    for (let b = 0; b < n; b++) for (let x = 0; x < BAND_WIDTH; x++) {
      const along = ((x + 0.5) / BAND_WIDTH) * bounds.len, o = (row * width + b * BAND_WIDTH + x) * 4, band = profiles.bands[b] ?? {dirt: 0, moss: 0};
      rgba[o] = Math.round(255 * weatherMask(y, along, band.moss, 2));
      rgba[o + 1] = 255;
      rgba[o + 2] = Math.round(255 * weatherMask(y, along, band.dirt, 1));
      rgba[o + 3] = 255;
    }
  }
  return {width, height, rgba};
}

/**
 * Adds the mask to a three.js MeshStandardMaterial's shader (material.onBeforeCompile): the mesh has the attribute maskUv (weatherUv); the colour goes towards moss by the red of the mask and then towards
 * dirt by the blue, as the game's shader does, and the surface gets rougher. The game's own dirt and moss pictures are not used here: this draws flat colours with a little grain, so the look is
 * about right, not the same. maskUniform: {value: the mask texture}.
 */
export function weatherShader(shader, maskUniform, colours = {}) {
  const vec = c => `vec3(${c.map(v => (Number.isInteger(v) ? v.toFixed(1) : String(v))).join(", ")})`, red = colours.red || [0.24, 0.36, 0.12], blue = colours.blue || [0.26, 0.2, 0.14];
  shader.uniforms.weatherMaskMap = maskUniform;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nattribute vec2 maskUv;\nvarying vec2 vMaskUv;\nvarying vec3 vWeatherPos;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMaskUv = maskUv; vWeatherPos = (modelMatrix * vec4(position, 1.0)).xyz;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>
uniform sampler2D weatherMaskMap;
varying vec2 vMaskUv;
varying vec3 vWeatherPos;
float weatherGrain(vec3 p) { return fract(sin(dot(floor(p * 9.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453); }`)
    .replace("#include <map_fragment>", `#include <map_fragment>
  vec3 wm = texture2D(weatherMaskMap, vMaskUv).rgb;
  float grain = 0.8 + 0.4 * weatherGrain(vWeatherPos);
  vec3 mossColor = ${vec(red)} * grain;
  vec3 dirtColor = ${vec(blue)} * grain;
  diffuseColor.rgb = mix(diffuseColor.rgb, mossColor, wm.r);
  diffuseColor.rgb = mix(diffuseColor.rgb, dirtColor, wm.b);`)
    .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
  roughnessFactor = mix(roughnessFactor, 0.88, max(wm.r, wm.b));`);
}
