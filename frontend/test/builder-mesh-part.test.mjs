// A part of shape "mesh" in the model: made from any shape, edited with meshEdit, drawn, textured and exported like the others.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, addPart, addMaterial, setFaceMaterial, toMeshPart, editMesh, partMesh, placedMesh, partFaces, faceOfTriangle, partUv, exportI3d, SHAPES } from "../src/builder/model.mjs";
import { extrudeFaces, moveVertices, deleteFaces } from "../src/builder/meshEdit.mjs";
import { faceNormal, meshBounds } from "../src/builder/mesh.mjs";

const bounds = g => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let k = 0; k < g.p.length; k++) { lo[k % 3] = Math.min(lo[k % 3], g.p[k]); hi[k % 3] = Math.max(hi[k % 3], g.p[k]); } return {lo, hi}; };
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m}: ${a} vs ${b}`);
const withBox = extra => { let m = addMaterial(sanitize({}), {name: "Red", color: "#ff0000"}); m = addPart(m, {shape: "box", w: 2, h: 3, d: 1, x: 5, y: 1, z: -2, ...extra}); return m; };

test("mesh is a shape; a part of it keeps its mesh through sanitize and gets its size from it", () => {
  assert.ok(SHAPES.includes("mesh"));
  const m = toMeshPart(withBox(), 1), p = m.parts[0];
  assert.equal(p.shape, "mesh");
  assert.deepEqual([p.w, p.h, p.d], [2, 3, 1]);
  assert.deepEqual(sanitize(JSON.parse(JSON.stringify(m))).parts[0].mesh, p.mesh);
});

test("a box turned into a mesh looks the same: same size, same place, the materials of its faces kept (nx -> f1 ...)", () => {
  let m = withBox({rotY: 30}); m = setFaceMaterial(m, 1, "py", 1);
  const before = placedMesh(m.parts[0]), after = toMeshPart(m, 1).parts[0];
  const a = bounds(before), b = bounds(placedMesh(after));
  for (let k = 0; k < 3; k++) { near(a.lo[k], b.lo[k], "min"); near(a.hi[k], b.hi[k], "max"); }
  assert.equal(partFaces(after).length, 6);
  assert.equal(Object.keys(after.faces).length, 1);
  const top = after.mesh.f.find(f => faceNormal(after.mesh, f).unit[1] > 0.99).id;
  assert.equal(after.faces["f" + top], 1);
});

test("any shape can be made a mesh: a cylinder keeps its look, its faces (side, top ...) their materials", () => {
  let m = addMaterial(sanitize({}), {name: "Red", color: "#ff0000"}); m = addPart(m, {shape: "cylinder", r: 0.5, h: 2, seg: 8}); m = setFaceMaterial(m, 1, "top", 1);
  const p = toMeshPart(m, 1).parts[0], g0 = partMesh(m.parts[0]), g1 = partMesh(p);
  assert.equal(p.mesh.f.length, 8 + 2, "8 quads on the side and ONE polygon for each end, not a fan of triangles");
  assert.equal(p.mesh.f.filter(f => f.v.length === 8).length, 2);
  const area = g => { let a = 0; for (let t = 0; t < g.i.length; t += 3) { const [i, j, k] = [g.i[t], g.i[t + 1], g.i[t + 2]].map(q => [g.p[q * 3], g.p[q * 3 + 1], g.p[q * 3 + 2]]), u = j.map((x, c) => x - i[c]), w = k.map((x, c) => x - i[c]); a += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; } return a; };
  assert.ok(Math.abs(area(g0) - area(g1)) / area(g0) < 0.01, "the same surface (the mesh keeps millimetres)");
  const a = bounds(g0), b = bounds(g1);
  for (let k = 0; k < 3; k++) { near(a.lo[k], b.lo[k], "min"); near(a.hi[k], b.hi[k], "max"); }
  assert.equal(Object.values(p.faces).filter(x => x === 1).length, 1, "the top is one face with the material");
  assert.equal(faceOfTriangle(p).filter(f => p.faces[f] === 1).length, 6, "a polygon of 8 corners is 6 triangles");
});

test("editing keeps the part where it was: what was not moved stays where it is in the world, also for a turned part", () => {
  const m0 = toMeshPart(withBox({rotY: 40, rotX: 20}), 1), p0 = m0.parts[0];
  const top = p0.mesh.f.find(f => faceNormal(p0.mesh, f).unit[1] > 0.99).id;
  const m1 = editMesh(m0, 1, mesh => extrudeFaces(mesh, [top], 1)), p1 = m1.parts[0];
  assert.equal(p1.h, 4);
  const world = p => { const g = placedMesh(p); return [...Array(g.p.length / 3)].map((_, i) => [0, 1, 2].map(k => g.p[i * 3 + k] + [p.x, p.y, p.z][k])); };
  const w0 = world(p0), w1 = world(p1);
  const bottom = w0.sort((a, b) => a[1] - b[1]).slice(0, 4);
  for (const c of bottom) assert.ok(w1.some(d => Math.hypot(d[0] - c[0], d[1] - c[1], d[2] - c[2]) < 1e-2), `the foot corner ${c} stays`);
});

test("the mesh is kept standing on y = 0 and centred when a vertex moves out", () => {
  const m0 = toMeshPart(withBox(), 1);
  const m1 = editMesh(m0, 1, mesh => moveVertices(mesh, [0], [-3, -1, 0])), p = m1.parts[0], b = meshBounds(p.mesh);
  near(b.min[1], 0, "stands on 0"); near((b.min[0] + b.max[0]) / 2, 0, "centred x"); near((b.min[2] + b.max[2]) / 2, 0, "centred z");
  near(p.h, b.max[1], "h");
});

test("faces made by an operation take the material of the face they come from", () => {
  let m = setFaceMaterial(toMeshPart(withBox(), 1), 1, "f4", 1);   // (f4 = +y, the top)
  m = editMesh(m, 1, mesh => extrudeFaces(mesh, [4], 0.5));
  const walls = m.parts[0].mesh.f.filter(f => f.id > 6).map(f => "f" + f.id);
  assert.equal(walls.length, 4);
  assert.ok(walls.every(f => m.parts[0].faces[f] === 1));
});

test("deleting a face drops its material; a part with no faces left is an empty part, not an error", () => {
  let m = setFaceMaterial(toMeshPart(withBox(), 1), 1, "f4", 1);
  m = editMesh(m, 1, mesh => deleteFaces(mesh, [4]));
  assert.equal(m.parts[0].faces.f4, undefined);
  const empty = editMesh(m, 1, mesh => deleteFaces(mesh, mesh.f.map(f => f.id)));
  assert.equal(partMesh(empty.parts[0]).i.length, 0);
});

test("a mesh part is exported like the others, one shape per material, and a textured face has uvs in metres", () => {
  let m = addMaterial(toMeshPart(withBox(), 1), {name: "Brick", color: "#aa5533", texture: {id: "cgbricks105", meters: 1.2, fit: false}});
  m = setFaceMaterial(m, 1, "f2", 2);
  const out = exportI3d(m, {name: "x"});
  assert.match(out.i3d, /<Shape /);
  assert.deepEqual(out.textures, ["cgbricks105"]);
  const uv = partUv(m, m.parts[0]);
  assert.ok(uv.every(Number.isFinite));
});
