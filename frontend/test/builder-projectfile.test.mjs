// The modeller's project file: a prop saved as a .json file and read back (another project, another account).
import { test } from "node:test";
import assert from "node:assert/strict";
import { sanitize, addPart, addMaterial, addGroup, addPlane, FORMAT, VERSION, MAX_PARTS } from "../src/builder/model.mjs";
import { projectFileText, readProjectFile } from "../src/builder/projectFile.mjs";

const sample = () => {
  let m = sanitize({});
  m = addPart(m, { shape: "box", w: 2, h: 3, d: 1, x: 1, color: "#aa3322", name: "wall" });
  m = addPart(m, { shape: "cone", r: 0.7, h: 2, seg: 8, y: 3 });
  m = addPlane(m, { w: 2, d: 2 });
  m = addMaterial(m, { name: "plaster", color: "#e0d2a8", texture: { id: "abc123def", meters: 2, fit: false } });
  m = addMaterial(m, { name: "brick", texture: { id: "cgbricks108a", meters: 1, fit: false } });
  m = addGroup(m, "tower").model;
  return sanitize({ ...m, item: { id: "myitem1" } });
};

test("a project written and read back is the same project, without the link to the item it was saved as", () => {
  const m = sample(), r = readProjectFile(projectFileText(m));
  assert.equal(r.ok, true);
  assert.deepEqual(r.model, sanitize({ ...m, item: null }));
  assert.equal(r.model.item, null);
  assert.equal(r.model.parts.length, 3);
  assert.equal(r.model.parts.find(p => p.shape === "mesh").mesh.f.length, 1);
});

test("the file is plain JSON that says what it is", () => {
  const o = JSON.parse(projectFileText(sample()));
  assert.equal(o.format, FORMAT); assert.equal(o.version, VERSION); assert.ok(Array.isArray(o.parts));
  assert.ok(!("item" in o) || o.item === null);
});

test("what is not a project file is refused, with the reason", () => {
  assert.deepEqual(readProjectFile("not json at all"), { ok: false, error: "notjson" });
  assert.deepEqual(readProjectFile(""), { ok: false, error: "notjson" });
  assert.equal(readProjectFile("[1,2,3]").error, "notproject");
  assert.equal(readProjectFile("null").error, "notproject");
  assert.equal(readProjectFile(JSON.stringify({ kind: "house", width: 10, depth: 8 })).error, "notproject", "a building's backup file");
  assert.equal(readProjectFile(JSON.stringify({ format: "something-else", parts: [] })).error, "notproject");
  assert.equal(readProjectFile(JSON.stringify({ format: FORMAT, version: VERSION })).error, "notproject", "no parts list");
  assert.equal(readProjectFile(JSON.stringify({ format: FORMAT, version: VERSION + 1, parts: [] })).error, "toonew");
});

test("an empty project is a project", () => {
  const r = readProjectFile(JSON.stringify({ format: FORMAT, version: VERSION, parts: [] }));
  assert.equal(r.ok, true); assert.equal(r.model.parts.length, 0);
});

test("a file with bad values is cleaned like any save: unknown shapes become boxes, numbers are kept in range", () => {
  const r = readProjectFile(JSON.stringify({ format: FORMAT, version: VERSION, parts: [{ shape: "banana", x: 9999, w: -5, color: "red" }, "junk", null] }));
  assert.equal(r.ok, true);
  assert.equal(r.model.parts.length, 1);
  const p = r.model.parts[0];
  assert.equal(p.shape, "box"); assert.ok(p.x <= 200 && p.w >= 0.01); assert.match(p.color, /^#[0-9a-f]{6}$/);
});

test("it says what was left out and which textures may be missing in another account", () => {
  const many = { format: FORMAT, version: VERSION, parts: Array.from({ length: MAX_PARTS + 5 }, () => ({ shape: "box" })) };
  const r = readProjectFile(JSON.stringify(many));
  assert.equal(r.model.parts.length, MAX_PARTS);
  assert.equal(r.leftOut, 5);
  const t = readProjectFile(projectFileText(sample()));
  assert.deepEqual(t.textures, ["abc123def"], "the user's own texture ids; the built-in materials are in every account");
  assert.deepEqual(readProjectFile(JSON.stringify({ format: FORMAT, version: VERSION, parts: [] })).textures, []);
});
