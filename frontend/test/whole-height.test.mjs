// A building with sections had no place to set its height: a section floor card only said "it follows the building height" (Lars, 2026-12-19, a two-section shed). The card of the top floor now has a slider for the whole building height. Source checks (editor.mjs is DOM).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../src/editor/editor.mjs", import.meta.url), "utf8");

test("the top floor of a section has a slider for the height of the whole building, wired to the building top floor height", () => {
  assert.match(src, /id="fl-bh"/); assert.match(src, /Height of the whole building/);
  assert.match(src, /const bh = \$\("fl-bh"\)/); assert.match(src, /FLOOR_KEYS\[n - 1\]/);
});
