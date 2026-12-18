// The mouse buttons of the 3D view: the left one picks and moves, the right one turns the view, the middle one slides it (a source check: the view needs a canvas).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/builder/view.mjs", import.meta.url), "utf8");

test("a press with another button than the left one only turns (right) or slides (middle) the view, and the context menu is off", () => {
  assert.match(src, /e\.button !== 0\) \{ drag\.nav = e\.button === 1 \? "pan" : "orbit"/);
  assert.match(src, /drag\.nav === "pan"/);
  assert.match(src, /addEventListener\("contextmenu"/);
  assert.match(src, /removeEventListener\("contextmenu"/);
});
