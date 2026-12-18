// Extrude with the mouse (Lars, 2026-12-18): with faces chosen an arrow along their normal pulls them out when dragged. Pure maths plus a source check of the wiring.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cubeMesh, faceNormal } from "../src/builder/mesh.mjs";
import { facesDirection, extrudeFaces } from "../src/builder/meshEdit.mjs";

const near = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, `${msg}: ${a} vs ${b}`);
const read = f => readFileSync(new URL(f, import.meta.url), "utf8");

test("facesDirection: the way chosen faces face, as one unit vector (the top of a cube: up; the top and the right side: between them; opposite faces: none)", () => {
  const m = cubeMesh([2, 2, 2]), by = n => m.f.find(f => { const u = faceNormal(m, f).unit; return u.every((x, i) => Math.abs(x - n[i]) < 1e-6); }).id;
  const up = facesDirection(m, [by([0, 1, 0])]);
  assert.deepEqual(up.map(x => Math.round(x * 1e6) / 1e6 + 0), [0, 1, 0]);
  const d = facesDirection(m, [by([0, 1, 0]), by([1, 0, 0])]);
  near(d[0], Math.SQRT1_2, "x"); near(d[1], Math.SQRT1_2, "y"); near(Math.hypot(...d), 1, "unit");
  assert.equal(facesDirection(m, [by([0, 1, 0]), by([0, -1, 0])]), null, "pulling both ways has no direction");
  assert.equal(facesDirection(m, []), null);
});

test("the arrow's pull is the same as typing the distance: extruding the chosen faces by what the arrow was dragged", () => {
  const m = cubeMesh([2, 2, 2]), top = m.f.find(f => faceNormal(m, f).unit[1] > 0.99).id;
  const {mesh} = extrudeFaces(m, [top], 0.5), ys = mesh.v.filter((_, i) => i % 3 === 1);
  near(Math.max(...ys), 2.5, "the top went up 0.5");
});

test("the view has the extrude arrow along edit.extrudeDir and tells the page (onEditExtrude); the page gives the direction for chosen faces and extrudes", () => {
  const view = read("../src/builder/view.mjs"), src = read("../src/builder/Builder.tsx");
  assert.match(view, /extrudeDir/); assert.match(view, /kind: "extrude"/); assert.match(view, /onEditExtrude/);
  assert.match(src, /extrudeDir/); assert.match(src, /facesDirection\(/); assert.match(src, /editExtrude/);
});
