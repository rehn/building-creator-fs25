// How a material row is drawn (builder/materialLook.mjs), shared by the part view and the material preview.
import { test } from "node:test";
import assert from "node:assert/strict";
import { standardParams } from "../src/builder/materialLook.mjs";

const row = extra => ({color: "#ff8000", smoothness: 0.3, metalness: 0, tint: false, roughness: 1, ...extra});
const tex = userData => ({userData});

test("a face without a texture is drawn in its colour, with the row's shine and metal", () => {
  const p = standardParams(row({smoothness: 0.8, metalness: 1}), null, "#123456");
  assert.equal(p.color, "#123456"); assert.equal(p.map, undefined);
  assert.ok(Math.abs(p.roughness - 0.2) < 1e-9); assert.equal(p.metalness, 1);
  assert.equal(standardParams(null, null, "#abcdef").metalness, 0);
});

test("a realistic material: its maps, the roughness factor and the metal; the row's colour only when tinted", () => {
  const maps = {normal: {n: 1}, rough: {r: 1}, metal: {m: 1}}, map = tex(maps);
  const p = standardParams(row({roughness: 1.5, metalness: 0.5}), map, "#000000");
  assert.deepEqual([p.map, p.normalMap, p.roughnessMap, p.metalnessMap], [map, maps.normal, maps.rough, maps.metal]);
  assert.equal(p.roughness, 1.5); assert.equal(p.metalness, 0.5); assert.equal(p.color, undefined);
  assert.equal(standardParams(row({tint: true}), map, "#000000").color, "#ff8000");
});

test("a texture without a roughness map (a surface or one of the user's) is not tinted and takes the row's shine", () => {
  const map = tex({}), p = standardParams(row({tint: true, smoothness: 0.5}), map, "#000000");
  assert.equal(p.color, undefined); assert.equal(p.roughness, 0.5); assert.equal(p.roughnessMap, undefined);
});
