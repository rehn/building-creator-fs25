// Scale on the object (Lars, 2026-12-18): the Scale cubes also work on whole parts: the sizes of the part change (a box's w, h, d; a cylinder's r and h; a mesh's vertices) and the places scale about the pivot.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sanitize, addPart, scaleParts, pivotOf, partMesh } from "../src/builder/model.mjs";
import { meshBounds, cubeMesh } from "../src/builder/mesh.mjs";

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-3, `${msg}: ${a} vs ${b}`);
const centre = p => [p.x, p.y + p.h / 2, p.z];
const one = extra => addPart(sanitize({}), {shape: "box", w: 2, h: 1, d: 4, x: 1, y: 0, z: 0, ...extra});

test("a box scaled along an axis changes that size only, about the pivot (its own middle by default)", () => {
  const m = one(), pivot = pivotOf(m, [1], "centre");
  for (const [axis, key] of [["x", "w"], ["y", "h"], ["z", "d"]]) {
    const p = scaleParts(m, [1], {axis, k: 2, pivot}).parts[0], q = m.parts[0];
    for (const s of ["w", "h", "d"]) near(p[s], s === key ? q[s] * 2 : q[s], `${axis}: ${s}`);
    for (let i = 0; i < 3; i++) near(centre(p)[i], centre(q)[i], `${axis}: the middle stays`);
  }
});

test("all axes: every size of a box, the radius and height of a cylinder, a ball's radius, a pipe's wall", () => {
  let m = one(); let p = scaleParts(m, [1], {axis: "all", k: 0.5, pivot: [1, 0.5, 0]}).parts[0];
  assert.deepEqual([p.w, p.h, p.d], [1, 0.5, 2]);
  m = addPart(sanitize({}), {shape: "cylinder", r: 0.4, h: 2}); p = scaleParts(m, [1], {axis: "all", k: 2}).parts[0];
  near(p.r, 0.8, "r"); near(p.h, 4, "h");
  p = scaleParts(m, [1], {axis: "y", k: 2}).parts[0]; near(p.r, 0.4, "a stretch up leaves the radius"); near(p.h, 4, "and doubles the height");
  m = addPart(sanitize({}), {shape: "sphere", r: 0.5}); near(scaleParts(m, [1], {axis: "all", k: 3}).parts[0].r, 1.5, "a ball grows");
  m = addPart(sanitize({}), {shape: "pipe", r: 0.5, t: 0.1, h: 2}); p = scaleParts(m, [1], {axis: "all", k: 2}).parts[0]; near(p.t, 0.2, "wall"); near(p.r, 1, "r");
});

test("a round part stretched along one sideways axis widens only that way (it becomes a mesh, the radius cannot differ in x and z)", () => {
  for (const shape of ["cylinder", "cone", "pipe", "sphere"]) {
    const m = addPart(sanitize({}), {shape, r: 0.5, h: 2, t: 0.1}), q = m.parts[0], b0 = meshBounds({v: partMesh(q).p, f: []});
    for (const [axis, i] of [["x", 0], ["z", 2]]) {
      const p = scaleParts(m, [1], {axis, k: 3, pivot: centre(q)}).parts[0], b = meshBounds({v: partMesh(p).p, f: []});
      assert.equal(p.shape, "mesh", shape);
      for (let k = 0; k < 3; k++) near(b.max[k] - b.min[k], (b0.max[k] - b0.min[k]) * (k === i ? 3 : 1), `${shape} ${axis}: size ${k}`);
    }
  }
});

test("several parts: their places scale about the pivot as well, along that axis only", () => {
  let m = one({x: 0, z: 0}); m = addPart(m, {shape: "box", w: 1, h: 1, d: 1, x: 4, y: 0, z: 2});
  const out = scaleParts(m, [1, 2], {axis: "x", k: 2, pivot: [0, 0, 0]});
  near(out.parts[1].x, 8, "x scaled about the pivot"); near(out.parts[1].z, 2, "z not"); near(out.parts[1].w, 2, "its width doubled");
});

test("a part that is turned a quarter about y: a stretch along the world x changes its own depth", () => {
  const m = one({rotY: 90}), p = scaleParts(m, [1], {axis: "x", k: 2, pivot: centre(m.parts[0])}).parts[0];
  near(p.d, 8, "d (it lies along the world x now)"); near(p.w, 2, "w");
});

test("a mesh part is stretched in its vertices along the world axis, whatever the turn", () => {
  let m = addPart(sanitize({}), {shape: "mesh", mesh: cubeMesh([2, 2, 4]), rotY: 30});
  const before = meshBounds({v: partMesh(m.parts[0]).p, f: []});
  const p = scaleParts(m, [1], {axis: "all", k: 2, pivot: centre(m.parts[0])}).parts[0], after = meshBounds({v: partMesh(p).p, f: []});
  near(after.max[0] - after.min[0], (before.max[0] - before.min[0]) * 2, "twice as wide");
  near(p.h, 4, "twice as high");
});

test("nothing happens for a factor of 1, an unknown part or a factor of 0", () => {
  const m = one();
  assert.deepEqual(scaleParts(m, [1], {axis: "x", k: 1}), m);
  assert.deepEqual(scaleParts(m, [9], {axis: "x", k: 2}), m);
  assert.deepEqual(scaleParts(m, [1], {axis: "x", k: 0}), m);
});

test("the view offers Scale on objects too and tells the page (onScale); the toolbar button is not only for mesh editing", () => {
  const view = readFileSync(new URL("../src/builder/view.mjs", import.meta.url), "utf8"), src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  assert.match(view, /onScale/); assert.match(src, /scaleParts\(/);
  assert.doesNotMatch(src, /aria-pressed=\{tool === "scale"\} disabled=/);
});
