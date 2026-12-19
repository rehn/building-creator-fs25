// Simplify (Lars, 2026-12-19): fewer faces for a mesh with as little change of shape as can be (edge collapse by quadric error), for a heavy import or for the game. Pure maths plus a source check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cubeMesh, meshBounds } from "../src/builder/mesh.mjs";
import { simplifyMesh } from "../src/builder/meshEdit.mjs";
import { sanitize, addPart, toMeshPart } from "../src/builder/model.mjs";

/** n by n quads on the ground, facing up, 1 m each */
const grid = n => {
  const v = [], f = [];
  for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) v.push(x, 0, z);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { const a = z * (n + 1) + x; f.push({id: z * n + x + 1, v: [a, a + n + 1, a + n + 2, a + 1]}); }
  return {v, f, next: n * n + 1};
};
const tris = m => m.f.reduce((s, f) => s + f.v.length - 2, 0);
const closed = m => { const d = new Map(); for (const f of m.f) f.v.forEach((a, k) => { const key = `${a}>${f.v[(k + 1) % f.v.length]}`; d.set(key, (d.get(key) || 0) + 1); }); return [...d.keys()].every(k => { const [a, b] = k.split(">"); return d.get(k) === 1 && d.get(`${b}>${a}`) === 1; }); };
const volume = m => { let vol = 0; for (const f of m.f) for (let k = 1; k < f.v.length - 1; k++) { const p = [f.v[0], f.v[k], f.v[k + 1]].map(i => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]]), [a, b, c] = p; vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6; } return vol; };

test("a flat grid loses most of its faces and stays flat, with the same border", () => {
  const m = grid(10), {mesh} = simplifyMesh(m, {ratio: 0.2}), b = meshBounds(mesh);
  assert.ok(tris(mesh) <= Math.ceil(200 * 0.2) + 1, `${tris(mesh)} triangles`); assert.ok(tris(mesh) >= 2);
  assert.ok(mesh.v.every((x, i) => i % 3 !== 1 || x === 0), "all on the ground");
  assert.deepEqual([b.min[0], b.max[0], b.min[2], b.max[2]], [0, 10, 0, 10], "the border is where it was");
  assert.ok(mesh.f.every(f => f.v.length === 3), "triangles");
  assert.equal(mesh.v.length / 3, new Set(mesh.f.flatMap(f => f.v)).size, "no vertex nothing uses");
});

test("a ball: about the share of faces kept, still closed, and nearly as big", () => {
  const ball = toMeshPart(addPart(sanitize({}), {shape: "sphere", r: 1, seg: 24}), 1).parts[0].mesh, before = tris(ball), vol0 = Math.abs(volume(ball));
  assert.ok(closed(ball), "to begin with");
  const {mesh} = simplifyMesh(ball, {ratio: 0.4});
  assert.ok(Math.abs(tris(mesh) - before * 0.4) <= 3, `${tris(mesh)} of ${before}`); assert.ok(closed(mesh), "still closed"); assert.ok(volume(mesh) > 0, "still faces out");
  assert.ok(Math.abs(volume(mesh) - vol0) / vol0 < 0.15, `volume ${volume(mesh)} vs ${vol0}`);
});

test("a cube is not squashed by a small ask, and an ask for more than there is gives the mesh back; the least it goes to is a closed solid", () => {
  const cube = cubeMesh([2, 2, 2]);
  assert.equal(simplifyMesh(cube, {ratio: 1}).mesh, cube); assert.equal(simplifyMesh(cube, {target: 100}).mesh, cube);
  const small = simplifyMesh(cube, {target: 4}).mesh;
  assert.ok(tris(small) >= 4 && closed(small), "a closed solid of at least 4 faces");
});

test("every face of the result comes from a face of the mesh: a quad that was cut in two has its second half in `made` (for the material), the ids that are left are those of the faces", () => {
  const m = grid(6), {mesh, made} = simplifyMesh(m, {ratio: 0.5}), ids = new Set(m.f.map(f => f.id));
  for (const f of mesh.f) assert.ok(ids.has(f.id) || made[f.id] !== undefined, `face ${f.id}`);
  for (const [to, from] of Object.entries(made)) assert.ok(ids.has(from) && !ids.has(Number(to)), `${to} comes from ${from}`);
  assert.equal(mesh.next > Math.max(...mesh.f.map(f => f.id)), true);
});

test("the target is a count of faces: at most that many triangles when the shape lets it go that far; maxError stops it early on a shape that is not flat", () => {
  const ball = toMeshPart(addPart(sanitize({}), {shape: "sphere", r: 1, seg: 24}), 1).parts[0].mesh;
  assert.ok(tris(simplifyMesh(ball, {target: 100}).mesh) <= 100);
  const strict = simplifyMesh(ball, {ratio: 0.1, maxError: 1e-9}).mesh;
  assert.ok(tris(strict) > tris(ball) * 0.1, "stopped before it was damaged");
});

test("the mesh card has Simplify with the share of faces to keep", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  assert.match(src, /simplifyMesh\(/); assert.match(src, /t\("Simplify"\)/);
});
