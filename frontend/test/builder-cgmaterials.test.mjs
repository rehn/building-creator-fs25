// The realistic built-in materials (Lars, 2026-12-16): PBR maps from ambientCG (CC0) in public/materials/<AssetId>/{color,normal,rough}.jpg.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { CG_MATERIALS, cgTextureId, parseCgTextureId, cgMapUrls } from "../src/builder/cgMaterials.mjs";
import { sanitize } from "../src/builder/model.mjs";
import { standardParams } from "../src/builder/materialLook.mjs";
import { atlasLayout, atlasPixels } from "../src/builder/atlas.mjs";

test("every listed material has its three maps in public/materials, and a label, a size and a metalness", () => {
  assert.ok(CG_MATERIALS.length >= 15);
  for (const m of CG_MATERIALS) {
    for (const f of ["color", "normal", "rough"]) assert.ok(existsSync(new URL(`../public/materials/${m.asset}/${f}.jpg`, import.meta.url)), `${m.asset}/${f}.jpg`);
    assert.ok(m.label && m.meters > 0 && m.metalness >= 0 && m.metalness <= 1, m.asset);
  }
  assert.equal(new Set(CG_MATERIALS.map(m => m.asset)).size, CG_MATERIALS.length);
});

test("the texture id of a material says which it is, and a material row keeps it (a plain id, lower case and digits)", () => {
  const m = CG_MATERIALS[0], id = cgTextureId(m.asset);
  assert.match(id, /^cg[a-z0-9]+$/);
  assert.equal(parseCgTextureId(id).asset, m.asset);
  assert.equal(parseCgTextureId("sysconcrete888888"), null);
  assert.equal(parseCgTextureId("cgnothing"), null);
  assert.equal(sanitize({materials: [{texture: {id, meters: 1}}]}).materials[0].texture.id, id);
});

test("in the atlas a material with a roughness map gets its shine from the map (smoothness = 1 - roughness), the row's shine is not used", () => {
  const n = 4, flat = v => { const a = new Uint8ClampedArray(n * n * 4); for (let i = 0; i < n * n; i++) a.set([v, v, v, 255], i * 4); return a; };
  const id = cgTextureId(CG_MATERIALS[0].asset);
  const m = sanitize({materials: [{texture: {id, meters: 1}, smoothness: 0.9, metalness: 0.5}], parts: [{faces: {pz: 1}}]});
  const L = atlasLayout(m, {width: 4}), t = L.rows.find(r => r.kind === "texture");
  const px = atlasPixels(L, () => ({size: n, diffuse: flat(100), normal: flat(128), rough: flat(51)}));
  const o = ((t.y + 1) * L.width + 1) * 4;
  assert.deepEqual([...px.specular.slice(o, o + 4)], [204, 255, 128, 255], "R = 255 * (1 - 51/255), G no occlusion, B the row's metal");
});

test("the view gives its textures a userData of their own (three r128's Texture has none; a browser check found the realistic materials failing to load without it)", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../src/builder/view.mjs", import.meta.url), "utf8");
  assert.match(src, /tex\.userData = \{\}/);
});

/* tint and roughness: a realistic material can be coloured by its row colour and made rougher or glossier than its own map says */
const flatMap = (n, rgb) => { const a = new Uint8ClampedArray(n * n * 4); for (let i = 0; i < n * n; i++) a.set([...rgb, 255], i * 4); return a; };
const cgPixel = extra => {
  const id = cgTextureId(CG_MATERIALS[0].asset), n = 4;
  const m = sanitize({materials: [{texture: {id, meters: 1}, color: "#ff8000", ...extra}], parts: [{faces: {pz: 1}}]});
  const L = atlasLayout(m, {width: 4}), t = L.rows.find(r => r.kind === "texture");
  const px = atlasPixels(L, () => ({size: n, diffuse: flatMap(n, [200, 200, 200]), normal: flatMap(n, [128, 128, 255]), rough: flatMap(n, [100, 100, 100])}));
  const o = ((t.y + 1) * L.width + 1) * 4;
  return {diffuse: [...px.diffuse.slice(o, o + 4)], specular: [...px.specular.slice(o, o + 4)]};
};

test("a material row has tint (off) and roughness (a factor 0 to 2, 1 to start with)", () => {
  const m = sanitize({materials: [{}, {tint: true, roughness: 0.5}, {tint: "yes", roughness: 9}, {roughness: -1}, {roughness: "x"}]});
  assert.deepEqual(m.materials.map(x => [x.tint, x.roughness]), [[false, 1], [true, 0.5], [false, 2], [false, 0], [false, 1]]);
});

test("atlas: without tint the picture is as it is, with tint it is multiplied by the row colour", () => {
  assert.deepEqual(cgPixel({}).diffuse, [200, 200, 200, 255]);
  assert.deepEqual(cgPixel({tint: true}).diffuse, [200, 100, 0, 255]);
});

test("atlas: the roughness factor scales the roughness of the map (shine = 1 - roughness * factor)", () => {
  assert.equal(cgPixel({}).specular[0], 155);
  assert.equal(cgPixel({roughness: 2}).specular[0], 55);
  assert.equal(cgPixel({roughness: 0}).specular[0], 255);
  assert.equal(cgPixel({roughness: 3}).specular[0], 55, "clamped to 2");
});

test("atlas: tint and roughness make a row of their own", () => {
  const id = cgTextureId(CG_MATERIALS[0].asset), t = {id, meters: 1};
  const m = sanitize({materials: [{texture: t}, {texture: t, tint: true, color: "#ff0000"}, {texture: t, roughness: 0.5}], parts: [{faces: {px: 1, nx: 2, py: 3}}]});
  assert.equal(atlasLayout(m, {width: 64}).rows.filter(r => r.kind === "texture").length, 3);
});

/* metalness maps: a material that has one gets its blue channel from the map, times the row's Metal slider */
test("the materials that have a metalness map say so, and the map is there (and only then)", () => {
  assert.ok(CG_MATERIALS.some(m => m.metalMap));
  for (const m of CG_MATERIALS) assert.equal(existsSync(new URL(`../public/materials/${m.asset}/metal.jpg`, import.meta.url)), !!m.metalMap, m.asset);
  assert.match(cgMapUrls("Metal032").metal, /\/materials\/Metal032\/metal\.jpg$/);
});

test("atlas: with a metalness map the specular blue is the map times the row's metal, without one it is the row's metal", () => {
  const n = 4, id = cgTextureId(CG_MATERIALS[0].asset);
  const at = (metalness, metal) => {
    const m = sanitize({materials: [{texture: {id, meters: 1}, metalness}], parts: [{faces: {pz: 1}}]});
    const L = atlasLayout(m, {width: 4}), t = L.rows.find(r => r.kind === "texture");
    const px = atlasPixels(L, () => ({size: n, diffuse: flatMap(n, [200, 200, 200]), normal: flatMap(n, [128, 128, 255]), rough: flatMap(n, [100, 100, 100]), ...(metal ? {metal: flatMap(n, [metal, metal, metal])} : {})}));
    return px.specular[((t.y + 1) * L.width + 1) * 4 + 2];
  };
  assert.equal(at(0.5, null), 128);
  assert.equal(at(1, 200), 200);
  assert.equal(at(0.5, 200), 100);
  assert.equal(at(0, 200), 0);
});

test("the look of a material (view and preview) gives a metalness map to the material", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../src/builder/materialLook.mjs", import.meta.url), "utf8");
  assert.match(src, /metalnessMap/);
});

/* ambient occlusion maps: the specular green is the map (255 = open), softened by the row's occlusion (0 = off, 1 = the map) */
test("the materials that have an occlusion map say so, and the map is there (and only then)", () => {
  assert.ok(CG_MATERIALS.some(m => m.aoMap));
  for (const m of CG_MATERIALS) assert.equal(existsSync(new URL(`../public/materials/${m.asset}/ao.jpg`, import.meta.url)), !!m.aoMap, m.asset);
  assert.match(cgMapUrls("Bricks059").ao, /\/materials\/Bricks059\/ao\.jpg$/);
});

test("a material row has occlusion, 0 to 1 (1 to start with)", () => {
  const m = sanitize({materials: [{}, {occlusion: 0.4}, {occlusion: 9}, {occlusion: -1}, {occlusion: "x"}]});
  assert.deepEqual(m.materials.map(x => x.occlusion), [1, 0.4, 1, 0, 1]);
});

test("atlas: with an occlusion map the specular green is the map, softened by the row's occlusion; without one it stays 255", () => {
  const n = 4, id = cgTextureId(CG_MATERIALS[0].asset);
  const at = (occlusion, ao) => {
    const m = sanitize({materials: [{texture: {id, meters: 1}, occlusion}], parts: [{faces: {pz: 1}}]});
    const L = atlasLayout(m, {width: 4}), t = L.rows.find(r => r.kind === "texture");
    const px = atlasPixels(L, () => ({size: n, diffuse: flatMap(n, [200, 200, 200]), normal: flatMap(n, [128, 128, 255]), rough: flatMap(n, [100, 100, 100]), ...(ao ? {ao: flatMap(n, [ao, ao, ao])} : {})}));
    return px.specular[((t.y + 1) * L.width + 1) * 4 + 1];
  };
  assert.equal(at(1, null), 255);
  assert.equal(at(1, 100), 100);
  assert.equal(at(0.5, 100), 178);
  assert.equal(at(0, 100), 255);
});

test("the look of a material gives an occlusion map and its strength to the view", () => {
  const map = {userData: {rough: {}, ao: {a: 1}}}, p = standardParams({color: "#fff", smoothness: 0.3, metalness: 0, roughness: 1, tint: false, occlusion: 0.5}, map, "#000");
  assert.deepEqual(p.aoMap, {a: 1}); assert.equal(p.aoMapIntensity, 0.5);
  assert.equal(standardParams(null, {userData: {}}, "#000").aoMap, undefined);
});

/* 2K maps: the export can use them (the view keeps the 1K ones) */
test("every material also has 2K maps in public/materials/<asset>/2k, the metalness and occlusion maps only where the 1K set has them", () => {
  for (const m of CG_MATERIALS) {
    for (const f of ["color", "normal", "rough"]) assert.ok(existsSync(new URL(`../public/materials/${m.asset}/2k/${f}.jpg`, import.meta.url)), `${m.asset}/2k/${f}.jpg`);
    assert.equal(existsSync(new URL(`../public/materials/${m.asset}/2k/metal.jpg`, import.meta.url)), !!m.metalMap, m.asset + " metal");
    assert.equal(existsSync(new URL(`../public/materials/${m.asset}/2k/ao.jpg`, import.meta.url)), !!m.aoMap, m.asset + " ao");
  }
});

test("cgMapUrls gives the 1K maps, or the 2K ones when asked", () => {
  assert.equal(cgMapUrls("Bricks059").color, "/materials/Bricks059/color.jpg");
  const u = cgMapUrls("Bricks059", "2k");
  assert.deepEqual([u.color, u.normal, u.rough, u.metal, u.ao].map(x => x.replace("/materials/Bricks059/", "")), ["2k/color.jpg", "2k/normal.jpg", "2k/rough.jpg", "2k/metal.jpg", "2k/ao.jpg"]);
});
