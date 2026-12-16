// The modeller's mesh editing UI wiring (the page needs a browser, so the source is read): the card, the keys and the view's edit mode.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = f => readFileSync(new URL(f, import.meta.url), "utf8"), builder = read("../src/builder/Builder.tsx"), view = read("../src/builder/view.mjs");

test("the part card has an Edit mesh button and Tab toggles it; the mesh card has the operations", () => {
  assert.match(builder, /t\("Edit mesh"\)/);
  assert.match(builder, /k === "tab"/);
  for (const op of ["extrudeFaces", "insetFaces", "subdivideFaces", "flipFaces", "mergeVertices", "deleteFaces"]) assert.ok(builder.includes(`${op}(`), op);
});

test("the view has an edit mode: show() takes an edit argument, picks vertices and faces, and the arrow handle reports a slide", () => {
  assert.match(view, /function show\(model, selectedId, selectedFace = null, edit = null\)/);
  assert.match(view, /onEditPick/); assert.match(view, /onEditSlide/);
  assert.match(view, /editInside/); assert.match(view, /editPickAt/);
});

test("edge mode: the card has Bevel and Loop cut, key 2 is edges, the view picks the nearest edge and takes edges in a rectangle", () => {
  assert.match(builder, /bevelEdges\(m, meshSel, bevelBy, bevelSeg\)/);
  assert.match(builder, /loopCut\(acc\.mesh, id, cutCount\)/);
  assert.match(builder, /k === "2"\) keysRef\.current\.setKind\("edge"\)/);
  assert.match(view, /kind === "edge"/);
  assert.match(view, /meshEdges\(m\)/);
});

test("the edge card has bevel segments, and a loop cut leaves its new edges chosen for Slide back / Slide on", () => {
  assert.match(builder, /bevelEdges\(m, meshSel, bevelBy, bevelSeg\)/);
  assert.match(builder, /const doLoopCut/);
  assert.match(builder, /setMeshSel\(loop\)/);
  assert.match(builder, /slideEdges\(m, meshSel, slideBy\)/);
  assert.match(builder, /slideEdges\(m, meshSel, -slideBy\)/);
});

test("vertex mode has Bevel vertices; edge mode chooses between one arrow that slides a loop and the axis arrows, and the view takes the drag", () => {
  assert.match(builder, /bevelVertices\(m, meshSel, bevelBy\)/);
  assert.match(builder, /slideDirection\(editPart\.mesh!, meshSel\)/);
  assert.match(builder, /editSlideLoop\.current = by =>/);
  assert.match(builder, /slideEdges\(mesh, meshSelRef\.current, by\)/);
  assert.match(view, /kind: "slideloop"/);
  assert.match(view, /onEditSlideLoop\(handle\.by\)/);
});

test("vertex mode has Make face: a face from the chosen vertices", () => {
  assert.match(builder, /faceFromVertices\(m, meshSel\)/);
  assert.match(builder, /disabled=\{meshSel\.length < 3\}/);
});
