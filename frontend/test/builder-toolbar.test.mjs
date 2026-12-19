// The modeller's toolbar over the view and the tabs of the details panel (Lars, 2026-12-16). The page needs a browser, so the source is read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const builder = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8"), view = readFileSync(new URL("../src/builder/view.mjs", import.meta.url), "utf8");

test("the toolbar has the mode, edit mesh, the looks, wires and the steps; the view takes them", () => {
  assert.match(builder, /role="toolbar"/);
  for (const k of ["setSnap(", "setWireframe(", "setLook(", "frame(model)"]) assert.ok(builder.includes(`view.current?.${k}`), k);
  assert.match(view, /setSnap\(move, angle\)/); assert.match(view, /setLook\(name\)/); assert.match(view, /setWireframe\(on\)/);
});

test("a chosen part has tabs: Part, Shape, Position and Faces (with its count), and mesh editing opens Shape", () => {
  assert.match(builder, /role="tablist" aria-label=\{t\("Part settings"\)\}/);
  for (const k of ['"part"', '"shape"', '"position"', '"faces"']) assert.ok(builder.includes(`partTab === ${k}`), k);
  assert.match(builder, /setPartTab\("shape"\)/);
});

test("the toolbar chooses the handles: Move shows the arrows, Rotate the rings, one set at a time (Scale has the cubes)", () => {
  assert.match(builder, /setTool\(tool === "rotate" \? "none" : "rotate"\)/);   // (clicking the pressed button turns the handles off)
  assert.match(builder, /view\.current\?\.setTool\(tool\)/);
  assert.match(view, /setTool\(name\)/);
  assert.match(view, /\{move: "slide", rotate: "turn", scale: "scale"\}\[tool\]/);
});

test("a button of its own in the toolbar (Edit mesh, Wires) is highlighted when it is on, like the ones in a group", async () => {
  const { readFileSync } = await import("node:fs");
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.modedit-bar > button\[aria-pressed="true"\]/);
});
