// Recalculate normals (Lars, 2026-12-19): make the faces of a mesh agree and face out (after an OBJ import, a mirror or by hand some can be turned the wrong way). Pure maths plus a source check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cubeMesh, faceNormal, meshBounds } from "../src/builder/mesh.mjs";
import { flipFaces, deleteFaces, recalcNormals, mirrorMesh } from "../src/builder/meshEdit.mjs";

const centreOf = m => { const b = meshBounds(m); return [0, 1, 2].map(k => (b.min[k] + b.max[k]) / 2); };
const mid = (m, f) => f.v.reduce((s, i) => s.map((x, k) => x + m.v[i * 3 + k] / f.v.length), [0, 0, 0]);
/** every face points away from the middle of the box round the mesh */
const allOut = (m, c = centreOf(m)) => m.f.every(f => { const n = faceNormal(m, f).unit, p = mid(m, f); return n.reduce((s, x, k) => s + x * (p[k] - c[k]), 0) > 0; });
const allIn = (m, c = centreOf(m)) => m.f.every(f => { const n = faceNormal(m, f).unit, p = mid(m, f); return n.reduce((s, x, k) => s + x * (p[k] - c[k]), 0) < 0; });
const cube = () => cubeMesh([2, 2, 2]);

test("a cube with some faces turned the wrong way is put right: all out, nothing else changed (ids, vertices, how many faces)", () => {
  const m = cube(), bad = flipFaces(m, [1, 4]);
  assert.ok(!allOut(bad));
  const out = recalcNormals(bad);
  assert.ok(allOut(out)); assert.deepEqual(out.v, m.v); assert.deepEqual(out.f.map(f => f.id), m.f.map(f => f.id)); assert.equal(out.next, m.next);
  for (const f of m.f) { const g = out.f.find(x => x.id === f.id); assert.deepEqual(faceNormal(out, g).unit.map(x => Math.round(x * 1e6) / 1e6 + 0), faceNormal(m, f).unit.map(x => Math.round(x * 1e6) / 1e6 + 0)); }
});

test("a cube that is inside out all over is turned right way out", () => {
  const out = recalcNormals(flipFaces(cube(), cube().f.map(f => f.id)));
  assert.ok(allOut(out));
});

test("a mesh that is right is given back as it is", () => {
  const m = cube(); assert.deepEqual(recalcNormals(m), m);
});

test("each separate piece is right for itself: two cubes, one inside out and one with a face flipped", () => {
  const a = cube(), b = cubeMesh([1, 1, 1]), n = a.v.length / 3;
  const two = {v: [...a.v, ...b.v.map((x, k) => (k % 3 === 0 ? x + 5 : x))], f: [...a.f, ...b.f.map((f, i) => ({id: a.f.length + i + 1, v: f.v.map(v => v + n)}))], next: a.f.length + b.f.length + 1};
  const bad = flipFaces(two, two.f.map(f => f.id).filter(id => id <= 6).concat([8]));
  const out = recalcNormals(bad);
  const first = {v: out.v, f: out.f.slice(0, 6)}, second = {v: out.v, f: out.f.slice(6)};
  assert.ok(allOut(first, [0, 1, 0])); assert.ok(allOut(second, [5, 0.5, 0]));
});

test("an open mesh (a box without its lid) is made to agree and face away from its middle; the faces that were chosen are the ones whose piece is changed", () => {
  let open = deleteFaces(cube(), [cube().f.find(f => faceNormal(cube(), f).unit[1] > 0.9).id]);
  const bad = flipFaces(open, [open.f[0].id, open.f[2].id]), out = recalcNormals(bad);
  assert.ok(allOut(out));
  const two = (() => { const a = cube(), n = a.v.length / 3; return {v: [...a.v, ...a.v.map((x, k) => (k % 3 === 0 ? x + 5 : x))], f: [...a.f, ...a.f.map((f, i) => ({id: 7 + i, v: f.v.map(v => v + n)}))], next: 13}; })();
  const bad2 = flipFaces(two, [1, 7]), only = recalcNormals(bad2, [1]);
  assert.ok(allOut({v: only.v, f: only.f.slice(0, 6)}, [0, 1, 0]), "the piece of face 1 is right"); assert.deepEqual(only.f.slice(6), bad2.f.slice(6), "the other piece is not touched");
});

test("inward: the faces agree and point to the middle (for a room seen from inside)", () => {
  const out = recalcNormals(cube(), null, {inward: true});
  assert.ok(allIn(out));
});

test("a mirror made from a half with a wrong face and an edge three faces share do not break it; no faces or no vertices give the mesh back", () => {
  const half = cubeMesh([1, 2, 2]), bad = flipFaces(half, [2]), mirrored = mirrorMesh(bad, 0, 1).mesh;
  assert.ok(allOut(recalcNormals(mirrored)));
  const fin = {v: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1], f: [{id: 1, v: [0, 1, 2]}, {id: 2, v: [0, 2, 1]}, {id: 3, v: [0, 1, 3]}, {id: 4, v: [0, 1, 4]}], next: 5};
  assert.equal(recalcNormals(fin).f.length, 4);
  assert.deepEqual(recalcNormals({v: [], f: [], next: 1}), {v: [], f: [], next: 1});
});

test("the mesh card has Recalculate normals (the chosen faces' pieces in the face mode, else the whole mesh)", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  assert.match(src, /recalcNormals\(/); assert.match(src, /Recalculate normals/);
});
