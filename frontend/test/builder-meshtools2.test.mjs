// Mesh tools: scale and rotate the chosen vertices, fill a hole, mirror the mesh (Lars, 2026-12-18). Pure, no DOM.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cubeMesh, meshBounds, faceNormal } from "../src/builder/mesh.mjs";
import { deleteFaces, scaleVertices, rotateVertices, fillHoles, mirrorMesh } from "../src/builder/meshEdit.mjs";

const cube = () => cubeMesh([2, 2, 2]);
const topOf = m => m.f.find(f => faceNormal(m, f).unit[1] > 0.99);
const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`);
const at = (m, i) => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];
/** every edge is used by two faces, one each way (a closed mesh) */
const closed = m => { const d = new Map(); for (const f of m.f) f.v.forEach((a, k) => { const key = `${a}>${f.v[(k + 1) % f.v.length]}`; d.set(key, (d.get(key) || 0) + 1); }); return [...d.keys()].every(k => { const [a, b] = k.split(">"); return d.get(k) === 1 && d.get(`${b}>${a}`) === 1; }); };

test("scaleVertices: the chosen vertices grow about their own middle (the others stay); a list of three scales the axes apart", () => {
  const m = cube(), top = topOf(m), ring = [...new Set(top.v)];
  const s = scaleVertices(m, ring, 2), b = meshBounds(s);
  near(b.max[0] - b.min[0], 4, "the top is twice as wide"); near(b.max[1], 2, "height stays");
  const flat = scaleVertices(m, ring, [1, 1, 0.5]);
  near(Math.min(...ring.map(i => at(flat, i)[2])), -0.5, "top squeezed in z about its middle"); near(Math.max(...ring.map(i => at(flat, i)[2])), 0.5, "…");
  const low = [...Array(8).keys()].find(i => !ring.includes(i));
  assert.deepEqual(at(s, low), at(m, low), "a vertex that was not chosen did not move");
});

test("scaleVertices about a given centre", () => {
  const m = cube(), s = scaleVertices(m, [0, 1, 2, 3, 4, 5, 6, 7], 0.5, [0, 0, 0]);
  near(meshBounds(s).max[1], 1, "the cube about the origin: 2 high on y 0..2 becomes 0..1");
});

test("rotateVertices: a quarter turn about y turns the chosen vertices about their middle, a quarter turn about x too; the others stay", () => {
  const m = cubeMesh([2, 2, 4]), all = [...Array(8).keys()];
  const r = rotateVertices(m, all, 1, 90), b = meshBounds(r);
  near(b.max[0] - b.min[0], 4, "now 4 wide"); near(b.max[2] - b.min[2], 2, "and 2 deep");
  const x = rotateVertices(m, all, 0, 90), bx = meshBounds(x);
  near(bx.max[1] - bx.min[1], 4, "turned onto its end: 4 high");
  const some = rotateVertices(m, [0], 1, 90);
  for (let i = 1; i < 8; i++) assert.deepEqual(at(some, i), at(m, i), "not chosen");
});

test("fillHoles: a cube without its top is closed again by one face, facing out; the hole of a chosen vertex only", () => {
  const m = cube(), open = deleteFaces(m, [topOf(m).id]);
  assert.equal(closed(open), false);
  const {mesh, made} = fillHoles(open);
  assert.equal(mesh.f.length, 6); assert.ok(closed(mesh), "closed, every edge once each way");
  const fresh = mesh.f.find(f => !open.f.some(g => g.id === f.id));
  assert.ok(faceNormal(mesh, fresh).unit[1] > 0.99, "faces up (out)");
  assert.ok(made[fresh.id] > 0, "takes a material from a neighbour");
  assert.equal(fillHoles(m).mesh.f.length, 6, "a closed mesh has no hole");
});

test("fillHoles with a vertex choice fills only the holes those vertices are on", () => {
  let m = cube(); const top = topOf(m), bottom = m.f.find(f => faceNormal(m, f).unit[1] < -0.99);
  m = deleteFaces(m, [top.id, bottom.id]);
  const onTop = m.v.map((_, i) => i).filter(i => at(m, i)[1] > 1);
  const one = fillHoles(m, [onTop[0]]).mesh;
  assert.equal(one.f.length, 5, "4 sides + the one hole"); assert.equal(fillHoles(m).mesh.f.length, 6, "both without a choice");
});

test("mirrorMesh: half a box mirrored across its +x side is the whole box (the wall on the plane is dropped, the vertices on it shared); the copy faces out, and its faces get the material of their source. An open half works too a closed whole, the copy faces out, and the new faces get the material of their source", () => {
  let half = cubeMesh([1, 2, 2]);
  const wall = half.f.find(f => faceNormal(half, f).unit[0] > 0.99);
  half = deleteFaces(half, [wall.id]);
  const {mesh, made} = mirrorMesh(half, 0, 1);
  assert.equal(mesh.f.length, 10); assert.ok(closed(mesh), "closed");
  assert.equal(Object.keys(made).length, 5);
  for (const [nid, from] of Object.entries(made)) assert.ok(half.f.some(f => f.id === from), `${nid} comes from ${from}`);
  for (const f of mesh.f) { const c = f.v.reduce((s, i) => s.map((x, k) => x + at(mesh, i)[k] / f.v.length), [0, 0, 0]), n = faceNormal(mesh, f).unit; assert.ok(n.reduce((s, x, k) => s + x * (c[k] - [0, 1, 0][k]), 0) > 0, "every face points out of the middle"); }
});

test("mirrorMesh across the -x side and over y and z; a cap face on the plane is dropped (it would be inside)", () => {
  const half = cubeMesh([1, 2, 2]);
  const a = mirrorMesh(half, 0, -1).mesh, b = meshBounds(a);
  near(b.min[0], -1.5, "grows towards -x"); near(b.max[0], 0.5, "…and stays at +x 0.5");
  for (const axis of [1, 2]) { const m = mirrorMesh(half, axis, 1).mesh, bb = meshBounds(m); assert.ok(bb.max[axis] - bb.min[axis] > 1.9); }
  assert.equal(mirrorMesh(half, 0, 1).mesh.f.length, 10, "the two walls on the plane are gone: 5 + 5");
});

test("the card has Scale, Rotate, Fill hole and Mirror", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  for (const f of ["scaleVertices(", "rotateVertices(", "fillHoles(", "mirrorMesh("]) assert.ok(src.includes(f), f);
});
