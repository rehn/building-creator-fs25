// Editable meshes in the modeller (Lars, 2026-12-16, "detaljverktygen"): a part of shape "mesh" has its own vertices and faces; the operations are pure.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanMesh, meshGeometry, meshFaceIds, faceNormal, meshBounds, cubeMesh } from "../src/builder/mesh.mjs";
import { moveVertices, extrudeFaces, insetFaces, deleteFaces, subdivideFaces, flipFaces, mergeVertices } from "../src/builder/meshEdit.mjs";

const cube = () => cubeMesh([2, 2, 2]);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, `${msg}: ${a} vs ${b}`);
const topOf = m => m.f.find(f => faceNormal(m, f).unit[1] > 0.99).id;

test("a cube mesh: 8 vertices, 6 quads facing outwards, standing on y = 0 and centred in x and z", () => {
  const m = cube();
  assert.equal(m.v.length, 24); assert.equal(m.f.length, 6);
  for (const f of m.f) { const n = faceNormal(m, f); assert.equal(f.v.length, 4); assert.ok(n.unit.some(c => Math.abs(c) > 0.99)); }
  const b = meshBounds(m);
  assert.deepEqual([b.min, b.max], [[-1, 0, -1], [1, 2, 1]]);
  const out = m.f.every(f => { const c = f.v.reduce((s, i) => s.map((x, k) => x + m.v[i * 3 + k] / 4), [0, 0, 0]), n = faceNormal(m, f).unit; return n.reduce((s, x, k) => s + x * (c[k] - [0, 1, 0][k]), 0) > 0; });
  assert.ok(out, "every face points away from the middle");
});

test("meshGeometry: flat shaded triangles (a vertex per corner of each face), one face id per triangle, uvs, indices in range", () => {
  const g = meshGeometry(cube());
  assert.equal(g.p.length / 3, 24); assert.equal(g.i.length / 3, 12);
  assert.equal(g.n.length, g.p.length); assert.equal(g.uv.length / 2, 24);
  assert.deepEqual(meshFaceIds(cube()).length, 12);
  assert.ok(g.i.every(i => i >= 0 && i < 24));
  assert.equal(g.n[1], g.n[4], "the corners of a face share its normal");
});

test("moveVertices moves only those vertices", () => {
  const m = moveVertices(cube(), [0], [1, 0, 0]);
  near(m.v[0], cube().v[0] + 1, "x of vertex 0"); assert.deepEqual(m.v.slice(3), cube().v.slice(3));
});

test("extrude a face: it moves out along its normal, a wall of quads joins it to the rest (closed: every edge in two faces)", () => {
  const m0 = cube(), id = topOf(m0), r = extrudeFaces(m0, [id], 0.5), m = r.mesh;
  assert.equal(m.f.length, 6 + 4);
  assert.equal(m.v.length / 3, 8 + 4);
  assert.equal(meshBounds(m).max[1], 2.5);
  const edges = new Map();
  for (const f of m.f) f.v.forEach((a, k) => { const b = f.v[(k + 1) % f.v.length], key = [a, b].sort().join("-"); edges.set(key, (edges.get(key) || 0) + 1); });
  assert.ok([...edges.values()].every(c => c === 2), "closed");
  const out = m.f.every(f => { const c = f.v.reduce((s, i) => s.map((x, k) => x + m.v[i * 3 + k] / f.v.length), [0, 0, 0]); return faceNormal(m, f).unit.reduce((s, x, k) => s + x * (c[k] - [0, 1.25, 0][k]), 0) > -1e-9; });
  assert.ok(out, "the walls face outwards");
  assert.equal(Object.keys(r.made).length, 4, "the new walls take their material from the face they come from");
  assert.ok(Object.values(r.made).every(v => v === id));
});

test("extrude a negative distance digs into the part; the walls then face the hole", () => {
  const m0 = cube(), id = topOf(m0), m = extrudeFaces(m0, [id], -0.5).mesh;
  assert.equal(meshBounds(m).max[1], 2);
  const walls = m.f.filter(f => !m0.f.some(o => o.id === f.id));
  assert.equal(walls.length, 4);
  for (const w of walls) { const n = faceNormal(m, w).unit; assert.ok(Math.abs(n[1]) < 1e-9); const c = w.v.reduce((s, i) => s.map((x, k) => x + m.v[i * 3 + k] / 4), [0, 0, 0]); assert.ok(n[0] * (0 - c[0]) + n[2] * (0 - c[2]) > 0, "towards the middle of the hole"); }
});

test("inset a face: a smaller face inside it and a ring of quads; the face keeps its id", () => {
  const m0 = cube(), id = topOf(m0), r = insetFaces(m0, [id], 0.25), m = r.mesh;
  assert.equal(m.f.length, 6 + 4); assert.equal(m.v.length / 3, 8 + 4);
  const f = m.f.find(x => x.id === id), b = f.v.map(i => m.v.slice(i * 3, i * 3 + 3));
  for (const p of b) { near(p[1], 2, "stays in the plane"); assert.ok(Math.abs(Math.abs(p[0]) - 0.75) < 1e-9 && Math.abs(Math.abs(p[2]) - 0.75) < 1e-9, `inside by 0.25 on every side: ${p}`); }
  assert.equal(Object.keys(r.made).length, 4);
});

test("delete faces: the faces and the vertices nothing uses any more are gone, ids stay", () => {
  const m0 = cube(), id = topOf(m0), m = deleteFaces(m0, [id]);
  assert.equal(m.f.length, 5); assert.equal(m.v.length / 3, 8);
  assert.equal(deleteFaces(m0, m0.f.map(f => f.id)).f.length, 0);
  const m2 = deleteFaces(m0, m0.f.filter(f => f.id !== m0.f[0].id).map(f => f.id));
  assert.equal(m2.v.length / 3, 4, "the vertices only the deleted faces used are gone");
  assert.ok(m2.f[0].v.every(i => i < 4));
});

test("subdivide: a quad becomes four quads round a new middle vertex, edge middles shared with the neighbours", () => {
  const m0 = cube(), id = topOf(m0), r = subdivideFaces(m0, [id]), m = r.mesh;
  assert.equal(m.f.length, 6 - 1 + 4); assert.equal(m.v.length / 3, 8 + 4 + 1);
  assert.ok(m.f.some(f => f.id === id), "one piece keeps the id");
  const all = subdivideFaces(m0, m0.f.map(f => f.id)).mesh;
  assert.equal(all.f.length, 24); assert.equal(all.v.length / 3, 8 + 12 + 6);
});

test("flip: the winding and so the normal of the faces is reversed", () => {
  const m0 = cube(), id = topOf(m0), m = flipFaces(m0, [id]);
  assert.equal(faceNormal(m, m.f.find(f => f.id === id)).unit[1], -1);
});

test("merge vertices that are closer than a distance (a weld after an extrude): faces that collapse to a line are dropped", () => {
  const m0 = cube(), r = extrudeFaces(m0, [topOf(m0)], 0).mesh, m = mergeVertices(r, 0.001);
  assert.equal(m.v.length / 3, 8);
  assert.equal(m.f.length, 6, "the walls of zero height are gone");
});

test("cleanMesh: keeps a good mesh, drops faces with a bad index or fewer than 3 vertices, rounds, and limits the size", () => {
  const m = cleanMesh({v: [0, 0, 0, 1, 0, 0, 1, 1, 0, 0.123456789, 1, 0], f: [{id: 1, v: [0, 1, 2, 3]}, {id: 2, v: [0, 1, 9]}, {id: 3, v: [0, 1]}]});
  assert.equal(m.f.length, 1); assert.equal(m.v[9], 0.123);
  assert.equal(cleanMesh(null).f.length, 0);
  assert.equal(cleanMesh({v: Array(3 * 5000).fill(0), f: []}).v.length / 3, 2000);
  assert.ok(m.next > 1, "the next free face id");
});
