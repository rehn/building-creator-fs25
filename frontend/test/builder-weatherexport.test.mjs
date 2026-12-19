// Dirt and moss in the export (step 2): a second uv set in the meshes, the game's buildingShader on the material with the mask as its mMaskMap, and the mask as a DDS file. NOT tried in the game.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { writeShapes, readShapes } from "../src/editor/shapes.mjs";
import { I3dDoc, tg, shape } from "../src/editor/i3d.mjs";
import { sanitize, addPart, addMaterial, setFaceMaterial } from "../src/builder/model.mjs";
import { exportI3dAtlas, atlasFiles, atlasDdsFiles, atlasLayout } from "../src/builder/atlas.mjs";
import { BAND_WIDTH, MASK_HEIGHT } from "../src/builder/weatherMask.mjs";
import { decodeDds } from "../src/editor/dds.mjs";

const tri = {p: [0, 0, 0, 1, 0, 0, 0, 1, 0], n: [0, 0, 1, 0, 0, 1, 0, 0, 1], uv: [0, 0, 1, 0, 0, 1], i: [0, 1, 2]};

test("the binary shapes can have a second uv set: written and read back, with a density for each set", () => {
  const [s] = readShapes(writeShapes([{id: 1, name: "a", positions: tri.p, normals: tri.n, uv: tri.uv, uv2: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6], indices: tri.i, usage: 0, tangents: true}]));
  assert.equal(s.uv.length, 12);
  assert.deepEqual([...s.uv.slice(0, 6)], tri.uv);
  assert.deepEqual([...s.uv.slice(6)].map(x => Math.round(x * 10) / 10), [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]);
  assert.equal(s.subsets[0].density.length, 2);
  const [one] = readShapes(writeShapes([{id: 1, name: "a", positions: tri.p, normals: tri.n, uv: tri.uv, indices: tri.i, usage: 0, tangents: true}]));
  assert.equal(one.uv.length, 6); assert.equal(one.subsets[0].density.length, 1);
});

test("the i3d writes a second uv set as uv1 and t1 in the XML meshes, and a material can name a shader, parameters and custom maps", () => {
  const doc = new I3dDoc(), id = doc.shape("a", {...tri}, {uv2: [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]});
  const shaderFile = doc.file("$data/shaders/buildingShader.xml");
  doc.material("m", {customShaderId: shaderFile}, [["Texture", "t_diffuse.dds"], ["Custommap", "t_mask.dds", {name: "mMaskMap"}]], {parameters: [["dirtMossMix", "1 1"]]});
  const xml = doc.write(tg("root", [0, 0, 0], [shape("a", {shapeId: id, materialIds: 1})]), {name: "x"});
  assert.match(xml, /<Vertices count="3" normal="true" uv0="true" uv1="true">/); assert.match(xml, /t1="0\.1 0\.2"/);
  assert.match(xml, /customShaderId="1"/); assert.match(xml, /<CustomParameter name="dirtMossMix" value="1 1"\/>/); assert.match(xml, /<Custommap name="mMaskMap" fileId="3"\/>/);
});

const wallModel = (row = {dirt: 0.6}) => {
  let m = addMaterial(sanitize({}), {name: "Sheet", color: "#889988", ...row});
  m = addPart(m, {shape: "box", w: 5, h: 3, d: 0.2});
  return setFaceMaterial(m, 1, "pz", 1);
};

test("a prop with dirt: the atlas material uses the buildingShader with the mask, the game's own dirt and moss pictures and the usual parameters; every mesh has two uv sets", () => {
  const out = exportI3dAtlas(wallModel(), {name: "wall"});
  assert.match(out.i3d, /\$data\/shaders\/buildingShader\.xml/); assert.match(out.i3d, /customShaderId="\d+"/);
  assert.match(out.i3d, /<Custommap name="mMaskMap" fileId="\d+"\/>/); assert.match(out.i3d, /textures\/wall_mask\.dds/);
  assert.match(out.i3d, /mapDirt_diffuse\.png/); assert.match(out.i3d, /mapMoss_diffuse\.png/);
  assert.match(out.i3d, /<CustomParameter name="dirtMossMix" value="1 1"\/>/); assert.match(out.i3d, /<CustomParameter name="dirtMossSmoothness" value="0\.12 0\.12"\/>/);
  assert.match(out.i3d, /<Texture fileId/); assert.match(out.i3d, /<Normalmap fileId/); assert.match(out.i3d, /<Glossmap fileId/);
  const shapes = readShapes(out.shapes).filter(s => !/^collision_/.test(s.name));
  assert.ok(shapes.length > 0);
  for (const s of shapes) { assert.equal(s.uv.length, s.positions.length / 3 * 4, s.name); const second = [...s.uv.slice(s.positions.length / 3 * 2)]; assert.ok(second.every(x => x >= 0 && x <= 1), "inside 0..1"); }
  for (const s of readShapes(out.shapes).filter(s => /^collision_/.test(s.name))) assert.equal(s.uv.length, s.positions.length / 3 * 2, "the collision has one set");
});

test("a prop without dirt or moss is exported as before: no shader, one uv set, no mask file", () => {
  const out = exportI3dAtlas(wallModel({}), {name: "wall"});
  assert.doesNotMatch(out.i3d, /customShaderId/); assert.doesNotMatch(out.i3d, /mask/);
  for (const s of readShapes(out.shapes)) assert.equal(s.uv.length, s.positions.length / 3 * 2);
  assert.equal(out.layout.weather, undefined);
  assert.deepEqual(Object.keys(atlasFiles("wall")), ["diffuse", "normal", "specular"]);
});

test("the mask file: atlasFiles names it when the layout has weather, atlasDdsFiles makes it (a DDS as wide as its bands, a mask picture)", () => {
  const out = exportI3dAtlas(wallModel(), {name: "wall"}), layout = out.layout;
  assert.ok(layout.weather); assert.deepEqual(Object.keys(atlasFiles("wall", true)), ["diffuse", "normal", "specular", "mask"]);
  const dds = atlasDdsFiles(layout, () => null);
  assert.ok(dds.mask instanceof Uint8Array); assert.deepEqual(Object.keys(dds).sort(), ["diffuse", "mask", "normal", "specular"]);
  const d = decodeDds(dds.mask);
  assert.equal(d.width, BAND_WIDTH * layout.weather.profiles.bands.length); assert.equal(d.height, MASK_HEIGHT);
  assert.equal(atlasLayout(sanitize({}), {}).weather, undefined);
});

test("the page, My items and the mod take the mask file along", () => {
  const page = readFileSync(new URL("../src/app/builder/[id]/page.tsx", import.meta.url), "utf8"), item = readFileSync(new URL("../src/builder/item.mjs", import.meta.url), "utf8");
  assert.match(page, /layout\.weather/); assert.match(item, /atlasFiles\(stem, !!atlas\.layout\.weather\)/);
});
