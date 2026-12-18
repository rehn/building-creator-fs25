// UV editing per corner (Lars, 2026-12-18): a face's corners can each be moved on the texture, on top of the face's own move, scale and turn (part.faceUv[face].c = {cornerNumber: [du, dv]}).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitize, partUv, partMesh, faceOfTriangle, setFaceUv, setFaceUvCorner, faceUvPoints, faceUvIsland } from "../src/builder/model.mjs";
import { windowOf } from "../src/builder/uvWindow.mjs";

const T = "aaa111";
const textured = faceUv => sanitize({materials: [{id: 1, color: "#cc0000", texture: {id: T, meters: 1}}], parts: [{shape: "box", w: 2, h: 1, d: 1, faces: {pz: 1}, faceUv}]});
const uvsOf = (m, face) => {
  const p = m.parts[0], g = partMesh(p), uv = partUv(m, p), names = faceOfTriangle(p), vs = new Set();
  names.forEach((f, t) => { if (f === face) for (let k = 0; k < 3; k++) vs.add(g.i[t * 3 + k]); });
  return [...vs].map(v => [uv[v * 2], uv[v * 2 + 1]]);
};
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ""} ${a} vs ${b}`);

test("c is kept as numbers per corner (whole numbers from 0, offsets within 30, [0, 0] is no entry), alone or with the face's own edit", () => {
  const p = sanitize({parts: [{shape: "box", faceUv: {pz: {c: {0: [0.25, -0.5], 1: [0, 0], x: [1, 1], 2: "no", 3: [99, 0.0004], "-1": [1, 1]}}, py: {c: {0: [0, 0]}}, nz: {du: 1, c: {1: [0.5, 0.5]}}}}]}).parts[0];
  assert.deepEqual(p.faceUv.pz, {c: {0: [0.25, -0.5], 3: [30, 0]}});
  assert.equal(p.faceUv.py, undefined, "nothing left, no entry");
  assert.deepEqual(p.faceUv.nz, {du: 1, c: {1: [0.5, 0.5]}});
});

test("an offset moves that corner of the face only, by that much, whatever the face's own edit is", () => {
  for (const own of [{}, {du: 0.3, su: 2, rot: 30}]) {
    const plain = uvsOf(textured({pz: {...own}}), "pz"), moved = uvsOf(textured({pz: {...own, c: {1: [0.2, -0.1]}}}), "pz");
    for (let k = 0; k < plain.length; k++) {
      const dx = (moved[k][0] - moved[0][0]) - (plain[k][0] - plain[0][0]), dy = (moved[k][1] - moved[0][1]) - (plain[k][1] - plain[0][1]);   // (compared with corner 0, so a whole repeat taken off for all of them does not count)
      near(dx, k === 1 ? 0.2 : 0, `corner ${k} u`); near(dy, k === 1 ? -0.1 : 0, `corner ${k} v`);
    }
  }
});

test("the uvs still start inside the first repeat (the atlas row wants v from 0 up), also when a corner is pulled below 0", () => {
  const pts = uvsOf(textured({pz: {c: {0: [0, -3.4]}}}), "pz");
  assert.ok(Math.min(...pts.map(p => p[0])) >= 0 && Math.min(...pts.map(p => p[1])) >= 0);
});

test("setFaceUvCorner sets and clears the offset of one corner and leaves the rest of the face's edit alone; setFaceUv with c replaces them", () => {
  let m = textured({pz: {du: 0.5}});
  m = setFaceUvCorner(m, 1, "pz", 2, [0.1, 0.2]); m = setFaceUvCorner(m, 1, "pz", 0, [-0.3, 0]);
  assert.deepEqual(m.parts[0].faceUv.pz, {du: 0.5, c: {0: [-0.3, 0], 2: [0.1, 0.2]}});
  m = setFaceUvCorner(m, 1, "pz", 2, null); assert.deepEqual(m.parts[0].faceUv.pz.c, {0: [-0.3, 0]});
  m = setFaceUv(m, 1, "pz", {c: {}}); assert.deepEqual(m.parts[0].faceUv.pz, {du: 0.5});
});

test("faceUvPoints: the island's corners as the window draws them (the face's own edit, then the corner offsets); the window is big enough for a corner pulled far away", () => {
  const sq = [[0, 0], [1, 0], [1, 1], [0, 1]], p = faceUvPoints(sq, {du: 1, c: {2: [0.5, 0.25]}});
  assert.deepEqual(p[0], [1, 0]); assert.deepEqual(p[2], [2.5, 1.25]);
  assert.ok(windowOf(sq, {c: {2: [20, 0]}}).span > windowOf(sq).span, "the pulled corner fits");
  const m = textured({}), island = faceUvIsland(m, m.parts[0], "pz");
  assert.equal(island.base.length, 4);
});

test("the UV window has a Corners mode with handles on the corners and a way to reset them", () => {
  const src = readFileSync(new URL("../src/builder/UvWindow.tsx", import.meta.url), "utf8");
  assert.match(src, /setFaceUvCorner|c: /); assert.match(src, /Corners/); assert.match(src, /Reset corners/);
});

test("a mesh edit keeps the corner offsets of a face that keeps its corners, and a face made from it (an extruded wall) does not get them", async () => {
  const { toMeshPart, editMesh } = await import("../src/builder/model.mjs");
  const { extrudeFaces } = await import("../src/builder/meshEdit.mjs");
  let m = toMeshPart(textured({}), 1);
  const top = m.parts[0].mesh.f.find(f => f.id === 1) ?? m.parts[0].mesh.f[0], id = `f${top.id}`;
  m = setFaceUvCorner({...m, parts: [{...m.parts[0], faces: {[id]: 1}}]}, 1, id, 1, [0.2, 0.1]);
  const moved = editMesh(m, 1, mesh => ({mesh: {...mesh, v: mesh.v.map(x => x + 0)}, made: {}}));
  assert.deepEqual(moved.parts[0].faceUv[id].c, {1: [0.2, 0.1]}, "the face is as it was");
  const ext = editMesh(m, 1, mesh => extrudeFaces(mesh, [top.id], 0.3));
  for (const [k, e] of Object.entries(ext.parts[0].faceUv)) if (k !== id) assert.equal(e.c, undefined, `${k} (a wall made by the extrusion) has no corner offsets`);
});
