// Choosing several parts in the modeller (Lars, 2026-12-15): the operations on a group of parts and the maths of a marquee. The view and the page are not run here (they need a browser).
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, addPart, updateParts, moveParts, removeParts, duplicateParts, groundParts } from "../src/builder/model.mjs";
import { rectsOverlap, screenRect, rangeIds, toggleId } from "../src/builder/drag.mjs";

const three = () => { let m = sanitize({}); for (const x of [0, 2, 4]) m = addPart(m, {shape: "box", x, y: 1, z: 0}); return m; };

test("updateParts changes the same settings on every part asked for and leaves the others", () => {
  const m = updateParts(three(), [1, 3], {color: "#ff0000", collision: false});
  assert.deepEqual(m.parts.map(p => p.color === "#ff0000"), [true, false, true]);
  assert.deepEqual(m.parts.map(p => p.collision), [false, true, false]);
  assert.deepEqual(m.parts.map(p => p.id), [1, 2, 3], "ids stay");
});

test("moveParts moves a group by one step, each part from where it is, keeping their distances", () => {
  const m = moveParts(three(), [2, 3], [1, 0.5, -2]);
  assert.deepEqual(m.parts.map(p => [p.x, p.y, p.z]), [[0, 1, 0], [3, 1.5, -2], [5, 1.5, -2]]);
  assert.equal(moveParts(three(), [], [1, 1, 1]).parts[0].x, 0, "no one chosen: nothing moves");
});

test("removeParts takes out the whole group, the rest are numbered 1.. again", () => {
  const m = removeParts(three(), [1, 3]);
  assert.deepEqual(m.parts.map(p => [p.id, p.x]), [[1, 2]]);
});

test("duplicateParts puts a copy of each last, 0.5 m to the side, and says which they are", () => {
  const {model, ids} = duplicateParts(three(), [1, 3]);
  assert.equal(model.parts.length, 5);
  assert.deepEqual(ids, [4, 5]);
  assert.deepEqual(model.parts.slice(3).map(p => p.x), [0.5, 4.5]);
  assert.deepEqual(model.parts.slice(3).map(p => p.name), [model.parts[0].name + " copy", model.parts[2].name + " copy"]);
});

test("groundParts puts each part's lowest point on the ground", () => {
  const m = groundParts(three(), [1, 2]);
  assert.deepEqual(m.parts.map(p => p.y), [0, 0, 1]);
});

test("rectsOverlap: rectangles {x0, y0, x1, y1} that touch or cross, in any order of the corners", () => {
  assert.ok(rectsOverlap({x0: 0, y0: 0, x1: 10, y1: 10}, {x0: 5, y0: 5, x1: 20, y1: 20}));
  assert.ok(rectsOverlap({x0: 10, y0: 10, x1: 0, y1: 0}, {x0: 5, y0: 5, x1: 6, y1: 6}), "one inside the other, corners swapped");
  assert.ok(!rectsOverlap({x0: 0, y0: 0, x1: 4, y1: 4}, {x0: 5, y0: 5, x1: 9, y1: 9}));
});

test("screenRect is the rectangle round some points", () => {
  assert.deepEqual(screenRect([[3, 9], [1, 2], [7, 4]]), {x0: 1, y0: 2, x1: 7, y1: 9});
});

test("toggleId adds a chosen part or takes it out; rangeIds is every id between two, either way round", () => {
  assert.deepEqual(toggleId([1, 3], 2), [1, 3, 2]);
  assert.deepEqual(toggleId([1, 3, 2], 3), [1, 2]);
  assert.deepEqual(rangeIds(2, 5), [2, 3, 4, 5]);
  assert.deepEqual(rangeIds(5, 3), [3, 4, 5]);
});
