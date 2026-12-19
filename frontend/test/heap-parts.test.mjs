// The manure heap's parts are objects of their own (Lars, 2026-12-19, as the liquid manure tank's): the bunker, the tip area (with the capacity), the loading point (with the load icon) and an optional info box. Not tried in the game.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeModPackage } from "../src/editor/modExport.mjs";
import { addGroup, settingsFor, setObjectOf, fitHeapParts, addOptional, optionalFree, isOptional, removeOne, objectsOfData, groupsByCategory } from "../src/lib/modObjects.mjs";
import { migrateHeap } from "../src/editor/objects.mjs";
import { partsOf } from "../src/editor/functions/heapparts.mjs";

const text = b => (typeof b === "string" ? b : Buffer.from(b).toString("latin1"));
const posts = [{id: "a", kind: "building", name: "Ladan", x: 20, z: 10, y: 0, rot: 0, data: {kind: "shed", width: 14, depth: 8, foundation: 0.3, doorStyle: "hole"}}];
const heap = () => addGroup([], "manureheap", settingsFor({width: 14, depth: 8, foundation: 0.3}), [20, 10]);
const make = async objects => { const r = await makeModPackage({name: "Stack", posts, objects}); return {xml: text(r.files.get("house.xml")), i3d: text(r.files.get("house.i3d"))}; };
const of = (objects, type) => objects.find(o => o.type === type);

test("a new heap is four objects: the bunker, its tip area, its loading point and an info box, each inside or round the bunker", () => {
  const o = heap();
  assert.deepEqual(o.map(x => x.type), ["heap", "heaptip", "heapload", "heapinfo"]);
  const [h, tip, load, info] = o; assert.deepEqual([tip.x, tip.w, tip.h], [h.x, 8.2, 6]); assert.ok(tip.z - tip.d / 2 > h.z - h.d / 2 && tip.z + tip.d / 2 < h.z + h.d / 2);
  assert.ok(load.z > h.z + h.d / 2, "the loading point is on the open side"); assert.deepEqual([info.w, info.d], [h.w + 10, h.d + 10]);
  assert.deepEqual([h.ix, h.iz], [0, 0]);
});

test("each part is set on its own: the tip area's size, the capacity and the loading point do not touch the bunker", async () => {
  const o = heap(), tip = of(o, "heaptip"), body = of(o, "heap");
  const next = setObjectOf(o, tip.id, {w: 6, d: 9, h: 5, cap: 2500000});
  assert.deepEqual(of(next, "heap"), body);
  const {xml, i3d} = await make(next);
  assert.match(xml, /capacity="2500000"/); assert.ok(i3d.includes('name="tipAreaWidth"'));
  const wide = await make(setObjectOf(o, of(o, "heapload").id, {x: 25, w: 4}));
  assert.ok(wide.i3d.includes('name="heapLoadingTrigger"'));
});

test("the info box is optional: without it there is no trigger and no infoTrigger element, and it is added and removed alone", async () => {
  const o = heap(), info = of(o, "heapinfo"), rest = removeOne(o, info.id);
  assert.ok(isOptional("heapinfo", "hens")); assert.deepEqual(optionalFree(rest, "hens"), ["heapinfo"]);
  assert.deepEqual(groupsByCategory(rest, "hens").find(c => c.id === "storage").optional, ["heapinfo"]);
  const off = await make(rest); assert.doesNotMatch(off.xml, /infoTrigger/); assert.ok(!off.i3d.includes('name="heapInfoTrigger"'));
  const on = await make(o); assert.match(on.xml, /<infoTrigger triggerNode="heapInfoTrigger"\/>/); assert.ok(on.i3d.includes('name="heapInfoTrigger"'));
  assert.equal(of(addOptional(rest, "heapinfo", "hens"), "heapinfo").type, "heapinfo");
});

test("Fit to the heap puts the parts where a bunker has them, turned with it, keeping the capacity", () => {
  const o = heap(), body = of(o, "heap"), tip = of(o, "heaptip");
  const moved = setObjectOf(setObjectOf(o, tip.id, {cap: 777000}), body.id, {x: 40, z: 0, w: 12, d: 10, turn: 90}), fit = fitHeapParts(moved), t = of(fit, "heaptip"), p = partsOf(of(moved, "heap"));
  assert.deepEqual([t.x, t.z, t.w, t.d, t.turn, t.cap], [p.tip.x, p.tip.z, p.tip.w, p.tip.d, 90, 777000]);
  assert.equal(of(fit, "heapinfo").w, 22);
  assert.equal(fitHeapParts([body]).length, 1);
});

test("a saved mod with the old heap (one object) becomes four, at the same places, the load icon where it was, ids nobody has", () => {
  const old = [{id: 1, type: "heap", x: 20, z: 10, w: 9.6, d: 14.6, h: 3.2, ix: 1, iz: 9, look: "p"}];
  const m = migrateHeap(old), load = of(m, "heapload"), tip = of(m, "heaptip");
  assert.deepEqual(m.map(o => o.id), [1, 2, 3, 4]); assert.deepEqual(m.map(o => o.type), ["heap", "heaptip", "heapload", "heapinfo"]);
  assert.deepEqual([of(m, "heap").ix, of(m, "heap").iz, of(m, "heap").look], [0, 0, "p"]);
  assert.deepEqual([load.ix, load.iz], [1, 9 - (7.3 + 1.45)]);
  assert.deepEqual([tip.x, tip.z], [20, 10 - 14.6 / 2 + 0.7 + (14.6 - 0.38 - 0.7) / 2 + 0 - 0]);
  assert.equal(migrateHeap(m), m, "done once"); assert.equal(objectsOfData({objects: old}).length, 4);
});
