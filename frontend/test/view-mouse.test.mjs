// The same mouse in every 3D view (Lars, 2026-12-19, as the modeller has it): the right button turns the view from anywhere, the middle button pans, the left one picks and moves. Source checks (no browser).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = f => readFileSync(new URL(`../src/${f}`, import.meta.url), "utf8");

test("the modeller: right turns, middle pans", () => {
  assert.match(src("builder/view.mjs"), /drag\.nav = e\.button === 1 \? "pan" : "orbit"/);
});

test("the mod view: right turns, middle pans, and Shift no longer pans", () => {
  const s = src("editor/modView.mjs");
  assert.match(s, /e\.button === 1 \|\| e\.button === 2/); assert.match(s, /e\.button === 1 \? "pan" : "orbit"/);
  assert.doesNotMatch(s, /e\.button === 2 \|\| e\.shiftKey/);
});

test("the building editor: only the middle button pans, the right one turns like the left", () => {
  const s = src("editor/editor.mjs");
  assert.match(s, /if \(e\.button === 1\) \{ panIds\.add/);
  assert.doesNotMatch(s, /e\.button === 1 \|\| e\.button === 2 \|\| e\.shiftKey/);
});
