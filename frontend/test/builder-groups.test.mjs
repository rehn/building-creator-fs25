// Names for new parts (cube01, tube01 ...) and groups of parts in the modeller (Lars, 2026-12-15). A group is a folder with a name: the parts in it are a TransformGroup of that name in the export.
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, addPart, duplicatePart, duplicateParts, removePart, addGroup, renameGroup, removeGroup, setGroupOf, exportI3d } from "../src/builder/model.mjs";
import { exportI3dAtlas } from "../src/builder/atlas.mjs";

const empty = () => sanitize({});

test("a new part is named after its shape and the next free number: cube01, cube02, tube01 ...", () => {
  let m = empty();
  for (const shape of ["box", "box", "pipe", "cylinder", "cone", "sphere", "bend", "box"]) m = addPart(m, {shape});
  assert.deepEqual(m.parts.map(p => p.name), ["cube01", "cube02", "tube01", "cylinder01", "cone01", "sphere01", "bend01", "cube03"]);
});

test("a name that is free again is used again, and a name given by the user is kept", () => {
  let m = empty();
  m = addPart(m); m = addPart(m); m = addPart(m);
  m = removePart(m, 2);   // cube02 is gone
  assert.equal(addPart(m).parts[2].name, "cube02");
  assert.equal(addPart(empty(), {name: "Pump"}).parts[0].name, "Pump");
});

test("a copy of cube01 is the next cube; a copy of a part with a name of its own is 'name copy'", () => {
  let m = addPart(addPart(empty()), {name: "Pump"});
  assert.equal(duplicatePart(m, 1).parts[2].name, "cube02");
  assert.equal(duplicatePart(m, 2).parts[2].name, "Pump copy");
  assert.deepEqual(duplicateParts(addPart(empty()), [1]).model.parts.map(p => p.name), ["cube01", "cube02"]);
});

test("groups: addGroup names them group01, group02 and gives each its own id", () => {
  let r = addGroup(empty()); r = addGroup(r.model);
  assert.deepEqual(r.model.groups.map(g => [g.id, g.name]), [[1, "group01"], [2, "group02"]]);
  assert.equal(addGroup(empty(), "Legs").model.groups[0].name, "Legs");
});

test("setGroupOf puts parts in a group (or out of it with null); renameGroup renames; the ids of groups stay when one is removed", () => {
  let m = empty(); for (let k = 0; k < 3; k++) m = addPart(m);
  m = addGroup(addGroup(m, "A").model, "B").model;
  m = setGroupOf(m, [1, 2], 1); m = setGroupOf(m, [3], 2);
  assert.deepEqual(m.parts.map(p => p.group), [1, 1, 2]);
  m = renameGroup(m, 1, "Legs");
  assert.equal(m.groups[0].name, "Legs");
  m = removeGroup(m, 1);
  assert.deepEqual(m.groups.map(g => g.id), [2]);
  assert.deepEqual(m.parts.map(p => p.group), [undefined, undefined, 2], "its parts are out of it, not deleted");
  const gone = removeGroup(setGroupOf(m, [1], 2), 2, {withParts: true});
  assert.deepEqual(gone.parts.length, 1);
});

test("sanitize drops a group id that does not exist and keeps at most 64 groups, a taken or bad id getting the next free", () => {
  const m = sanitize({groups: [{id: 1, name: "A"}, {id: 1, name: "dup"}, {id: "x"}, {name: "<b>B</b>"}], parts: [{group: 1}, {group: 9}, {}]});
  assert.deepEqual(m.groups.map(g => [g.id, g.name]), [[1, "A"], [2, "dup"], [3, "group03"], [4, "bB/b"]]);
  assert.deepEqual(m.parts.map(p => p.group), [1, undefined, undefined]);
  assert.equal(sanitize({groups: Array.from({length: 100}, (_, k) => ({id: k + 1, name: "g"}))}).groups.length, 64);
});

test("duplicates stay in the group of the original", () => {
  let m = addPart(empty()); m = setGroupOf(addGroup(m).model, [1], 1);
  assert.equal(duplicatePart(m, 1).parts[1].group, 1);
});

test("the export puts the parts of a group in a TransformGroup of its name, the others beside it", () => {
  let m = empty(); for (let k = 0; k < 3; k++) m = addPart(m);
  m = setGroupOf(addGroup(m, "Legs").model, [1, 2], 1);
  for (const out of [exportI3d(m, {name: "prop"}).i3d, exportI3dAtlas(m, {name: "prop", binary: false}).i3d]) {
    const scene = out.slice(out.indexOf("<Scene>")), at = n => scene.indexOf(`name="${n}"`);
    assert.ok(at("Legs") > 0 && at("Legs") < at("cube01") && at("cube01") < at("cube02") && at("cube02") < at("cube03"), "group, then its parts, then the loose one");
    assert.match(out, /<TransformGroup name="Legs"/);
  }
});
