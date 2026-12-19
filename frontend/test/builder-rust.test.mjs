// Rust the same way as dirt and moss (Lars, 2026-12-19). The game's buildingShader has two layers (mask red: moss, mask blue: dirt), so rust takes the layer that is free and brings its own picture for it
// (a rust texture of ours in place of the game's dirt or moss picture); with dirt, moss and rust all on one prop, rust and dirt share a layer. Pure, no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitize, addPart, addMaterial, setFaceMaterial } from "../src/builder/model.mjs";
import { weatherProfiles, weatherBounds, weatherMaskPixels, BAND_WIDTH, weatherShader } from "../src/builder/weatherMask.mjs";
import { rustPicture } from "../src/builder/weathering.mjs";
import { exportI3dAtlas, atlasFiles, atlasDdsFiles } from "../src/builder/atlas.mjs";
import { decodeDds } from "../src/editor/dds.mjs";

const model = (...rows) => {
  let m = sanitize({});
  for (const r of rows) m = addMaterial(m, {name: "m", color: "#887766", ...r});
  m = addPart(m, {shape: "box", w: 5, h: 3, d: 0.2});
  return setFaceMaterial(m, 1, "pz", 1);
};
const at = (img, band, x, y) => { const o = ((img.height - 1 - y) * img.width + band * BAND_WIDTH + x) * 4; return [img.rgba[o], img.rgba[o + 1], img.rgba[o + 2]]; };

test("a material row keeps rust as metres of reach like dirt and moss (0 none, at most 10)", () => {
  assert.deepEqual(sanitize({materials: [{rust: 0.4}, {rust: 50}, {rust: -1}, {}]}).materials.map(r => r.rust), [0.4, 10, 0, 0]);
});

test("the layers: without rust as before; rust takes the dirt layer when nothing has dirt, the moss layer when something has dirt but nothing moss, and shares the dirt layer when all three are on", () => {
  assert.deepEqual(weatherProfiles(model({dirt: 0.5, moss: 1})).plan, {dirt: "dirt", moss: "moss", shared: false, rust: false});
  assert.deepEqual(weatherProfiles(model({rust: 0.5})).plan, {dirt: "rust", moss: "moss", shared: false, rust: true});
  assert.deepEqual(weatherProfiles(model({rust: 0.5, moss: 1})).plan, {dirt: "rust", moss: "moss", shared: false, rust: true});
  assert.deepEqual(weatherProfiles(model({dirt: 0.3}, {rust: 0.5})).plan, {dirt: "dirt", moss: "rust", shared: false, rust: true});
  assert.deepEqual(weatherProfiles(model({dirt: 0.3}, {moss: 1}, {rust: 0.5})).plan, {dirt: "rust", moss: "moss", shared: true, rust: true});
});

test("the bands carry the reach of the layer the effect is on", () => {
  assert.deepEqual(weatherProfiles(model({rust: 0.5})).bands, [{dirt: 0, moss: 0}, {dirt: 0.5, moss: 0}], "rust on the dirt layer");
  assert.deepEqual(weatherProfiles(model({dirt: 0.3}, {rust: 0.5})).bands, [{dirt: 0, moss: 0}, {dirt: 0.3, moss: 0}, {dirt: 0, moss: 0.5}], "rust on the moss layer");
  assert.deepEqual(weatherProfiles(model({dirt: 0.3, rust: 0.5}, {moss: 1})).bands, [{dirt: 0, moss: 0}, {dirt: 0.5, moss: 0}, {dirt: 0, moss: 1}], "shared: the longer reach of dirt and rust");
});

test("the mask has rust where the plan says: the blue channel when rust is on the dirt layer", () => {
  const m = model({rust: 0.6}), p = weatherProfiles(m), img = weatherMaskPixels(p, weatherBounds(m));
  let foot = 0; for (let x = 0; x < BAND_WIDTH; x++) { foot += at(img, 1, x, 1)[2]; assert.equal(at(img, 1, x, 1)[0], 0); }
  assert.ok(foot / BAND_WIDTH > 180);
});

test("rustPicture: 512 square, opaque, rust coloured (red over blue), the same twice, and it tiles (the edges meet)", () => {
  const a = rustPicture(), b = rustPicture(), N = a.size;
  assert.equal(N, 512); assert.equal(a.rgba.length, N * N * 4); assert.deepEqual(a.rgba, b.rgba);
  let r = 0, bl = 0, alpha = 0; for (let i = 0; i < a.rgba.length; i += 4 * 61) { r += a.rgba[i]; bl += a.rgba[i + 2]; alpha += a.rgba[i + 3] === 255 ? 1 : 0; }
  const n = Math.ceil(a.rgba.length / (4 * 61)); assert.equal(alpha, n); assert.ok(r > bl * 1.8, "red clearly over blue");
  const px = (x, y) => a.rgba[(y * N + x) * 4], seam = [], inner = [];
  for (let y = 0; y < N; y += 5) { seam.push(Math.abs(px(0, y) - px(N - 1, y))); inner.push(Math.abs(px(100, y) - px(101, y))); }
  const mean = v => v.reduce((s, x) => s + x, 0) / v.length;
  assert.ok(mean(seam) < mean(inner) * 2 + 3, `the seam is no harder than any other step: ${mean(seam)} vs ${mean(inner)}`);
});

test("the export: rust on the dirt layer brings our picture as mDirtDiffuse and keeps the game's moss; on the moss layer the other way round; the picture is a file of the atlas", () => {
  const dirtLayer = exportI3dAtlas(model({rust: 0.5}), {name: "w"}).i3d;
  assert.match(dirtLayer, /<Custommap name="mDirtDiffuse" fileId="(\d+)"\/>/); assert.match(dirtLayer, /textures\/w_rust\.dds/); assert.match(dirtLayer, /mapMoss_diffuse\.png/); assert.doesNotMatch(dirtLayer, /mapDirt_diffuse/);
  const mossLayer = exportI3dAtlas(model({dirt: 0.3}, {rust: 0.5}), {name: "w"}).i3d;
  assert.match(mossLayer, /mapDirt_diffuse\.png/); assert.doesNotMatch(mossLayer, /mapMoss_diffuse/);
  const id = /<Custommap name="mMossDiffuse" fileId="(\d+)"\/>/.exec(mossLayer)[1];
  assert.match(mossLayer, new RegExp(`<File fileId="${id}" filename="textures/w_rust\\.dds"/>`));
  const plain = exportI3dAtlas(model({dirt: 0.5}), {name: "w"}).i3d;
  assert.doesNotMatch(plain, /rust/); assert.match(plain, /mapDirt_diffuse/); assert.match(plain, /mapMoss_diffuse/);
});

test("atlasFiles names the rust picture when the plan has rust, atlasDdsFiles makes it", () => {
  const out = exportI3dAtlas(model({rust: 0.5}), {name: "w"}), files = atlasFiles("w", out.layout.weather), dds = atlasDdsFiles(out.layout, () => null);
  assert.deepEqual(Object.keys(files), ["diffuse", "normal", "specular", "mask", "rust"]);
  const d = decodeDds(dds.rust); assert.equal(d.width, 512); assert.equal(d.height, 512);
  assert.deepEqual(Object.keys(atlasFiles("w", true)), ["diffuse", "normal", "specular", "mask"]);
  assert.equal(atlasDdsFiles(exportI3dAtlas(model({dirt: 0.5}), {name: "w"}).layout, () => null).rust, undefined);
});

test("the preview shader takes the colours of the two layers", () => {
  const shader = {uniforms: {}, vertexShader: "#include <common>\n#include <begin_vertex>\n", fragmentShader: "#include <common>\n#include <map_fragment>\n#include <roughnessmap_fragment>\n"};
  weatherShader(shader, {value: "T"}, {red: [1, 0, 0], blue: [0, 0, 1]});
  assert.match(shader.fragmentShader, /vec3 mossColor = vec3\(1\.0, 0\.0, 0\.0\) \* grain/); assert.match(shader.fragmentShader, /vec3 dirtColor = vec3\(0\.0, 0\.0, 1\.0\) \* grain/);
});

test("the page: the row has a Rust field, the note says when rust and dirt share a layer, the view and the zip take the picture", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8"), page = readFileSync(new URL("../src/app/builder/[id]/page.tsx", import.meta.url), "utf8"), view = readFileSync(new URL("../src/builder/view.mjs", import.meta.url), "utf8");
  assert.match(src, /Rust up to/); assert.match(src, /weatherPlan\?\.shared/); assert.match(page, /dds\.rust/); assert.match(view, /plan/);
});
