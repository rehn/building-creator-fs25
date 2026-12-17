// The maths of the UV window: where the island is drawn and what dragging it changes (builder/uvWindow.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { windowOf, toScreen, toUv, moveBy, scaleBy, turnBy } from "../src/builder/uvWindow.mjs";

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg ?? ""} ${a} vs ${b}`);
const sq = [[0, 0], [2, 0], [2, 1], [0, 1]];

test("the window is centred on the island and shows at least two repeats, more when the island is moved far", () => {
  const w = windowOf(sq);
  near(w.u0 + w.span / 2, 1); near(w.v0 + w.span / 2, 0.5); assert.ok(w.span >= 2);
  assert.ok(windowOf(sq, {du: 10}).span > w.span, "the moved island fits");
  assert.ok(windowOf(sq, {su: 5}).span > w.span, "and the scaled one");
});

test("toScreen and toUv are each other's inverse, v runs up the canvas", () => {
  const w = {u0: -1, v0: 0, span: 4};
  assert.deepEqual(toScreen(w, 200, [-1, 4]), [0, 0], "the top left");
  assert.deepEqual(toScreen(w, 200, [3, 0]), [200, 200], "the bottom right");
  const back = toUv(w, 200, toScreen(w, 200, [0.3, 1.7])); near(back[0], 0.3); near(back[1], 1.7);
});

test("dragging moves the island by what the pointer moved, in repeats", () => {
  const w = {u0: 0, v0: 0, span: 4}, p = moveBy({du: 0.5}, w, 200, [100, 100], [150, 50]);
  near(p.du, 0.5 + 1); near(p.dv, 0 + 1);
});

test("dragging a corner away from the middle scales up, towards it scales down, the sign (a mirror) stays", () => {
  const w = {u0: 0, v0: 0, span: 4}, c = [100, 100];
  const up = scaleBy({}, w, 200, c, [150, 100], [200, 100]); near(up.su, 2); near(up.sv, 2);
  const down = scaleBy({su: -2, sv: 1}, w, 200, c, [200, 100], [150, 100]); near(down.su, -1); near(down.sv, 0.5);
  const free = scaleBy({}, w, 200, c, [150, 150], [200, 150], true); near(free.su, 2); near(free.sv, 1, "free: only u changed");
  const turned = scaleBy({rot: 90}, w, 200, c, [150, 100], [200, 100], true); near(turned.su, 1); near(turned.sv, 2, "along the island's own axes");
});

test("a scale is kept between 0.05 and 20", () => {
  const w = {u0: 0, v0: 0, span: 4}, c = [100, 100];
  assert.equal(scaleBy({}, w, 200, c, [101, 100], [200, 100]).su, 20);
  assert.equal(scaleBy({}, w, 200, c, [200, 100], [101, 100]).su, 0.05);
});

test("turning: the angle the pointer went round the middle, anticlockwise on the screen, optionally in steps", () => {
  const c = [100, 100];
  near(turnBy({}, c, [150, 100], [100, 50]).rot, 90);
  near(turnBy({rot: 350}, c, [150, 100], [100, 50]).rot, 80, "wraps round");
  near(turnBy({}, c, [150, 100], [100, 50], 15).rot, 90);
  near(turnBy({}, c, [150, 100], [145, 87], 15).rot, 15, "snapped");
});
