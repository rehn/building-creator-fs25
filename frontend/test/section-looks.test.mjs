// A section of a long building can have its own wall panel, colour and split (outside): the walls along it change where the divider is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, buildGeometry, sectionStyle, splitAtOf, matTable } from "../src/editor/model.mjs";

const base = {kind: "shed", width: 24, depth: 8, splits: [{at: 12}], wallCladding: "plaster", wallSplit: "one"};
const tri = (p, m) => (buildGeometry(sanitize(p)).G[m] || {i: []}).i.length / 3;

test("sectionLooks are kept for sections that are there and cleaned otherwise", () => {
  const p = sanitize({...base, sectionLooks: {"0:1": {wallCladding: "vertical", bogus: 1}, "0:5": {wallCladding: "vertical"}, "3:0": {wallCladding: "vertical"}, "0:0": {}}});
  assert.deepEqual(p.sectionLooks, {"0:1": {wallCladding: "vertical"}});
  assert.deepEqual(sanitize({...base, splits: [], sectionLooks: {"0:0": {wallCladding: "vertical"}}}).sectionLooks, {}, "no sections, no section looks");
});

test("a section's style is the building's with its own settings over it", () => {
  const p = sanitize({...base, sectionLooks: {"0:1": {wallCladding: "vertical", wallSplit: "height", splitHeight: 2}}});
  assert.equal(sectionStyle(p, 0, 0).wallCladding, "plaster");
  assert.equal(sectionStyle(p, 0, 1).wallCladding, "vertical");
  assert.equal(splitAtOf(p, "front"), 0);
  assert.equal(splitAtOf(p, "front", 1), 2);
});

test("the section gets its own wall material, the other keeps the building's", () => {
  const p = sanitize({...base, sectionLooks: {"0:1": {wallCladding: "vertical"}}});
  assert.ok(matTable(p).os["0:1"].walls.startsWith("wallsP"));
  const g = buildGeometry(p).G, name = matTable(p).os["0:1"].walls;
  assert.ok(g[name].i.length > 0, "the vertical-board section is drawn in its variant");
  assert.ok(g.walls.i.length > 0, "the plaster section stays in the building's walls");
});

test("without a section look nothing changes", () => {
  const a = sanitize(base), b = sanitize({...base, sectionLooks: {}});
  assert.equal(tri(a, "walls"), tri(b, "walls"));
});
