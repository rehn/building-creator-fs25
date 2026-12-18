// A part made into a mesh remembers the shape and size it came from, and can go back to it (the mesh edits are dropped).
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, addPart, addMaterial, setFaceMaterial, toMeshPart, editMesh, shapeBack } from "../src/builder/model.mjs";
import { moveVertices } from "../src/builder/meshEdit.mjs";

const cyl = () => { let m = addMaterial(sanitize({}), {name: "Red", color: "#ff0000"}); m = addPart(m, {shape: "cylinder", r: 0.7, h: 2.5, seg: 20, x: 3}); return setFaceMaterial(m, 1, "side", 1); };

test("a cylinder made into a mesh goes back to a cylinder with its radius, height and face materials; the mesh edits are gone", () => {
  let m = toMeshPart(cyl(), 1);
  assert.equal(m.parts[0].from.shape, "cylinder");
  m = editMesh(m, 1, mesh => moveVertices(mesh, [0], [0, 1, 0]));
  m = sanitize(JSON.parse(JSON.stringify(m)));
  assert.equal(m.parts[0].shape, "mesh", "kept through sanitize");
  const b = shapeBack(m, 1).parts[0];
  assert.equal(b.shape, "cylinder"); assert.equal(b.r, 0.7); assert.equal(b.h, 2.5); assert.equal(b.seg, 20); assert.equal(b.x, 3);
  assert.equal(b.mesh, undefined); assert.equal(b.from, undefined); assert.equal(b.faces.side, 1);
});

test("a part that was never another shape has nothing to go back to", () => {
  const m = toMeshPart(cyl(), 1), p = sanitize({...m, parts: [{...m.parts[0], from: undefined}]});
  assert.equal(p.parts[0].from, undefined);
  assert.equal(shapeBack(p, 1).parts[0].shape, "mesh");
});
