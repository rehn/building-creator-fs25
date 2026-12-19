// Several faces at once (Lars, 2026-12-19): give them a material together and lay their uvs out side by side on the texture, as unwrapping does in Blender. Pure, no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitize, partUv, partMesh, faceOfTriangle, partFaces, setFacesMaterial, layoutFaceUvs } from "../src/builder/model.mjs";

const TEX = {id: "aaa111", meters: 1};
const one = extra => sanitize({materials: [{id: 1, color: "#cc0000", texture: TEX}, {id: 2, color: "#00aa00"}, {id: 3, color: "#0000cc", texture: {id: "bbb222", meters: 1, fit: true}}], parts: [{shape: "box", w: 3, h: 1, d: 2, ...extra}]});
const allFaces = m => partFaces(m.parts[0]).map(f => f.id);
/** the uv box of each face: {face: {lo: [u, v], hi: [u, v]}} */
function boxes(m) {
  const p = m.parts[0], g = partMesh(p), uv = partUv(m, p), names = faceOfTriangle(p), out = {};
  names.forEach((f, t) => { for (let k = 0; k < 3; k++) { const v = g.i[t * 3 + k], q = [uv[v * 2], uv[v * 2 + 1]]; const b = out[f] ??= {lo: [Infinity, Infinity], hi: [-Infinity, -Infinity]}; for (let a = 0; a < 2; a++) { b.lo[a] = Math.min(b.lo[a], q[a]); b.hi[a] = Math.max(b.hi[a], q[a]); } } });
  return out;
}
const overlap = (a, b) => a.lo[0] < b.hi[0] - 1e-9 && b.lo[0] < a.hi[0] - 1e-9 && a.lo[1] < b.hi[1] - 1e-9 && b.lo[1] < a.hi[1] - 1e-9;

test("setFacesMaterial gives several faces one material (null: the part's colour); unknown faces are left out", () => {
  let m = one(); const faces = allFaces(m);
  m = setFacesMaterial(m, 1, faces, 1);
  assert.deepEqual(Object.keys(m.parts[0].faces).sort(), [...faces].sort()); assert.ok(Object.values(m.parts[0].faces).every(v => v === 1));
  m = setFacesMaterial(m, 1, ["px", "nonsense"], null);
  assert.equal(m.parts[0].faces.px, undefined); assert.equal(m.parts[0].faces.nonsense, undefined); assert.equal(m.parts[0].faces.py, 1);
});

test("layout: the chosen textured faces end up side by side inside the first repeat, none on another, all at the same scale", () => {
  let m = setFacesMaterial(one(), 1, allFaces(one()), 1);
  const before = boxes(m), out = layoutFaceUvs(m, 1, allFaces(m)), after = boxes(out), ids = allFaces(m);
  for (const f of ids) { assert.ok(after[f].lo[0] >= 0 && after[f].lo[1] >= 0 && after[f].hi[0] <= 1 + 1e-9 && after[f].hi[1] <= 1 + 1e-9, `${f} inside 0..1`); }
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) assert.ok(!overlap(after[ids[i]], after[ids[j]]), `${ids[i]} and ${ids[j]} do not overlap`);
  const s = f => (after[f].hi[0] - after[f].lo[0]) / (before[f].hi[0] - before[f].lo[0]);
  for (const f of ids) near(s(f), s(ids[0]), `the same scale: ${f}`);
  const extent = Math.max(...ids.map(f => Math.max(after[f].hi[0], after[f].hi[1])));
  assert.ok(extent > 0.9, `the layout fills the texture: ${extent}`);
});

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`);

test("only faces with a texture of repeats are laid out: faces with the part's colour, a colour-only material or a picture that fits the face are left as they were, and so are faces not chosen", () => {
  let m = one(); m = setFacesMaterial(m, 1, ["px", "nx", "py"], 1); m = setFacesMaterial(m, 1, ["ny"], 2); m = setFacesMaterial(m, 1, ["pz"], 3);
  const before = boxes(m), out = layoutFaceUvs(m, 1, allFaces(m).filter(f => f !== "px")), after = boxes(out);
  for (const f of ["px", "ny", "pz", "nz"]) assert.deepEqual(after[f], before[f], `${f} as it was`);
  assert.notDeepEqual(after.nx, before.nx, "a chosen textured face moved");
  assert.equal(out.parts[0].faceUv.px, undefined);
});

test("a face's own edit is replaced by the layout (the layout is where it goes); the quarter turn of the texture on it stays", () => {
  let m = setFacesMaterial(one({faceUv: {py: {du: 5, su: 3, rot: 40, c: {0: [1, 1]}}}, faceRot: {py: 90}}), 1, ["py", "ny"], 1);
  const out = layoutFaceUvs(m, 1, ["py", "ny"]);
  assert.equal(out.parts[0].faceRot.py, 90); assert.equal(out.parts[0].faceUv.py.rot, undefined); assert.equal(out.parts[0].faceUv.py.c, undefined);
});

test("nothing to lay out gives the project back; one face is put in the corner and fills the texture", () => {
  const m = one();
  assert.deepEqual(layoutFaceUvs(m, 1, allFaces(m)), m);
  const one1 = setFacesMaterial(m, 1, ["py"], 1), b = boxes(layoutFaceUvs(one1, 1, ["py"])).py;
  assert.ok(b.lo[0] < 0.004 && b.lo[1] < 0.004, "in the corner"); assert.ok(Math.max(b.hi[0], b.hi[1]) > 0.99, "fills");
});

test("the Faces card can choose several faces (shift-click, All faces), give them a material and lay them out", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8"), view = readFileSync(new URL("../src/builder/view.mjs", import.meta.url), "utf8");
  assert.match(src, /setFacesMaterial\(/); assert.match(src, /layoutFaceUvs\(/); assert.match(src, /All faces/);
  assert.match(view, /selectedFace/);
});
