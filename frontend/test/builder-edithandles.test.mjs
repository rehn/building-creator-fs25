// Handles in mesh editing: the rings turn and the cubes scale the chosen vertices (Lars, 2026-12-18). Pure maths plus a source check of the wiring.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cubeMesh, meshBounds } from "../src/builder/mesh.mjs";
import { rotateVertices, scaleAlong } from "../src/builder/meshEdit.mjs";

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`);
const at = (m, i) => [m.v[i * 3], m.v[i * 3 + 1], m.v[i * 3 + 2]];
const read = f => readFileSync(new URL(f, import.meta.url), "utf8");

test("rotateVertices takes a direction as the axis too (a ring turns about a world axis, a slanted one in the frame of the part)", () => {
  const m = cubeMesh([2, 2, 4]), all = [...Array(8).keys()], s = Math.SQRT1_2;
  const r = rotateVertices(m, all, [0, 1, 0], 90), q = rotateVertices(m, all, 1, 90);
  for (let i = 0; i < 8; i++) for (let k = 0; k < 3; k++) near(at(r, i)[k], at(q, i)[k], "same as axis 1");
  const b = meshBounds(rotateVertices(m, all, [s, 0, s], 180));
  near(b.max[0] - b.min[0], 4, "a half turn about the diagonal of x and z swaps the width and the depth");
});

test("scaleAlong stretches along one direction only, about the middle of the chosen vertices", () => {
  const m = cubeMesh([2, 2, 4]), all = [...Array(8).keys()], s = Math.SQRT1_2;
  const bt = meshBounds(scaleAlong(m, all, [0, 0, 1], 2));
  near(bt.max[2] - bt.min[2], 8, "z doubled"); near(bt.max[0] - bt.min[0], 2, "x as before");
  const bd = meshBounds(scaleAlong(m, all, [s, 0, s], 2));
  assert.ok(bd.max[0] - bd.min[0] > 2 && bd.max[2] - bd.min[2] > 4, "a slanted stretch changes both");
  const half = scaleAlong(m, [0], [1, 0, 0], 3);
  for (let i = 1; i < 8; i++) assert.deepEqual(at(half, i), at(m, i), "not chosen: not moved");
  assert.deepEqual(scaleAlong(m, [], [1, 0, 0], 3), m);
});

test("the view has the scale handles and tells the page what the rings and the cubes did in mesh editing; the toolbar has Scale", () => {
  const view = read("../src/builder/view.mjs"), src = read("../src/builder/Builder.tsx");
  assert.match(view, /kind: "scale"/); assert.match(view, /onEditTurn/); assert.match(view, /onEditScale/);
  assert.match(src, /editTurn/); assert.match(src, /editScale/); assert.match(src, /setTool\(tool === "scale" \? "none" : "scale"\)/);
});
