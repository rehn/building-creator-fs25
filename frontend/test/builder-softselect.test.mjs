// Soft selection (Lars, 2026-12-19): moving, turning or scaling the chosen vertices takes the ones near them along, less and less the farther away they are (proportional editing). Pure maths plus a source check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cubeMesh } from "../src/builder/mesh.mjs";
import { softWeight, softSelection, softMove, softScale, softRotate, softScaleAlong, moveVertices, scaleVertices, rotateVertices, scaleAlong } from "../src/builder/meshEdit.mjs";

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 2e-3, `${msg}: ${a} vs ${b}`);
const at = (m, i) => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];
/** a row of vertices 1 m apart along x: 0, 1, 2, 3, 4, 5 */
const row = () => ({v: [0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0, 4, 0, 0, 5, 0, 0], f: [], next: 1});

test("softWeight: 1 on the spot, 0 at the radius and beyond, smoothly less in between, never rising", () => {
  near(softWeight(0, 2), 1, "on the spot"); near(softWeight(2, 2), 0, "at the radius"); assert.equal(softWeight(5, 2), 0);
  near(softWeight(1, 2), 0.5, "half way is half");
  let last = 1; for (let d = 0; d <= 2; d += 0.1) { const w = softWeight(d, 2); assert.ok(w <= last + 1e-12 && w >= 0); last = w; }
  assert.equal(softWeight(0, 0), 1); assert.equal(softWeight(1, 0), 0, "no radius: only the spot");
});

test("softSelection: the chosen vertices weigh 1, the others by their distance to the nearest chosen one, those out of reach are not in it", () => {
  const m = row(), s = softSelection(m, [2], 2);
  assert.equal(s.weights.get(2), 1); near(s.weights.get(1), 0.5, "1 m away of 2"); near(s.weights.get(3), 0.5, "…also on the other side"); assert.ok(!s.weights.has(0) && !s.weights.has(4) && !s.weights.has(5), "2 m away is out");
  assert.deepEqual([...s.ids].sort(), [1, 2, 3]);
  const two = softSelection(m, [0, 5], 1.5);   // (two chosen: each vertex goes by the nearer one)
  near(two.weights.get(1), softWeight(1, 1.5), "near 0"); near(two.weights.get(4), softWeight(1, 1.5), "near 5"); assert.ok(!two.weights.has(2) && !two.weights.has(3));
  assert.deepEqual([...softSelection(m, [2], 0).ids], [2], "no radius, no neighbours"); assert.deepEqual(softSelection(m, [], 3).ids, []);
});

test("softMove: the chosen vertex moves all of the way, the neighbours by their weight, the rest not at all; without a radius it is the plain move", () => {
  const m = row(), out = softMove(m, [2], [0, 1, 0], 2);
  near(at(out, 2)[1], 1, "chosen"); near(at(out, 1)[1], 0.5, "1 m away"); near(at(out, 3)[1], 0.5, "1 m away"); assert.equal(at(out, 0)[1], 0); assert.equal(at(out, 5)[1], 0);
  assert.deepEqual(softMove(m, [2], [0, 1, 0], 0), moveVertices(m, [2], [0, 1, 0]));
  assert.deepEqual(moveVertices(m, [2, 3], [0, 1, 0], new Map([[2, 1], [3, 0.25]])).v.filter((_, i) => i % 3 === 1), [0, 0, 1, 0.25, 0, 0]);
});

test("softScale: the chosen are scaled about their own middle, the neighbours by a share of the scale", () => {
  const m = cubeMesh([2, 2, 2]), top = m.v.map((_, i) => i).filter(i => i % 3 === 1 && m.v[i] > 1).map(i => (i - 1) / 3);
  const hard = scaleVertices(m, top, 2), soft = softScale(m, top, 2, 0);
  assert.deepEqual(soft, hard, "no radius: the plain scale");
  const wide = softScale(m, top, 2, 3), bottom = [0, 1, 2, 3, 4, 5, 6, 7].filter(i => !top.includes(i));
  for (const i of top) assert.deepEqual(at(wide, i), at(hard, i), "the chosen as without soft");
  for (const i of bottom) { const x = Math.abs(at(wide, i)[0]), w = softWeight(2, 3); near(x, 1 + w, "the bottom corner is scaled by 1 + (2 - 1) * weight about the same middle"); }
});

test("softRotate and softScaleAlong: a share of the turn and of the stretch for the neighbours", () => {
  const m = row(), r = softRotate(m, [2], 1, 90, 2);   // (the chosen vertex alone: turning it about its own middle does nothing; the neighbours turn about THAT middle by half)
  const m2 = {v: [0, 0, 0, 1, 0, 0, 2, 0, 0], f: [], next: 1}, t = softRotate(m2, [0], 2, 90, 2, [0, 0, 0]);
  near(at(t, 0)[0], 0, "the centre stays"); near(at(t, 1)[0], Math.cos(Math.PI / 4), "a vertex 1 m away at weight 0.5 turns 45 degrees"); near(at(t, 1)[1], Math.sin(Math.PI / 4), "…");
  assert.equal(at(t, 2)[0], 2, "out of reach");
  assert.deepEqual(softRotate(m, [2], 1, 90, 0), rotateVertices(m, [2], 1, 90));
  const s = softScaleAlong(m2, [0], [1, 0, 0], 3, 2, [0, 0, 0]);
  near(at(s, 1)[0], 1 + (3 - 1) * 0.5 * 1, "stretched by 1 + (k - 1) * weight along x"); assert.deepEqual(softScaleAlong(m2, [0], [1, 0, 0], 3, 0, [0, 0, 0]), scaleAlong(m2, [0], [1, 0, 0], 3, [0, 0, 0]));
  void r;
});

test("the card has the soft selection (a switch and a radius), the view shades the vertices it reaches, and the arrows, rings and cubes use it", () => {
  const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8"), view = readFileSync(new URL("../src/builder/view.mjs", import.meta.url), "utf8");
  assert.match(src, /Soft selection/); assert.match(src, /softMove\(/); assert.match(src, /softRotate\(/); assert.match(src, /softScale\(/); assert.match(src, /softScaleAlong\(/);
  assert.match(view, /edit\.soft/);
});
