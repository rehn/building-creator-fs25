// The modeller's layout (Lars, 2026-12-16): tabs Parts | Materials in the left panel, a menu on the prop row. The page needs a browser, so the source is read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");

test("the left panel has tabs with counts for the parts and the materials, and the materials are no node of the tree", () => {
  assert.match(src, /role="tablist"/);
  assert.match(src, /setSide\("materials"\)/);
  assert.match(src, /model\.materials\.length\}<\/small>/);
  assert.doesNotMatch(src, /label=\{t\("Materials"\)\} hint/);
});

test("a right click on the prop row offers a new group and a new part of every shape; a material row has its own menu", () => {
  assert.match(src, /onMenu=\{rootMenu\}/);
  for (const shape of ["box", "cylinder", "cone", "sphere", "pipe", "bend"]) assert.ok(src.includes(`"${shape}")`), shape);
  assert.match(src, /onMenu=\{materialMenu\(m\.id\)\}/);
});
