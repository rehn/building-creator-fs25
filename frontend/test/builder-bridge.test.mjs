// Bridge (Lars, 2026-12-19): two faces taken away and a tunnel of faces between where they were (a handle, a pipe between two blocks). Pure maths plus a source check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cubeMesh, faceNormal } from "../src/builder/mesh.mjs";
import { bridgeFaces, recalcNormals, deleteFaces } from "../src/builder/meshEdit.mjs";

/** two cubes, the first 0 to 2 high, the second 4 to 6, side by side on y: ids 1-6 and 7-12 */
const stacked = (turn = 0) => {
  const a = cubeMesh([2, 2, 2]), b = cubeMesh([2, 2, 2]), n = a.v.length / 3, c = Math.cos(turn), s = Math.sin(turn);
  const bv = b.v.map((x, k) => k % 3 === 1 ? x + 4 : x), turned = [];
  for (let i = 0; i < bv.length; i += 3) turned.push(bv[i] * c - bv[i + 2] * s, bv[i + 1], bv[i] * s + bv[i + 2] * c);
  return {v: [...a.v, ...turned], f: [...a.f, ...b.f.map((f, i) => ({id: a.f.length + i + 1, v: f.v.map(v => v + n)}))], next: 13};
};
const faceUp = (m, id) => m.f.find(f => f.id === id);
const topOf = (m, from, to) => m.f.filter(f => f.id >= from && f.id <= to).find(f => faceNormal(m, f).unit[1] > 0.99).id;
const bottomOf = (m, from, to) => m.f.filter(f => f.id >= from && f.id <= to).find(f => faceNormal(m, f).unit[1] < -0.99).id;
const closed = m => { const d = new Map(); for (const f of m.f) f.v.forEach((a, k) => { const key = `${a}>${f.v[(k + 1) % f.v.length]}`; d.set(key, (d.get(key) || 0) + 1); }); return [...d.keys()].every(k => { const [a, b] = k.split(">"); return d.get(k) === 1 && d.get(`${b}>${a}`) === 1; }); };

test("the top of one block and the bottom of the one over it: both go, four faces join them, the result is closed and every face points out (recalculating does not change it)", () => {
  const m = stacked(), a = topOf(m, 1, 6), b = bottomOf(m, 7, 12), {mesh, made} = bridgeFaces(m, [a, b]);
  assert.equal(mesh.f.length, 12 - 2 + 4); assert.ok(!mesh.f.some(f => f.id === a || f.id === b)); assert.ok(closed(mesh));
  assert.deepEqual(recalcNormals(mesh), mesh, "already agreeing and facing out");
  assert.equal(Object.keys(made).length, 4); for (const from of Object.values(made)) assert.equal(from, a, "the new faces take the material of the first face");
  assert.deepEqual(mesh.v, m.v, "no vertices added or taken away");
});

test("the other block turned a quarter: the corners are matched as near as they can be and the result is still closed and agreeing", () => {
  for (const turn of [Math.PI / 2, Math.PI, 0.3]) {
    const m = stacked(turn), {mesh} = bridgeFaces(m, [topOf(m, 1, 6), bottomOf(m, 7, 12)]);
    assert.equal(mesh.f.length, 14); assert.ok(closed(mesh), `closed for ${turn}`); assert.deepEqual(recalcNormals(mesh), mesh);
  }
});

test("segments: rings of new vertices between, and a face for every step; the rings lie between the two ends", () => {
  const m = stacked(), {mesh} = bridgeFaces(m, [topOf(m, 1, 6), bottomOf(m, 7, 12)], {segments: 3});
  assert.equal(mesh.f.length, 12 - 2 + 12); assert.equal(mesh.v.length / 3, m.v.length / 3 + 8); assert.ok(closed(mesh));
  const ys = [...new Set(mesh.v.filter((_, i) => i % 3 === 1).map(y => Math.round(y * 1000) / 1000))].sort((p, q) => p - q);
  assert.deepEqual(ys, [0, 2, 2.667, 3.333, 4, 6]);
});

test("nothing happens for one face or three, two faces with another number of corners, the same face twice, or two faces that touch", () => {
  const m = stacked(), a = topOf(m, 1, 6), b = bottomOf(m, 7, 12);
  assert.deepEqual(bridgeFaces(m, [a]).mesh, m); assert.deepEqual(bridgeFaces(m, [a, b, 1]).mesh, m); assert.deepEqual(bridgeFaces(m, [a, a]).mesh, m);
  assert.deepEqual(bridgeFaces(m, [a, 1]).mesh, m, "the top and a side of the same cube touch");
  const tri = {v: [...m.v, 0, 9, 0, 1, 9, 0, 0, 9, 1], f: [...m.f, {id: 13, v: [m.v.length / 3, m.v.length / 3 + 1, m.v.length / 3 + 2]}], next: 14};
  assert.deepEqual(bridgeFaces(tri, [a, 13]).mesh, tri);
  assert.deepEqual(bridgeFaces(m, [a, 99]).mesh, m);
});

test("two faces that face the same way still get a tunnel (it is up to you): the mesh is closed", () => {
  const m = stacked(), a = topOf(m, 1, 6), b = topOf(m, 7, 12), {mesh} = bridgeFaces(m, [a, b]);
  assert.equal(mesh.f.length, 14); assert.ok(closed(mesh));
});

test("the mesh card has Bridge for two chosen faces, with the number of segments", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  assert.match(src, /bridgeFaces\(/); assert.match(src, /t\("Bridge"\)/);
});
