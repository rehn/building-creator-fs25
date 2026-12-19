// Dissolve edges and merge faces (Lars, 2026-12-19): take away the edge between two faces so that they are one face; a vertex that is only a point on a straight edge afterwards goes too. Pure maths plus a source check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cubeMesh, edgeId, faceNormal } from "../src/builder/mesh.mjs";
import { dissolveEdges, mergeFaces } from "../src/builder/meshEdit.mjs";

/** n quads in a row on the ground, facing up: vertices (i, 0, 0) and (i, 0, 1) */
const strip = n => ({v: Array.from({length: n + 1}, (_, i) => [i, 0, 0, i, 0, 1]).flat(), f: Array.from({length: n}, (_, i) => ({id: i + 1, v: [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]})), next: n + 1});
const up = (m, f) => faceNormal(m, f).unit[1];

test("two quads side by side: dissolving the edge between them makes one rectangle (the points on its long sides go)", () => {
  const m = strip(2), out = dissolveEdges(m, [edgeId(2, 3)]);
  assert.equal(out.f.length, 1); assert.equal(out.f[0].id, 1, "keeps the lower id"); assert.equal(out.f[0].v.length, 4); assert.equal(out.v.length / 3, 6 - 2, "the two vertices that were on the straight sides are gone (6 vertices became 4)");
  assert.ok(up(out, out.f[0]) > 0.99, "still faces up");
});

test("a cube: dissolving the edge between the top and the front makes one face of 6 corners and the cube has 5 faces; the vertices stay (the corners are on other faces too)", () => {
  const m = cubeMesh([2, 2, 2]), top = m.f.find(f => faceNormal(m, f).unit[1] > 0.99), front = m.f.find(f => faceNormal(m, f).unit[2] > 0.99);
  const shared = top.v.filter(v => front.v.includes(v)); assert.equal(shared.length, 2);
  const out = dissolveEdges(m, [edgeId(shared[0], shared[1])]);
  assert.equal(out.f.length, 5); assert.equal(out.v.length / 3, 8); assert.ok(out.f.some(f => f.v.length === 6));
});

test("an edge on the border, an edge that three faces share, or one that does not exist, does nothing; an empty choice gives the mesh back", () => {
  const m = strip(2);
  assert.deepEqual(dissolveEdges(m, [edgeId(0, 1)]), m); assert.deepEqual(dissolveEdges(m, [edgeId(0, 5)]), m); assert.deepEqual(dissolveEdges(m, []), m);
  const fin = {v: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1], f: [{id: 1, v: [0, 1, 2]}, {id: 2, v: [1, 0, 3]}, {id: 3, v: [0, 1, 4]}], next: 4};
  assert.deepEqual(dissolveEdges(fin, [edgeId(0, 1)]), fin);
});

test("several edges at once: the three inner edges of a strip of four quads make one rectangle", () => {
  const out = dissolveEdges(strip(4), [edgeId(2, 3), edgeId(4, 5), edgeId(6, 7)]);
  assert.equal(out.f.length, 1); assert.equal(out.f[0].v.length, 4); assert.equal(out.v.length / 3, 4);
});

test("merge faces: the chosen faces that touch become one; an L of three quads is a face of six corners; faces that do not touch stay apart; one face is left alone", () => {
  const l = {v: [0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 0, 1, 1, 0, 1, 2, 0, 1, 0, 0, 2, 1, 0, 2], f: [{id: 1, v: [0, 3, 4, 1]}, {id: 2, v: [1, 4, 5, 2]}, {id: 3, v: [3, 6, 7, 4]}], next: 4};
  const out = mergeFaces(l, [1, 2, 3]);
  assert.equal(out.f.length, 1); assert.equal(out.f[0].v.length, 6, "an L has 6 corners (the points on its straight sides are gone, the inner corner stays)");
  const s = strip(5), two = mergeFaces(s, [1, 2, 4, 5]);
  assert.equal(two.f.length, 3, "1+2 and 4+5 are two faces, 3 stays"); assert.deepEqual(two.f.map(f => f.id).sort(), [1, 3, 4]);
  assert.deepEqual(mergeFaces(strip(3), [2]), strip(3)); assert.deepEqual(mergeFaces(strip(3), []), strip(3));
});

test("a long strip merged whole is one rectangle, so no face gets more corners than a face may have", () => {
  const m = strip(20), out = mergeFaces(m, m.f.map(f => f.id));
  assert.equal(out.f.length, 1); assert.equal(out.f[0].v.length, 4); assert.ok(out.f.every(f => f.v.length <= 32));
});

test("the mesh card has Dissolve edges (edge mode) and Merge faces (face mode)", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  assert.match(src, /dissolveEdges\(/); assert.match(src, /mergeFaces\(/); assert.match(src, /Dissolve edges/); assert.match(src, /Merge faces/);
});
