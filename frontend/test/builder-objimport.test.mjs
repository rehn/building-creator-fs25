// Importing an .obj as a mesh part of the modeller (docs/PLAN_BUILDER_ADVANCED.md, "Mesh import"). Pure: meshFromObj(text, {scale}) -> {mesh, size} or {error, ...}; plus a source check of the wiring.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { meshFromObj } from "../src/builder/objMesh.mjs";
import { meshBounds, faceNormal, MAX_VERTICES, MAX_FACES, MAX_FACE_SIDES } from "../src/builder/mesh.mjs";
import { sanitize, addPart } from "../src/builder/model.mjs";

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`);
const CUBE = `# a cube 2 wide on y 5..7 far from the origin
o cube
v 10 5 10
v 12 5 10
v 12 7 10
v 10 7 10
v 10 5 12
v 12 5 12
v 12 7 12
v 10 7 12
f 1 4 3 2
f 5 6 7 8
f 1 2 6 5
f 2 3 7 6
f 3 4 8 7
f 4 1 5 8
`;

test("a cube: 8 vertices, 6 quads, standing on y = 0 and centred in x and z, facing out", () => {
  const r = meshFromObj(CUBE);
  assert.equal(r.error, undefined);
  const m = r.mesh, b = meshBounds(m);
  assert.equal(m.v.length / 3, 8); assert.equal(m.f.length, 6);
  for (const k of [0, 2]) { near(b.min[k], -1, "min"); near(b.max[k], 1, "max"); }
  near(b.min[1], 0, "on the ground"); near(b.max[1], 2, "2 high");
  assert.deepEqual(r.size.map(x => Math.round(x * 1000) / 1000), [2, 2, 2]);
  const c = [0, 1, 0];
  for (const f of m.f) { const n = faceNormal(m, f).unit, mid = f.v.reduce((s, i) => s.map((x, k) => x + m.v[i * 3 + k] / f.v.length), [0, 0, 0]); assert.ok(n.reduce((s, x, k) => s + x * (mid[k] - c[k]), 0) > 0, "faces point out"); }
});

test("face corners may be v, v/vt, v//vn or v/vt/vn, and negative numbers count back from the last vertex; other lines are ignored", () => {
  const r = meshFromObj(`mtllib x.mtl\nusemtl m\ns off\nvt 0 0\nvn 0 0 1\nv 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1/1/1 2/1/1 3/1/1 4/1/1\nf -4//1 -3//1 -2//1\nf 1/1 2/1 3/1\ng grp\nl 1 2\n`);
  assert.equal(r.error, undefined); assert.equal(r.mesh.f.length, 3); assert.equal(r.mesh.v.length / 3, 4);
});

test("vertices that sit in the same place (an .obj with one per corner of every face) are one; vertices no face uses are dropped", () => {
  const r = meshFromObj(`v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 0 0\nv 1 1 0\nv 0 1 0\nv 9 9 9\nf 1 2 3\nf 4 5 6\n`);
  assert.equal(r.mesh.v.length / 3, 4, "4 different places used"); assert.equal(r.mesh.f.length, 2);
});

test("a face with more corners than the limit becomes a fan of triangles; a face with a bad number or fewer than 3 corners is left out", () => {
  const n = MAX_FACE_SIDES + 8, pts = Array.from({length: n}, (_, i) => `v ${Math.cos(i / n * 2 * Math.PI)} 0 ${Math.sin(i / n * 2 * Math.PI)}`).join("\n");
  const r = meshFromObj(`${pts}\nf ${Array.from({length: n}, (_, i) => i + 1).join(" ")}\nf 1 2\nf 1 2 999\n`);
  assert.equal(r.mesh.f.length, n - 2); assert.ok(r.mesh.f.every(f => f.v.length === 3));
});

test("scale: the units of the file (0.01 for centimetres) and nothing but metres in the result", () => {
  const r = meshFromObj(CUBE.replace(/^v (\S+) (\S+) (\S+)$/gm, (_, x, y, z) => `v ${x * 100} ${y * 100} ${z * 100}`), {scale: 0.01});
  assert.deepEqual(r.size.map(x => Math.round(x * 1000) / 1000), [2, 2, 2]);
});

test("no faces, too many vertices or faces, or a size over the limit are errors that say which", () => {
  assert.equal(meshFromObj("v 0 0 0\nv 1 0 0\n").error, "empty");
  assert.equal(meshFromObj("").error, "empty");
  const many = Array.from({length: MAX_VERTICES + 1}, (_, i) => `v ${i} 0 0`).join("\n") + "\n" + Array.from({length: MAX_VERTICES - 1}, (_, i) => `f ${i + 1} ${i + 2} ${i + 3}`).join("\n");
  const r = meshFromObj(many); assert.equal(r.error, "toomany"); assert.ok(r.vertices > MAX_VERTICES);
  const faces = Array.from({length: MAX_FACES + 1}, () => "f 1 2 3").join("\n"), f = meshFromObj(`v 0 0 0\nv 1 0 0\nv 0 1 0\n${faces}`);
  assert.equal(f.error, "toomany");
  const big = meshFromObj("v 0 0 0\nv 900 0 0\nv 0 900 0\nf 1 2 3\n");
  assert.equal(big.error, "toolarge"); assert.ok(big.size > 400);
});

test("the mesh makes a part: addPart with it gives a mesh part of that size", () => {
  const r = meshFromObj(CUBE), m = addPart(sanitize({}), {shape: "mesh", mesh: r.mesh, name: "cube"});
  assert.equal(m.parts[0].shape, "mesh"); near(m.parts[0].w, 2, "w"); near(m.parts[0].h, 2, "h");
});

test("the page has an Import OBJ button with a file input and the messages", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  assert.match(src, /meshFromObj\(/); assert.match(src, /type="file"/); assert.match(src, /accept="\.obj/);
});
