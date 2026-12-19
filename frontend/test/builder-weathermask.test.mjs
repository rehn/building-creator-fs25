// Dirt and moss in the game's way (Lars, 2026-12-19: a soft fade at the foot of a wall): the game's buildingShader lerps a face towards a dirt picture and a moss picture by a mask map on the second uv set
// (R moss, B dirt, G occlusion). We give every vertex a second uv from its place in the prop (along the walls, and its height) and bake a mask that is thick at the foot and thins out upwards. The same
// pieces feed the preview in the editor and the export. Pure, no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitize, addPart, addMaterial, updateMaterial, setFaceMaterial, partMesh, faceOfTriangle, partFaces } from "../src/builder/model.mjs";
import { weatherProfiles, weatherBounds, weatherUv, weatherMaskPixels, weatherMask, BAND_WIDTH, MAX_BANDS, weatherShader, bandCount } from "../src/builder/weatherMask.mjs";

const wall = (rowExtra = {}) => {
  let m = addMaterial(sanitize({}), {name: "Sheet", color: "#888888", ...rowExtra});
  m = addPart(m, {shape: "box", w: 6, h: 3, d: 0.2, x: 0, y: 0, z: 0});
  return setFaceMaterial(m, 1, "pz", 1);
};
const at = (img, band, x, y) => { const o = ((img.height - 1 - Math.round(y)) * img.width + band * BAND_WIDTH + x) * 4; return [img.rgba[o], img.rgba[o + 1], img.rgba[o + 2]]; };

test("a material row keeps dirt and moss as metres of reach (0 is none, at most 10, default none)", () => {
  const m = sanitize({materials: [{dirt: 0.6, moss: 1.2}, {dirt: 99, moss: -3}, {}]});
  assert.deepEqual(m.materials.map(r => [r.dirt, r.moss]), [[0.6, 1.2], [10, 0], [0, 0]]);
});

test("weatherMask: 1 at the foot, thinning out upwards, 0 well above the reach, never below 0 or above 1; no reach, no mask; the same twice", () => {
  const s = (y, a = 0.3) => weatherMask(y, a, 0.6, 1);
  assert.ok(s(0) > 0.7, `the foot: ${s(0)}`);
  assert.equal(s(1.5), 0); assert.equal(s(3), 0);
  const avg = y => { let t = 0; for (let i = 0; i < 40; i++) t += s(y, i * 0.37); return t / 40; };
  assert.ok(avg(0.05) > avg(0.3) && avg(0.3) > avg(0.7), "less and less higher up");
  for (let i = 0; i < 200; i++) { const v = weatherMask(i * 0.013, i * 0.7, 0.6, 2); assert.ok(v >= 0 && v <= 1); }
  assert.equal(weatherMask(0, 0, 0, 1), 0); assert.equal(s(0.2), s(0.2));
});

test("profiles: every different pair of reaches is a band after the empty one; rows with the same pair share a band; none for a project without weather", () => {
  assert.equal(weatherProfiles(wall()), null);
  let m = wall({dirt: 0.5}); m = addMaterial(m, {name: "Roof", color: "#aa0000", dirt: 0.5}); m = addMaterial(m, {name: "Moss", color: "#00aa00", moss: 1});
  const p = weatherProfiles(m);
  assert.deepEqual(p.bands, [{dirt: 0, moss: 0}, {dirt: 0.5, moss: 0}, {dirt: 0, moss: 1}]);
  assert.equal(p.bandOf(m.materials[0]), 1); assert.equal(p.bandOf(m.materials[1]), 1); assert.equal(p.bandOf(m.materials[2]), 2); assert.equal(p.bandOf(null), 0);
});

test("there are at most MAX_BANDS bands: the rest get the empty one", () => {
  let m = sanitize({});
  for (let i = 0; i < MAX_BANDS + 3; i++) m = addMaterial(m, {name: "m" + i, color: "#888888", dirt: 0.1 + i * 0.1});
  const p = weatherProfiles(m);
  assert.equal(p.bands.length, MAX_BANDS); assert.equal(p.bandOf(m.materials[MAX_BANDS + 1]), 0);
});

test("the second uv: u inside the band of the face's material, v the height as a share of the prop's height; faces without weather in the empty band", () => {
  const m = wall({dirt: 0.5}), p = weatherProfiles(m), b = weatherBounds(m), part = m.parts[0];
  assert.ok(Math.abs(b.h - 3) < 1e-6 && b.len > 6);
  const uv = weatherUv(m, part, p, b), g = partMesh(part), names = faceOfTriangle(part), n = p.bands.length;
  assert.equal(uv.length, g.uv.length);
  names.forEach((f, t) => { for (let k = 0; k < 3; k++) {
    const v = g.i[t * 3 + k], u = uv[v * 2], band = Math.floor(u * n), want = f === "pz" ? 1 : 0;
    assert.equal(band, want, `${f}: band ${band}`); assert.ok(uv[v * 2 + 1] >= 0 && uv[v * 2 + 1] <= 1);
  } });
  const ys = new Map(); names.forEach((f, t) => { if (f === "pz") for (let k = 0; k < 3; k++) { const v = g.i[t * 3 + k]; ys.set(g.p[v * 3 + 1], uv[v * 2 + 1]); } });
  const keys = [...ys.keys()].sort((a, c) => a - c);
  assert.ok(ys.get(keys[0]) < 0.01 && ys.get(keys[keys.length - 1]) > 0.99 && keys.length === 2, "the foot of the wall is v 0, the top v 1");
});

test("the mask: the empty band is all zero with open occlusion; a dirt band is thick at the foot (blue) and gone at the top, moss is in red; the picture is image-ordered (top row first)", () => {
  let m = wall({dirt: 0.5, moss: 0}); m = addMaterial(m, {name: "Moss", color: "#00aa00", moss: 1});
  const p = weatherProfiles(m), b = weatherBounds(m), img = weatherMaskPixels(p, b);
  assert.equal(p.bands.length, 3); assert.equal(img.width, BAND_WIDTH * 4, "3 bands: a picture of 4, a power of two wide"); assert.equal(img.rgba.length, img.width * img.height * 4);
  for (let y = 0; y < img.height; y += 41) for (let x = 0; x < BAND_WIDTH; x += 17) assert.deepEqual(at(img, 0, x, y), [0, 255, 0], "the empty band");
  let foot = 0, top = 0;
  for (let x = 0; x < BAND_WIDTH; x++) { foot += at(img, 1, x, 1)[2]; top += at(img, 1, x, img.height - 2)[2]; assert.equal(at(img, 1, x, 5)[0], 0, "no moss in the dirt band"); }
  assert.ok(foot / BAND_WIDTH > 180, `foot ${foot / BAND_WIDTH}`); assert.equal(top, 0);
  let mossFoot = 0; for (let x = 0; x < BAND_WIDTH; x++) { mossFoot += at(img, 2, x, 1)[0]; assert.equal(at(img, 2, x, 1)[2], 0, "no dirt in the moss band"); }
  assert.ok(mossFoot / BAND_WIDTH > 180);
});

test("the preview shader: the vertex shader passes the mask uv and the place on, the fragment shader mixes the colour towards moss and then dirt and makes it rougher", () => {
  const shader = {uniforms: {}, vertexShader: "#include <common>\n#include <begin_vertex>\n", fragmentShader: "#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>\n"};
  weatherShader(shader, {value: "TEX"});
  assert.equal(shader.uniforms.weatherMaskMap.value, "TEX");
  assert.match(shader.vertexShader, /attribute vec2 maskUv/); assert.match(shader.vertexShader, /vMaskUv = maskUv/);
  assert.match(shader.fragmentShader, /uniform sampler2D weatherMaskMap/); assert.match(shader.fragmentShader, /mix\(diffuseColor\.rgb, mossColor, wm\.r\)/); assert.match(shader.fragmentShader, /mix\(diffuseColor\.rgb, dirtColor, wm\.b\)/);
  assert.match(shader.fragmentShader, /roughnessFactor = mix\(roughnessFactor/);
});

test("the editor view draws it and the material card has the two fields", () => {
  const view = readFileSync(new URL("../src/builder/view.mjs", import.meta.url), "utf8"), src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  assert.match(view, /weatherShader/); assert.match(view, /maskUv/); assert.match(view, /weatherProfiles/);
  assert.match(src, /Dirt up to/); assert.match(src, /Moss up to/);
});
