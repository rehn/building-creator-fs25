// The tank's parts are objects of their own (Lars, 2026-12-19): the body (the prop), the liquid plane (position, size, levels, shape, storage capacity) and an optional info box. Not tried in the game.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeModPackage } from "../src/editor/modExport.mjs";
import { addGroup, settingsFor, setObjectOf, fitPlaneToTank, groupsByCategory, addOptional, optionalFree, isOptional, removeOne, removeGroup, objectsOfData } from "../src/lib/modObjects.mjs";
import { migrateTank } from "../src/editor/objects.mjs";
import { planeOf, discMesh } from "../src/editor/functions/liquidmanure.mjs";

const text = b => (typeof b === "string" ? b : Buffer.from(b).toString("latin1"));
const posts = [{id: "a", kind: "building", name: "Ladan", x: 20, z: 10, y: 0, rot: 0, data: {kind: "shed", width: 14, depth: 8, foundation: 0.3, doorStyle: "hole"}}];
const tank = () => addGroup([], "liquidmanure", settingsFor({width: 14, depth: 8, foundation: 0.3}), [20, 10]);
const make = async objects => { const r = await makeModPackage({name: "Tank", posts, objects}); return {xml: text(r.files.get("house.xml")), i3d: text(r.files.get("house.i3d")), mod: text(r.files.get("modDesc.xml"))}; };
const levels = x => x.match(/node="tankFillPlane" minY="([-\d.]+)" maxY="([-\d.]+)"/).slice(1).map(Number);
const of = (objects, type) => objects.find(o => o.type === type);

test("a new tank is two objects, the body and the liquid plane inside it; the info box is not there to start with", () => {
  const o = tank();
  assert.deepEqual(o.map(x => x.type), ["tank", "tankplane"]);
  const [t, pl] = o; assert.deepEqual([pl.x, pl.z, pl.y, pl.w, pl.d, pl.h], [t.x, t.z, 0.05, 17.2, 17.2, 0.7]);
  const g = planeOf(pl); assert.deepEqual([g.lo, g.hi, g.rx, g.sides, g.square], [0.05, 0.75, 8.6, 32, false]);
});

test("each part is set on its own: the plane's levels, size and shape do not touch the tank", async () => {
  const o = tank(), pl = of(o, "tankplane"), tk = of(o, "tank");
  const next = setObjectOf(setObjectOf(o, pl.id, {y: 0.3, h: 2.2, w: 10, d: 6, plane: "square", cap: 123456}), pl.id, {x: 22});
  assert.deepEqual(of(next, "tank"), tk);
  const {xml} = await make(next);
  assert.deepEqual(levels(xml), [0.3, 2.5]); assert.match(xml, /capacity="123456"/);
});

test("the plane is a polygon with its sides; the corners reach its box, and the box turn turns it", async () => {
  const o = tank(), pl = of(o, "tankplane"), next = setObjectOf(o, pl.id, {plane: "polygon", sides: 12, turn: 15});
  const g = planeOf(of(next, "tankplane")); assert.deepEqual([g.sides, g.square], [12, false]);
  const m = discMesh(5, 5, 4, 12, 0); assert.equal(m.p.length / 3, 13);
  const {i3d} = await make(next); assert.ok(i3d.includes('name="tankStorageTurn"'), "the plane's nodes turn with its own box");
  assert.ok(!i3d.includes('name="liquidManureTankTurn"'), "not the body");
});

test("the info box is its own object, added and taken away alone; with it the mod has its own type with infoTrigger, without it the game's siloExtension", async () => {
  const o = tank();
  assert.deepEqual(optionalFree(o, "hens"), ["tankinfo"]); assert.ok(isOptional("tankinfo", "hens"));
  const cats = groupsByCategory(o, "hens"); assert.deepEqual(cats.find(c => c.id === "storage").optional, ["tankinfo"]);
  const off = await make(o);
  assert.match(off.xml, /<placeable type="siloExtension">/); assert.doesNotMatch(off.xml, /infoTrigger/);
  const on = addOptional(o, "tankinfo", "hens"), info = of(on, "tankinfo"), tk = of(on, "tank");
  assert.deepEqual([info.x, info.z, info.w, info.d, info.h], [tk.x, tk.z, tk.w + 10, tk.d + 10, 10]);
  const e = await make(on);
  assert.match(e.xml, /<infoTrigger triggerNode="tankInfoTrigger"\/>/); assert.ok(e.i3d.includes('name="tankInfoTrigger"'));
  assert.doesNotMatch(e.xml, /<placeable type="siloExtension">/); assert.match(e.mod, /specialization name="infoTrigger"/);
  const size = await make(setObjectOf(on, info.id, {w: 40, h: 4})); assert.ok(size.i3d.includes('name="tankInfoTrigger"'));
  assert.equal(of(removeOne(on, info.id), "tankinfo"), undefined); assert.equal(removeGroup(on, tk.id).length, 0);
});

test("Fit to the tank puts the plane inside the tank, turned with it, 0.4 m in and from 5 cm over the floor to 5 cm under the rim", () => {
  const o = tank(), tk = of(o, "tank"), moved = setObjectOf(o, tk.id, {x: 30, z: 4, y: 1, w: 10, d: 12, h: 1.5, turn: 90}), fit = of(fitPlaneToTank(moved), "tankplane");
  assert.deepEqual([fit.x, fit.z, fit.y, fit.w, fit.d, fit.h, fit.turn], [30, 4, 1.05, 9.2, 11.2, 1.4, 90]);
  assert.equal(fitPlaneToTank([tk]).length, 1);
});

test("a saved mod with the old tank (plane, capacity and info box as its own fields) becomes the separate objects", () => {
  const old = [{id: 3, type: "tank", x: 5, z: 6, w: 12, d: 10, h: 1, turn: 90, inset: 1, lo: 0.2, hi: 0.9, plane: "polygon", sides: 8, pturn: 10, cap: 7777, info: true, look: "a"}];
  const m = migrateTank(old), tk = of(m, "tank"), pl = of(m, "tankplane"), info = of(m, "tankinfo");
  assert.deepEqual(Object.keys(tk).filter(k => ["inset", "lo", "hi", "plane", "sides", "pturn", "cap", "info"].includes(k)), []); assert.equal(tk.look, "a");
  assert.deepEqual([pl.x, pl.z, pl.y, pl.w, pl.d, pl.h, pl.turn, pl.plane, pl.sides, pl.cap], [5, 6, 0.2, 10, 8, 0.7, 100, "polygon", 8, 7777]);
  assert.deepEqual([info.w, info.d, info.h, info.turn], [22, 20, 10, 90]);
  assert.equal(migrateTank(m), m, "done once");
  assert.equal(objectsOfData({objects: old}).length, 3);
  const bare = migrateTank([{id: 1, type: "tank", x: 0, z: 0, w: 18, d: 18, h: 0.8}]); assert.deepEqual(bare.map(o => o.type), ["tank", "tankplane"]); assert.equal(of(bare, "tankplane").cap, 500000);
});

test("the objects made from an old tank get ids nobody has (two with one id break the mod page's tree)", () => {
  const m = migrateTank([{id: 1, type: "tank", x: 0, z: 0, w: 18, d: 18, h: 0.8, info: true}, {id: 4, type: "info", x: 0, z: 0, w: 5, d: 5, h: 2, ix: 0, iz: 0}]);
  const ids = m.map(o => o.id); assert.equal(new Set(ids).size, ids.length); assert.deepEqual(ids, [1, 4, 5, 6]);
});
