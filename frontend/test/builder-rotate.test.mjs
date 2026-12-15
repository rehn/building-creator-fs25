// Turning a group of parts about an axis through a pivot, mirroring, and revolving copies round an axis (Lars, 2026-12-15, step 2 of the modeller's group tools).
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, addPart, turnMatrix, eulerOf, centreOf, pivotOf, rotateParts, mirrorParts, revolveParts } from "../src/builder/model.mjs";

const near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
const nearAll = (a, b, e = 0.01) => a.forEach((v, i) => near(v, b[i], e));
const one = extra => addPart(sanitize({}), {shape: "box", w: 1, h: 2, d: 1, ...extra});

test("eulerOf undoes turnMatrix, for turns in every order and near the poles", () => {
  for (const [rotX, rotY, rotZ] of [[0, 0, 0], [30, 0, 0], [0, 45, 0], [0, 0, 60], [20, 70, -40], [-35, 120, 15], [89, 10, 10], [-89.5, -100, 0]]) {
    const R = turnMatrix({rotX, rotY, rotZ}), E = eulerOf(R), R2 = turnMatrix(E);
    R.forEach((row, i) => nearAll(row, R2[i], 1e-3));
  }
});

test("a part turned 90 degrees about y round a pivot goes round it, and is turned too", () => {
  // the part's middle is at (2, 1, 0) (y 0, h 2); round the origin 90 degrees about y it comes to (0, 1, -2)
  const m = rotateParts(one({x: 2}), [1], {axis: "y", angle: 90, pivot: [0, 0, 0]}), p = m.parts[0];
  nearAll(centreOf(p), [0, 1, -2]);
  near(p.rotY, 90);
  assert.equal(p.id, 1);
});

test("turning the same amount four times, a quarter each, is back where it began", () => {
  let m = one({x: 2, z: 1, rotX: 20});
  for (let k = 0; k < 4; k++) m = rotateParts(m, [1], {axis: "y", angle: 90, pivot: [0, 0, 0]});
  nearAll(centreOf(m.parts[0]), [2, 1, 1]);
  const R = turnMatrix(m.parts[0]), R0 = turnMatrix({rotX: 20, rotY: 0, rotZ: 0});
  R.forEach((row, i) => nearAll(row, R0[i], 0.01));
});

test("a group turns as one body: the distances between the parts stay", () => {
  let m = one({x: 0}); m = addPart(m, {shape: "box", w: 1, h: 1, d: 1, x: 3, z: 1});
  const before = Math.hypot(...[0, 1, 2].map(i => centreOf(m.parts[0])[i] - centreOf(m.parts[1])[i]));
  const r = rotateParts(m, [1, 2], {axis: "x", angle: 37, pivot: [1, 1, 1]});
  near(Math.hypot(...[0, 1, 2].map(i => centreOf(r.parts[0])[i] - centreOf(r.parts[1])[i])), before);
});

test("pivotOf: the middle of the choice, the origin, or the middle of another part", () => {
  let m = one({x: 0}); m = addPart(m, {shape: "box", w: 1, h: 2, d: 1, x: 4});
  nearAll(pivotOf(m, [1, 2], "centre"), [2, 1, 0]);
  assert.deepEqual(pivotOf(m, [1], "origin"), [0, 0, 0]);
  nearAll(pivotOf(m, [1], "part:2"), [4, 1, 0]);
});

test("mirrorParts mirrors the places (and the turns) about the plane through `at`, in place or as copies", () => {
  const m = one({x: 3, rotY: 30});
  const flip = mirrorParts(m, [1], {axis: "x", at: 0}).model.parts[0];
  nearAll(centreOf(flip), [-3, 1, 0]);
  near(flip.rotY, -30);
  const copy = mirrorParts(m, [1], {axis: "x", at: 0, copy: true});
  assert.equal(copy.model.parts.length, 2);
  assert.deepEqual(copy.ids, [2]);
  assert.equal(copy.model.parts[0].x, 3, "the original stays");
});

test("revolveParts makes copies round an axis, evenly over a full turn or an arc", () => {
  const m = one({x: 2});
  const r = revolveParts(m, [1], {axis: "y", pivot: [0, 0, 0], count: 4, sweep: 360});
  assert.equal(r.model.parts.length, 4);
  assert.deepEqual(r.ids, [2, 3, 4]);
  nearAll(centreOf(r.model.parts[1]), [0, 1, -2]);
  nearAll(centreOf(r.model.parts[2]), [-2, 1, 0]);
  nearAll(centreOf(r.model.parts[3]), [0, 1, 2]);
  const arc = revolveParts(m, [1], {axis: "y", pivot: [0, 0, 0], count: 3, sweep: 90});
  nearAll(centreOf(arc.model.parts[2]), [0, 1, -2]);   // (an arc: the last copy is at the end of it)
});

test("revolve takes a group and keeps each copy's own look, and stops at the most parts", () => {
  let m = one({x: 2, color: "#ff0000"}); m = addPart(m, {shape: "cylinder", x: 3, color: "#00ff00"});
  const r = revolveParts(m, [1, 2], {axis: "y", pivot: [0, 0, 0], count: 3});
  assert.equal(r.model.parts.length, 6);
  assert.deepEqual(r.model.parts.map(p => p.color), ["#ff0000", "#00ff00", "#ff0000", "#00ff00", "#ff0000", "#00ff00"]);
  const big = revolveParts(one({x: 2}), [1], {axis: "y", pivot: [0, 0, 0], count: 100000});
  assert.ok(big.model.parts.length <= 200);
});
