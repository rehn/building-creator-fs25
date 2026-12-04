// The modeller has Undo and Redo like the building and the mod (docs/DESIGN.md "Editor pages"). A step is what one change made (a typed number, a drag, a click);
// the link to the saved item is not a step: undo does not unlink the prop from an item it was saved as after the change.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { History } from "../src/editor/layout.mjs";
import { sanitize, addPart, updatePart, withItemOf } from "../src/builder/model.mjs";

test("undo and redo walk back and forth over the changes of a prop", () => {
  const a = sanitize({}), b = addPart(a), c = updatePart(b, 1, { w: 3 });
  const h = new History(a);
  h.push(b); h.push(c);
  assert.equal(h.undo().parts[0].w, b.parts[0].w);
  assert.equal(h.undo().parts.length, 0);
  assert.equal(h.canUndo, false);
  assert.equal(h.redo().parts.length, 1);
  assert.equal(h.redo().parts[0].w, 3);
});

test("withItemOf keeps the item the prop has now, whatever the earlier state said", () => {
  const before = sanitize({ item: null }), now = sanitize({ item: { id: "abc" } });
  assert.deepEqual(withItemOf(before, now).item, { id: "abc" });
  assert.equal(before.item, null, "the state it was given is not changed");
  assert.equal(withItemOf(before, sanitize({})).item, null);
});

test("the modeller page has Undo and Redo, and Ctrl+Z / Ctrl+Y", () => {
  const page = readFileSync(new URL("../src/app/builder/[id]/page.tsx", import.meta.url), "utf8");
  const b = readFileSync(new URL("../src/builder/Builder.tsx", import.meta.url), "utf8");
  assert.match(page, /t\("Undo \(Ctrl\+Z\)"\)/);
  assert.match(page, /t\("Redo \(Ctrl\+Y\)"\)/);
  assert.match(b, /new History\(/);
  assert.match(b, /withItemOf\(/);
  assert.match(b, /e\.ctrlKey \|\| e\.metaKey/);
});
