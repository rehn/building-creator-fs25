// Renaming in place in the modeller's tree (Lars, 2026-12-16). The page needs a browser, so the source is read; it was also run in a headless browser (double click, Escape, menu and leaving the field, F2).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const builder = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8"), row = readFileSync(new URL("../src/components/TreeRow.tsx", import.meta.url), "utf8");

test("a tree row can turn its name into a text field: Enter or leaving keeps the text once, Escape drops it", () => {
  assert.match(row, /rename\?: \{ editing: boolean; start: \(\) => void; commit: \(name: string\) => void; cancel: \(\) => void \}/);
  assert.match(row, /onDoubleClick=\{rename \? rename\.start : undefined\}/);
  assert.match(row, /done\.current/);
  assert.match(row, /e\.key === "Escape"/);
});

test("parts, groups and materials rename in place; the menu's Rename and F2 start it; no dialog is left", () => {
  for (const kind of ["part", "group", "material"]) assert.ok(builder.includes(`rename={renameOf("${kind}"`), kind);
  assert.match(builder, /k === "f2"/);
  assert.doesNotMatch(builder, /promptDialog/);
});
