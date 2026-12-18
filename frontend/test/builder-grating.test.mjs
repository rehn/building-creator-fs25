// Cut-out textures (a grating like the steps of a stair): the game's base shader throws away pixels whose diffuse alpha is under 0.5 (shaders/baseShader.ogsfx, doAlphaTest, in the
// opaque technique), so a texture with alpha 0 in the holes needs no material of its own. Pure, no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { SURFACE_TEXTURES, CUTOUT_TEXTURES, surfaceTextureId, parseSurfaceTextureId, surfaceTextureMaps, surfaceTextureMeters } from "../src/builder/surfaceTextures.mjs";
import { SURFACES } from "../src/editor/surfaces.mjs";
import { sanitize } from "../src/builder/model.mjs";
import { atlasLayout, atlasPixels, atlasDdsFiles } from "../src/builder/atlas.mjs";
import { standardParams } from "../src/builder/materialLook.mjs";
import { readFileSync } from "node:fs";

const alphaOf = maps => { const a = []; for (let i = 3; i < maps.diffuse.length; i += 4) a.push(maps.diffuse[i]); return a; };

test("the cut-outs are listed apart from the surfaces of the buildings, and a surface texture id says which and in what colour", () => {
  assert.deepEqual(SURFACE_TEXTURES.map(s => s.kind).sort(), Object.keys(SURFACES).sort(), "the surfaces of the buildings are as before");
  assert.ok(CUTOUT_TEXTURES.length >= 2);
  for (const c of CUTOUT_TEXTURES) {
    const id = surfaceTextureId(c.kind, "#8899aa");
    assert.match(id, /^sys[a-z0-9]+8899aa$/);
    assert.deepEqual(parseSurfaceTextureId(id), {kind: c.kind, color: "#8899aa"});
    assert.ok(surfaceTextureMeters(c.kind) > 0 && c.label);
    assert.equal(sanitize({materials: [{texture: {id, meters: 1}}]}).materials[0].texture.id, id, "a material row keeps it");
  }
  assert.equal(parseSurfaceTextureId("sysgratingnothing000000"), null);
});

test("a grating's maps: square, bars opaque in the row's colour, holes transparent (and the same colour, so mips do not get dark edges), about the share of holes the bars leave", () => {
  for (const c of CUTOUT_TEXTURES) {
    const m = surfaceTextureMaps(surfaceTextureId(c.kind, "#8899aa")), a = alphaOf(m);
    assert.equal(m.diffuse.length, m.size * m.size * 4); assert.equal(m.normal.length, m.diffuse.length);
    const holes = a.filter(v => v === 0).length / a.length, bars = a.filter(v => v === 255).length / a.length;
    assert.equal(holes + bars, 1, "only 0 and 255");
    assert.ok(holes > 0.3 && holes < 0.9, `${c.kind}: ${holes} of it is holes`);
    for (let i = 0; i < a.length; i += 97) assert.deepEqual([...m.diffuse.slice(i * 4, i * 4 + 3)], [0x88, 0x99, 0xaa], "every pixel, hole or bar, has the colour");
  }
});

test("a grating tiles: a bar runs along the first row and the first column, so a repeat has no seam of its own", () => {
  for (const c of CUTOUT_TEXTURES.filter(c => c.kind.startsWith("grating"))) {
    const m = surfaceTextureMaps(surfaceTextureId(c.kind, "#808080")), a = alphaOf(m), N = m.size;
    for (let k = 0; k < N; k++) { assert.equal(a[k], 255, "the first row"); assert.equal(a[k * N], 255, "the first column"); }
  }
});

test("the atlas keeps the holes: alpha 0 in the diffuse, and the DDS is DXT5 (the game's shader cuts at alpha 0.5)", () => {
  const id = surfaceTextureId(CUTOUT_TEXTURES[0].kind, "#8899aa");
  const m = sanitize({materials: [{texture: {id, meters: 0.5}}], parts: [{shape: "box", w: 1, h: 0.1, d: 0.4, faces: {py: 1}}]});
  const L = atlasLayout(m, {width: 256}), load = i => surfaceTextureMaps(i), px = atlasPixels(L, load), row = L.rows.find(r => r.kind === "texture");
  let holes = 0, bars = 0;
  for (let y = row.y; y < row.y + row.h; y++) for (let x = 0; x < L.width; x++) { const a = px.diffuse[(y * L.width + x) * 4 + 3]; if (a === 0) holes++; else if (a === 255) bars++; }
  assert.ok(holes > 0 && bars > 0);
  const dds = atlasDdsFiles(L, load);
  assert.equal(String.fromCharCode(...dds.diffuse.slice(84, 88)), "DXT5");
});

test("the look of a texture with holes: the material cuts at alpha 0.5 (alphaTest), one without holes does not", () => {
  const row = {color: "#fff", smoothness: 0.3, metalness: 0, roughness: 1, tint: false, occlusion: 1};
  assert.equal(standardParams(row, {userData: {hasAlpha: true}}, "#000").alphaTest, 0.5);
  assert.equal(standardParams(row, {userData: {}}, "#000").alphaTest, undefined);
});

test("the view and the preview note whether a picture has holes", () => {
  for (const f of ["view.mjs", "materialPreview.mjs"]) assert.match(readFileSync(new URL(`../src/builder/${f}`, import.meta.url), "utf8"), /hasAlpha/, f);
});
