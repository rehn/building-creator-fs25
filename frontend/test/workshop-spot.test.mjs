// The vehicle workshop is two objects (Lars, 2026-12-19, as the tank): the vehicle area (vehicleTrigger) and the player's spot (playerTrigger with the wrench icon). Not tried in the game.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeModPackage } from "../src/editor/modExport.mjs";
import { addGroup, settingsFor, setObjectOf, fitWorkshopSpot, objectsOfData } from "../src/lib/modObjects.mjs";
import { migrateWorkshop } from "../src/editor/objects.mjs";

const text = b => (typeof b === "string" ? b : Buffer.from(b).toString("latin1"));
const posts = [{id: "a", kind: "building", name: "Verkstaden", x: 20, z: 10, y: 0, rot: 0, data: {kind: "shed", width: 14, depth: 8, foundation: 0.3, doorStyle: "hole"}}];
const shop = () => addGroup([], "workshop", settingsFor({width: 14, depth: 8, foundation: 0.3}), [20, 10]);
const make = async objects => { const r = await makeModPackage({name: "Verkstad", posts, objects}); return {xml: text(r.files.get("house.xml")), i3d: text(r.files.get("house.i3d"))}; };
const of = (objects, type) => objects.find(o => o.type === type);
const shapeOf = (i3d, name) => i3d.match(new RegExp(`<Shape name="${name}"[^>]*>`))[0];

test("a new workshop is two objects, the vehicle area and the player's spot, the same box to start with", () => {
  const o = shop(); assert.deepEqual(o.map(x => x.type), ["workshop", "workshopplayer"]);
  const [w, s] = o; assert.deepEqual([s.x, s.z, s.w, s.d, s.h], [w.x, w.z, w.w, w.d, w.h]);
});

test("each is set on its own: the player's spot (and its wrench) can be elsewhere than the vehicle area", async () => {
  const o = shop(), s = of(o, "workshopplayer"), w = of(o, "workshop");
  const next = setObjectOf(o, s.id, {x: w.x + 3, w: 2, d: 2, h: 2.5, ix: 0.5, iz: 0});
  assert.deepEqual(of(next, "workshop"), w);
  const {xml, i3d} = await make(next);
  for (const n of ["vehicleTrigger", "playerTrigger", "markerWrench"]) assert.ok(i3d.includes(`name="${n}"`), n);
  assert.match(xml, /<sellingPoint playerTriggerNode="playerTrigger" iconNode="markerWrench" sellTriggerNode="vehicleTrigger"/);
  assert.notEqual(shapeOf(i3d, "vehicleTrigger"), shapeOf(i3d, "playerTrigger"), "the two boxes are not the same any more");
});

test("each turns with its own object; Fit to the vehicle area puts the spot on it", async () => {
  const o = shop(), s = of(o, "workshopplayer"), w = of(o, "workshop");
  const {i3d} = await make(setObjectOf(o, s.id, {turn: 90})); assert.ok(i3d.includes('name="workShopPlayerTurn"')); assert.ok(!i3d.includes('name="vehicleTriggerTurn"'));
  const moved = setObjectOf(setObjectOf(o, s.id, {x: 30, w: 2}), w.id, {x: 24, w: 10, turn: 90}), fit = of(fitWorkshopSpot(moved), "workshopplayer");
  assert.deepEqual([fit.x, fit.w, fit.turn], [24, 10, 90]);
});

test("a saved mod with the old workshop (one box, the wrench its icon) gets the player's spot where it was, with the icon; the export is the same", async () => {
  const old = [{id: 5, type: "workshop", x: 20, z: 10, w: 10, d: 6, h: 3, ix: 1, iz: 2}];
  const m = migrateWorkshop(old), s = of(m, "workshopplayer"), w = of(m, "workshop");
  assert.deepEqual([s.id, s.x, s.z, s.w, s.d, s.ix, s.iz], [6, 20, 10, 10, 6, 1, 2]); assert.deepEqual([w.ix, w.iz], [0, 0]);
  assert.equal(migrateWorkshop(m), m); assert.equal(objectsOfData({objects: old}).length, 2);
  const a = await make(old), b = await make(m); assert.equal(shapeOf(a.i3d, "playerTrigger"), shapeOf(b.i3d, "playerTrigger")); assert.match(a.i3d, /name="markerWrench"/);
});
