// Weathering for the modeller (Lars, 2026-12-19: rust at the bottom of a sheet metal wall, moss on a timber front): a texture with holes that is the weathering itself (patches thick at the foot, thinning
// out upwards, an uneven edge, the game cuts the holes out) and a thin part put in front of a face with it. Pure, no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WEATHERING, weatheringMaps } from "../src/builder/weathering.mjs";
import { WEATHER_TEXTURES, surfaceTextureId, parseSurfaceTextureId, surfaceTextureMaps, surfaceTextureMeters } from "../src/builder/surfaceTextures.mjs";
import { sanitize, addPart, centreOf, turnMatrix } from "../src/builder/model.mjs";
import { addWeatheringOverlay } from "../src/builder/weatherPart.mjs";

const alphaRow = (m, y) => { let on = 0; for (let x = 0; x < m.size; x++) if (m.diffuse[(y * m.size + x) * 4 + 3] === 255) on++; return on / m.size; };
const topSolidRow = m => { for (let y = 0; y < m.size; y++) if (alphaRow(m, y) > 0.02) return y; return m.size; };

test("the weatherings are listed apart, with ids like the other textures", () => {
  assert.ok(Object.keys(WEATHERING).length >= 6);
  for (const [kind, w] of Object.entries(WEATHERING)) {
    assert.ok(w.label && /^#[0-9a-f]{6}$/.test(w.color) && w.reach > 0 && w.reach < 1, kind);
    assert.ok(WEATHER_TEXTURES.some(x => x.kind === kind && x.color === w.color), `${kind} is offered`);
    const id = surfaceTextureId(kind, w.color);
    assert.deepEqual(parseSurfaceTextureId(id), {kind, color: w.color});
    assert.equal(surfaceTextureMeters(kind), 1);
    assert.equal(sanitize({materials: [{texture: {id, meters: 1, fit: true}}]}).materials[0].texture.id, id);
  }
});

test("a weathering: only alpha 0 and 255, solid at the foot and none at the top, higher up for the high ones, the same twice, and not one flat colour", () => {
  for (const kind of Object.keys(WEATHERING)) {
    const m = surfaceTextureMaps(surfaceTextureId(kind, WEATHERING[kind].color)), N = m.size;
    for (let i = 3; i < m.diffuse.length; i += 4 * 53) assert.ok(m.diffuse[i] === 0 || m.diffuse[i] === 255, `${kind}: ${m.diffuse[i]}`);
    assert.ok(alphaRow(m, N - 1) > 0.9, `${kind}: the foot is covered`);
    assert.equal(alphaRow(m, 0), 0, `${kind}: nothing at the top`);
    assert.ok(topSolidRow(m) > N * (1 - WEATHERING[kind].reach - 0.12), `${kind}: stays under its reach`);
    assert.equal(m.normal.length, m.diffuse.length);
    const reds = new Set(); for (let i = 0; i < m.diffuse.length; i += 4 * 97) reds.add(m.diffuse[i]);
    assert.ok(reds.size > 20, `${kind}: the colour varies`);
  }
  const a = weatheringMaps("rustlow", "#8a4b25"), b = weatheringMaps("rustlow", "#8a4b25");
  assert.deepEqual(a.diffuse, b.diffuse);
  const lo = surfaceTextureMaps(surfaceTextureId("rustlow", WEATHERING.rustlow.color)), hi = surfaceTextureMaps(surfaceTextureId("rusthigh", WEATHERING.rusthigh.color));
  assert.ok(topSolidRow(hi) < topSolidRow(lo), "the high one reaches higher");
});

test("the row's colour is the weathering's colour: another colour gives another look", () => {
  const a = weatheringMaps("mosslow", "#52702c"), b = weatheringMaps("mosslow", "#2c5270");
  assert.notDeepEqual([...a.diffuse.slice(0, 400)], [...b.diffuse.slice(0, 400)]);
  assert.deepEqual([...a.diffuse].filter((_, i) => i % 4 === 3), [...b.diffuse].filter((_, i) => i % 4 === 3), "the same shape");
});

test("addWeatheringOverlay: a thin part just outside a face of a box, turned as the box is, with the weathering on its outer face, no collision, in the box's group", () => {
  let m = sanitize({groups: [{id: 1, name: "wall"}]});
  m = addPart(m, {shape: "box", w: 4, h: 3, d: 0.2, x: 1, y: 0, z: 2, rotY: 90, group: 1});
  const r = addWeatheringOverlay(m, 1, "pz", "rustlow"), o = r.model.parts.find(p => p.id === r.id), box = r.model.parts[0];
  assert.equal(r.model.parts.length, 2);
  assert.equal(o.shape, "box"); assert.equal(o.rotY, 90); assert.equal(o.group, 1); assert.equal(o.collision, false);
  assert.equal(o.w, 4); assert.equal(o.h, 3); assert.ok(o.d > 0 && o.d <= 0.02, "thin");
  const R = turnMatrix(box), c = centreOf(box), n = [R[0][2], R[1][2], R[2][2]], oc = centreOf(o), off = [0, 1, 2].map(i => oc[i] - c[i]);
  const dist = off.reduce((s, v, i) => s + v * n[i], 0);
  assert.ok(Math.abs(dist - (0.1 + o.d / 2 + 0.002)) < 2e-3, `${dist}: just outside the face (half the depth, half the thin part, a millimetre or two)`);
  assert.ok(off.every((v, i) => Math.abs(v - n[i] * dist) < 2e-3), "straight out from the middle of the face");
  const row = r.model.materials.find(x => x.id === o.faces.pz);
  assert.ok(row && row.texture.fit && parseSurfaceTextureId(row.texture.id).kind === "rustlow", "the outer face has the weathering, once over the face");
  assert.equal(row.color, WEATHERING.rustlow.color);
});

test("a second overlay with the same weathering reuses the material row; a part that is not a box, an unknown face or kind change nothing", () => {
  let m = addPart(sanitize({}), {shape: "box", w: 2, h: 2, d: 0.1});
  const a = addWeatheringOverlay(m, 1, "pz", "mosslow"), b = addWeatheringOverlay(a.model, 1, "nz", "mosslow");
  assert.equal(b.model.materials.length, 1);
  assert.equal(b.model.parts.length, 3);
  const cyl = addPart(sanitize({}), {shape: "cylinder"});
  for (const [mm, f, k] of [[cyl, "side", "rustlow"], [m, "nonsense", "rustlow"], [m, "pz", "nothing"]]) { const r = addWeatheringOverlay(mm, 1, f, k); assert.equal(r.id, null); assert.equal(r.model.parts.length, mm.parts.length); }
});

test("the page has the weathering in the texture list (fit, with its colour) and a button that adds the overlay", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  assert.match(src, /WEATHER_TEXTURES/); assert.match(src, /addWeatheringOverlay\(/);
});
