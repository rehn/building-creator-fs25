// The tank's liquid plane, storage and info box are set on the object (Lars, 2026-12-19: a prop is the tank, so he places the plane and sizes the storage himself). Not tried in the game.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeModPackage } from "../src/editor/modExport.mjs";
import { addGroup, settingsFor, setObjectOf } from "../src/lib/modObjects.mjs";
import { planeOf } from "../src/editor/functions/liquidmanure.mjs";

const text = b => (typeof b === "string" ? b : Buffer.from(b).toString("latin1"));
const posts = [{id: "a", kind: "building", name: "Ladan", x: 20, z: 10, y: 0, rot: 0, data: {kind: "shed", width: 14, depth: 8, foundation: 0.3, doorStyle: "hole"}}];
const tank = () => addGroup([], "liquidmanure", settingsFor({width: 14, depth: 8, foundation: 0.3}), [20, 10]);
const make = async objects => { const r = await makeModPackage({name: "Tank", posts, objects}); return {xml: text(r.files.get("house.xml")), i3d: text(r.files.get("house.i3d")), mod: text(r.files.get("modDesc.xml"))}; };
const levels = x => x.match(/node="tankFillPlane" minY="([-\d.]+)" maxY="([-\d.]+)"/).slice(1).map(Number);

test("the plane's levels, inset and shape are the object's own; without them it is as before", () => {
  const [o] = tank(), d = planeOf(o);
  assert.deepEqual([d.rx, d.lo, d.hi, d.square], [8.6, 0.05, 0.75, false]);
  const [s] = setObjectOf([o], o.id, {inset: 1, lo: 0.2, hi: 2, plane: "square"}), e = planeOf(s);
  assert.deepEqual([e.rx, e.lo, e.hi, e.square], [8, 0.2, 2, true]);
  const [back] = setObjectOf([s], o.id, {inset: null, lo: null, hi: null, plane: "round"});
  assert.equal(back.inset, undefined); assert.equal(back.plane, undefined);
});

test("the export has the plane at the chosen levels, as a rectangle when asked, and the chosen capacity", async () => {
  const [o] = tank(), [s] = setObjectOf([o], o.id, {lo: 0.3, hi: 2.5, plane: "square", cap: 123456});
  const {xml, i3d} = await make([s]);
  assert.deepEqual(levels(xml), [0.3, 2.5]); assert.match(xml, /capacity="123456"/);
  assert.ok(i3d.includes('name="tankFillPlane"'));
});

test("an info box adds the trigger, the infoTrigger element and the mod's own type with that specialization; off it stays the game's siloExtension", async () => {
  const [o] = tank(), off = await make([o]);
  assert.match(off.xml, /<placeable type="siloExtension">/); assert.doesNotMatch(off.xml, /infoTrigger/);
  const [s] = setObjectOf([o], o.id, {info: true}), on = await make([s]);
  assert.match(on.xml, /<infoTrigger triggerNode="tankInfoTrigger"\/>/); assert.ok(on.i3d.includes('name="tankInfoTrigger"'));
  assert.doesNotMatch(on.xml, /<placeable type="siloExtension">/); assert.match(on.mod, /specialization name="infoTrigger"/); assert.match(on.mod, /specialization name="siloExtension"/);
});

test("a polygon plane (a 12-sided well): the corners reach the radius, turned as set; the export has that many corners", async () => {
  const { discMesh } = await import("../src/editor/functions/liquidmanure.mjs");
  const [o] = tank(), [s] = setObjectOf([o], o.id, {plane: "polygon", sides: 12, pturn: 15}), pl = planeOf(s);
  assert.deepEqual([pl.sides, pl.turn, pl.square], [12, 15, false]);
  const m = discMesh(5, 5, 4, 12, 15);
  assert.equal(m.p.length / 3, 13);   // the middle and the 12 corners
  const [x, , z] = m.p.slice(3, 6); assert.ok(Math.abs(Math.hypot(x, z) - 5) < 1e-2); assert.ok(Math.abs(Math.atan2(z, x) * 180 / Math.PI - 15) < 0.1);
  assert.equal(planeOf(o).sides, 32);   // (the round plane is as before)
  assert.equal(levels((await make([s])).xml).length, 2);
});
