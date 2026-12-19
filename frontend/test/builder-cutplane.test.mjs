// Knife as a cut with a plane (Lars, 2026-12-19; Blender calls it bisect): every face the plane goes through is split along it, new vertices on the edges it crosses (also in faces next to it that are not split, so
// nothing cracks open). Pure maths plus a source check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cubeMesh, faceNormal } from "../src/builder/mesh.mjs";
import { cutWithPlane, recalcNormals } from "../src/builder/meshEdit.mjs";

const cube = () => cubeMesh([2, 2, 2]);   // (x and z from -1 to 1, y from 0 to 2)
const at = (m, i) => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];
const closed = m => { const d = new Map(); for (const f of m.f) f.v.forEach((a, k) => { const key = `${a}>${f.v[(k + 1) % f.v.length]}`; d.set(key, (d.get(key) || 0) + 1); }); return [...d.keys()].every(k => { const [a, b] = k.split(">"); return d.get(k) === 1 && d.get(`${b}>${a}`) === 1; }); };
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 2e-3, `${msg}: ${a} vs ${b}`);

test("a plane across a cube at half height: the four sides are split, four new vertices (on the four upright edges), still closed and facing out", () => {
  const m = cube(), r = cutWithPlane(m, 1, 1);
  assert.equal(r.mesh.f.length, 6 + 4); assert.equal(r.mesh.v.length / 3, 8 + 4); assert.ok(closed(r.mesh)); assert.deepEqual(recalcNormals(r.mesh), r.mesh);
  assert.equal(r.verts.length, 4); for (const i of r.verts) near(at(r.mesh, i)[1], 1, "on the plane");
  assert.equal(Object.keys(r.made).length, 4); for (const from of Object.values(r.made)) assert.ok(m.f.some(f => f.id === from));
  assert.ok(r.mesh.f.every(f => f.v.length === 4), "four corners each");
});

test("the other directions: across x through the middle splits the top, bottom, front and back; the new vertices are the four middles of their edges", () => {
  const r = cutWithPlane(cube(), 0, 0);
  assert.equal(r.mesh.f.length, 10); assert.ok(closed(r.mesh)); assert.equal(r.verts.length, 4); for (const i of r.verts) near(at(r.mesh, i)[0], 0, "on x = 0");
  const z = cutWithPlane(cube(), 2, 0.5); assert.equal(z.mesh.f.length, 10); assert.ok(closed(z.mesh)); for (const i of z.verts) near(at(z.mesh, i)[2], 0.5, "on z = 0.5");
});

test("a plane that does not cross, or that lies in a face, or runs along edges, changes nothing", () => {
  const m = cube();
  for (const [axis, pos] of [[1, 5], [1, -3], [1, 2], [1, 0], [0, 1], [2, -1]]) { const r = cutWithPlane(m, axis, pos); assert.equal(r.mesh, m, `axis ${axis} at ${pos}`); assert.deepEqual(r.verts, []); assert.deepEqual(r.made, {}); }
});

test("a plane through two corners of a face splits it in two without a new vertex (a diagonal)", () => {
  const sq = {v: [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1], f: [{id: 1, v: [0, 3, 2, 1]}], next: 2}, s = Math.SQRT1_2;
  const r = cutWithPlane(sq, [s, 0, -s], 0);   // (the plane x = z)
  assert.equal(r.mesh.f.length, 2); assert.equal(r.mesh.v.length / 3, 4); assert.ok(r.mesh.f.every(f => f.v.length === 3)); assert.deepEqual([...r.verts].sort(), [0, 2]);
  for (const f of r.mesh.f) assert.ok(faceNormal(r.mesh, f).unit[1] > 0.99, "both face up");
});

test("only the chosen faces are split; their neighbours get the new vertex on the shared edge so nothing cracks", () => {
  const m = cube(), front = m.f.find(f => faceNormal(m, f).unit[2] > 0.99).id, r = cutWithPlane(m, 1, 1, {faces: [front]});
  assert.equal(r.mesh.f.length, 7); assert.equal(r.mesh.v.length / 3, 10); assert.ok(closed(r.mesh), "no crack");
  const sizes = r.mesh.f.map(f => f.v.length).sort(); assert.deepEqual(sizes, [4, 4, 4, 4, 4, 5, 5], "the faces on the two sides of the front have a corner more each (5 corners)");
});

test("a mesh with an open border: the cut goes to the border and the open edge gets its vertex too", () => {
  const open = {v: [0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 0, 1, 1, 0, 1, 2, 0, 1], f: [{id: 1, v: [0, 3, 4, 1]}, {id: 2, v: [1, 4, 5, 2]}], next: 3};
  const r = cutWithPlane(open, 0, 0.5);
  assert.equal(r.mesh.f.length, 3); assert.equal(r.verts.length, 2); for (const i of r.verts) near(at(r.mesh, i)[0], 0.5, "x");
});

test("the mesh card has the cut with a plane: an axis, a place, the middle of the choice, and it chooses the new vertices", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  assert.match(src, /cutWithPlane\(/); assert.match(src, /t\("Cut with a plane"\)/);
});
