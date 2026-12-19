// The levels of a trough's food or water plane are set on the trough (Lars, 2026-12-19): lo and hi, up from the bottom; left out they follow the trough's height as they did. Not tried in the game.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeModPackage } from "../src/editor/modExport.mjs";
import { addGroup, settingsFor, setObjectOf } from "../src/lib/modObjects.mjs";
import { troughFrom } from "../src/editor/mod/yard.mjs";

const text = b => (typeof b === "string" ? b : Buffer.from(b).toString("latin1"));
const posts = [{id: "a", kind: "building", name: "Ladugården", x: 20, z: 10, y: 0, rot: 0, data: {kind: "shed", width: 14, depth: 8, foundation: 0.3, doorStyle: "hole"}}];
const yard = () => addGroup([], "cows", settingsFor({width: 14, depth: 8, foundation: 0.3}), [20, 10]);
const make = async objects => { const r = await makeModPackage({name: "Kogården", posts, objects, animal: "cows", cows: 12}); return text(r.files.get("house.xml")); };
const food = x => x.match(/foodPlane node="foodPlane" minY="(-?[\d.]+)" maxY="(-?[\d.]+)"/).slice(1).map(Number);
const water = x => x.match(/waterPlane node="waterPlane" minY="(-?[\d.]+)" maxY="(-?[\d.]+)"/).slice(1).map(Number);

test("without levels the plane follows the trough's height; with them they are the trough's own", () => {
  const o = {x: 0, z: 0, w: 3, d: 0.7, h: 0.75}, auto = troughFrom(o, null, []);
  assert.ok(Math.abs(auto.planeMin - 0.495) < 1e-9 && Math.abs(auto.planeMax - 0.69) < 1e-9, `${auto.planeMin} ${auto.planeMax}`);
  const set = troughFrom({...o, lo: 0.3, hi: 0.6}, null, []); assert.deepEqual([set.planeMin, set.planeMax], [0.3, 0.6]);
  assert.ok(troughFrom({...o, lo: 0.5, hi: 0.2}, null, []).planeMax > 0.5, "the highest is always over the lowest");
});

test("the levels are set on a feed trough and on a water trough, each its own, and the export has them", async () => {
  const o = yard(), feed = o.find(x => x.type === "feedTrough"), wat = o.find(x => x.type === "waterTrough");
  const a = await make(o);
  const next = setObjectOf(setObjectOf(o, feed.id, {lo: 0.1, hi: 0.5}), wat.id, {lo: 0.2, hi: 0.45}), b = await make(next);
  assert.deepEqual(food(b), [0.1, 0.5]); assert.deepEqual(water(b), [0.2, 0.45]); assert.notDeepEqual(food(a), food(b));
  const back = await make(setObjectOf(next, feed.id, {lo: null, hi: null})); assert.deepEqual(food(back), food(a));
});

test("the levels are kept to 0-8 m", () => {
  const o = yard(), feed = o.find(x => x.type === "feedTrough");
  assert.equal(setObjectOf(o, feed.id, {lo: 20}).find(x => x.id === feed.id).lo, 8);
  assert.equal(setObjectOf(o, feed.id, {lo: -3}).find(x => x.id === feed.id).lo, 0);
});
