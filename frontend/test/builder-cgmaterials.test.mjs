// The realistic built-in materials (Lars, 2026-12-16): PBR maps from ambientCG (CC0) in public/materials/<AssetId>/{color,normal,rough}.jpg.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { CG_MATERIALS, cgTextureId, parseCgTextureId } from "../src/builder/cgMaterials.mjs";
import { sanitize } from "../src/builder/model.mjs";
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
