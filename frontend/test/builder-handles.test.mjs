// The handles in the modeller's view: the maths of sliding along an axis and turning about one (view.mjs draws them; that needs a browser, so it is NOT tried).
import { test } from "node:test";
import assert from "node:assert/strict";
import { axisParam, slideAlong, turnAngle, snapAngle, ANGLE_STEP } from "../src/builder/drag.mjs";

const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m}: ${a} is not ${b}`);

test("axisParam: where on the axis line the mouse's ray comes closest; null when the ray runs along the axis", () => {
  // a ray from above straight down at x = 3 meets the x axis at 3
  near(axisParam([3, 5, 0], [0, -1, 0], [0, 0, 0], [1, 0, 0]), 3, "x axis");
  // seen from the side the y axis through (1, 0, 0) is reached at the ray's height
  near(axisParam([1, 2, 9], [0, 0, -1], [1, 0, 0], [0, 1, 0]), 2, "y axis");
  assert.equal(axisParam([0, 5, 0], [1, 0, 0], [0, 0, 0], [1, 0, 0]), null);
});

test("slideAlong: how far the mouse has slid along the axis since it was taken, in steps of 5 cm", () => {
  const d = slideAlong({origin: [3.02, 5, 0], dir: [0, -1, 0]}, {origin: [1, 5, 0], dir: [0, -1, 0]}, [0, 0, 0], [1, 0, 0]);
  near(d, 2, "from 1 to 3.02 snaps to 2");
  assert.equal(slideAlong({origin: [0, 5, 0], dir: [1, 0, 0]}, {origin: [1, 5, 0], dir: [0, -1, 0]}, [0, 0, 0], [1, 0, 0]), 0);
});

test("turnAngle: the angle the mouse has turned about the axis through the centre, right-handed (anticlockwise seen from the axis's end)", () => {
  // about y: from +x towards -z is anticlockwise seen from above
  const ray = (x, z) => ({origin: [x, 5, z], dir: [0, -1, 0]});
  near(turnAngle(ray(0, -2), ray(2, 0), [0, 0, 0], "y"), 90, "x to -z");
  near(turnAngle(ray(0, 2), ray(2, 0), [0, 0, 0], "y"), -90, "x to +z");
  // about z: from +x towards +y
  near(turnAngle({origin: [0, 2, 5], dir: [0, 0, -1]}, {origin: [2, 0, 5], dir: [0, 0, -1]}, [0, 0, 0], "z"), 90, "z");
  // about x: from +y towards +z
  near(turnAngle({origin: [5, 0, 2], dir: [-1, 0, 0]}, {origin: [5, 2, 0], dir: [-1, 0, 0]}, [0, 0, 0], "x"), 90, "x");
  assert.equal(turnAngle({origin: [0, 5, 0], dir: [1, 0, 0]}, ray(2, 0), [0, 0, 0], "y"), null);
});

test("snapAngle: to steps of 5 degrees, -0 is 0", () => {
  assert.equal(ANGLE_STEP, 5);
  assert.equal(snapAngle(12), 10);
  assert.equal(snapAngle(13), 15);
  assert.equal(snapAngle(-2), 0);
  assert.ok(Object.is(snapAngle(-1), 0));
});

test("the steps can be set: a move in 25 cm, 0 for free; a turn in 15 degrees", async () => {
  const { dragTarget } = await import("../src/builder/drag.mjs");
  assert.deepEqual(dragTarget([0, 0, 0], [0, 0, 0], [0.37, 0, 0.12], false, 0.25), [0.25, 0, 0]);
  assert.deepEqual(dragTarget([0, 0, 0], [0, 0, 0], [0.123, 0, 0], false, 0), [0.123, 0, 0]);
  near(slideAlong({origin: [3.02, 5, 0], dir: [0, -1, 0]}, {origin: [1, 5, 0], dir: [0, -1, 0]}, [0, 0, 0], [1, 0, 0], 0.5), 2, "slide in halves");
  assert.equal(snapAngle(20, 15), 15);
  assert.equal(snapAngle(23.4, 0), 23.4);
});
