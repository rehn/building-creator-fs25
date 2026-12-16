// Hiding parts and groups in the modeller (Lars, 2026-12-16): an eye in the tree. Hidden parts are not drawn but are still in the model and the export.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, addPart, addGroup, setGroupOf, setHidden, setGroupHidden, isHidden, exportI3d } from "../src/builder/model.mjs";

const two = () => addPart(addPart(sanitize({})));

test("a part can be hidden and shown again; only true is kept", () => {
  const m = setHidden(two(), [2], true);
  assert.deepEqual(m.parts.map(p => p.hidden), [undefined, true]);
  assert.equal(setHidden(m, [2], false).parts[1].hidden, undefined);
  assert.equal(sanitize({parts: [{hidden: "yes"}]}).parts[0].hidden, undefined);
});

test("a hidden group hides its parts, which keep their own flag", () => {
  let m = addGroup(two(), "g"); const id = m.id; m = setGroupOf(m.model, [1], id);
  assert.equal(isHidden(m, m.parts[0]), false);
  m = setGroupHidden(m, id, true);
  assert.equal(m.groups[0].hidden, true);
  assert.deepEqual(m.parts.map(p => isHidden(m, p)), [true, false]);
  assert.equal(m.parts[0].hidden, undefined);
  assert.equal(setGroupHidden(m, id, false).groups[0].hidden, undefined);
});

test("hidden parts are still in the export", () => {
  const m = setHidden(two(), [1], true);
  const x = r => r.doc.toString();
  assert.equal(x(exportI3d(m)), x(exportI3d(two())));
});
