// The straw area's plane and store are an object of their own (Lars, 2026-12-19, as the tank's liquid plane): the straw plane's box is the plane (Y its lowest level, Height how far it rises) and the store's capacity is set on it. Not tried in the game.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeModPackage } from "../src/editor/modExport.mjs";
import { addGroup, settingsFor, setObjectOf, addOptional, optionalFree, removeOne, fitStrawPlane, isOptional, objectsOfData } from "../src/lib/modObjects.mjs";
import { migrateStraw, OBJECT_TYPES } from "../src/editor/objects.mjs";
import { COW_TYPES, SHEEP_TYPES } from "../src/editor/kinds/modframe.mjs";

const text = b => (typeof b === "string" ? b : Buffer.from(b).toString("latin1"));
const posts = [{id: "a", kind: "building", name: "Ladugården", x: 20, z: 10, y: 0, rot: 0, data: {kind: "shed", width: 14, depth: 8, foundation: 0.3, doorStyle: "hole"}}];
const yard = () => addGroup([], "cows", settingsFor({width: 14, depth: 8, foundation: 0.3}), [20, 10]);
const make = async objects => { const r = await makeModPackage({name: "Kogården", posts, objects, animal: "cows", cows: 20}); return {xml: text(r.files.get("house.xml")), i3d: text(r.files.get("house.i3d"))}; };
const of = (objects, type) => objects.find(o => o.type === type);
const levels = x => x.match(/strawPlane node="strawPlane" minY="(-?[\d.]+)" maxY="(-?[\d.]+)"/).slice(1).map(Number);

test("a straw plane is a type of the cows' yard only; adding a straw area brings its plane, taking either away takes both", () => {
  assert.ok(OBJECT_TYPES.strawplane && COW_TYPES.includes("strawplane") && !SHEEP_TYPES.includes("strawplane"));
  const base = yard(); assert.deepEqual(optionalFree(base, "cows"), ["straw"]);
  const next = addOptional(base, "straw", "cows", [20, 10], 0.3), s = of(next, "straw"), pl = of(next, "strawplane");
  assert.ok(s && pl); assert.deepEqual([pl.x, pl.z, pl.w, pl.d, pl.y, pl.h], [s.x, s.z, s.w, s.d, 0.297, 0.143]);
  assert.ok(isOptional("strawplane", "cows")); assert.deepEqual(optionalFree(next, "cows"), []);
  assert.equal(removeOne(next, pl.id).some(o => o.type === "straw" || o.type === "strawplane"), false);
  assert.equal(removeOne(next, s.id).some(o => o.type === "strawplane"), false);
});

test("the plane's levels, size and the store's capacity are the plane object's own", async () => {
  const next = addOptional(yard(), "straw", "cows", [20, 10], 0.3), pl = of(next, "strawplane");
  const before = await make(next), [lo0, hi0] = levels(before.xml);
  assert.ok(Math.abs(lo0 - 0.297) < 1e-6 && Math.abs(hi0 - 0.44) < 1e-6, `${lo0} ${hi0}`);
  assert.match(before.xml, /<capacity fillType="STRAW" capacity="8500"\/>/, "425 l a cow to start with");
  const set = setObjectOf(next, pl.id, {y: 0.2, h: 0.5, cap: 12345}), after = await make(set);
  assert.deepEqual(levels(after.xml), [0.2, 0.7]); assert.match(after.xml, /<capacity fillType="STRAW" capacity="12345"\/>/);
  const area = of(set, "straw"); assert.deepEqual(of(set, "straw"), area);
});

test("a plane can be as thin as a straw bed (2 cm and up); other boxes keep their 20 cm", () => {
  const next = addOptional(yard(), "straw", "cows", [20, 10], 0), pl = of(next, "strawplane"), s = of(next, "straw");
  assert.equal(of(setObjectOf(next, pl.id, {h: 0.03}), "strawplane").h, 0.03); assert.equal(of(setObjectOf(next, s.id, {h: 0.03}), "straw").h, 0.2);
});

test("Fit to the straw area puts the plane over it, turned with it", () => {
  const next = addOptional(yard(), "straw", "cows", [20, 10], 0.3), s = of(next, "straw"), moved = setObjectOf(next, s.id, {x: 25, z: 12, w: 6, d: 3, turn: 90}), fit = of(fitStrawPlane(moved), "strawplane");
  assert.deepEqual([fit.x, fit.z, fit.w, fit.d, fit.turn, fit.h], [25, 12, 6, 3, 90, 0.143]);
});

test("a mod saved with the old straw area (one object) gets its plane where it was: the export is the same, ids are nobody's", async () => {
  const old = [...yard(), {id: 90, type: "straw", x: 20, z: 10, y: 0.3, w: 8, d: 4, h: 0.3, ix: 0, iz: 0}];
  const m = migrateStraw(old), pl = of(m, "strawplane"); assert.equal(pl.id, 91); assert.equal(migrateStraw(m), m);
  assert.equal(objectsOfData({objects: old}).some(o => o.type === "strawplane"), true);
  const {xml} = await make(old), [lo, hi] = levels(xml); assert.ok(Math.abs(lo - 0.297) < 1e-6 && Math.abs(hi - 0.44) < 1e-6);
});
