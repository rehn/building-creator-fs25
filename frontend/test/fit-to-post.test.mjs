// "Fit to post" (docs/PLAN_GODSELSTACK.md): a manure heap can look like a building or a prop of the mod instead of the built-in bunker. The box is put on the post's bounds, turned as the post is,
// and the mod then draws no floor and no walls of its own, nor their collision (the post has its own): only the tip floor and the triggers. NOT TRIED IN THE GAME.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeModPackage } from "../src/editor/modExport.mjs";
import { addGroup, settingsFor, setObjectOf, fitToPost } from "../src/lib/modObjects.mjs";

const text = bytes => (typeof bytes === "string" ? bytes : Buffer.from(bytes).toString("latin1"));
const p = settingsFor({width: 14, depth: 8, foundation: 0.3});
const posts = [{id: "a", kind: "prop", name: "Stack", x: 20, z: 10, y: 0.5, rot: 0, data: {}}];
const bounds = {min: [-5, 0, -3], max: [5, 2.5, 3]};
const heap = () => addGroup([], "manureheap", p, [0, 0]);

test("fitToPost puts the box on the post's bounds: its middle, size and height, and its place above the ground", () => {
  const [o] = heap();
  const [f] = fitToPost([o], o.id, {id: "a", x: 20, z: 10, y: 0.5, rot: 0, bounds});
  assert.deepEqual([f.x, f.z, f.w, f.d, f.h, f.y, f.look], [20, 10, 10, 6, 2.5, 0.5, "a"]);
  assert.equal(f.turn, undefined);
  assert.deepEqual([f.ix, f.iz], [0, 0], "the heap has no icon of its own: the loading point has it (fitHeapParts)");
});

test("a post that is turned turns the box with it, round the post's own origin", () => {
  const [o] = heap();
  const b = {min: [0, 0, 0], max: [10, 2, 6]};   // (the middle is 5, 3 from the origin)
  const [f] = fitToPost([o], o.id, {id: "a", x: 20, z: 10, y: 0, rot: 90, bounds: b});
  assert.equal(f.turn, 90);
  assert.deepEqual([f.w, f.d], [10, 6]);
  assert.ok(Math.abs(f.x - (20 + 3)) < 1e-6 && Math.abs(f.z - (10 - 5)) < 1e-6, `x ${f.x} z ${f.z}`);   // (x' = x cos + z sin, z' = -x sin + z cos)
});

test("a bounds box too big for the limits is kept inside them, and only the chosen object changes", () => {
  const [o] = heap(), other = {...o, id: o.id + 1, type: "sleep"};
  const [f, s] = fitToPost([o, other], o.id, {id: "a", x: 0, z: 0, y: 0, rot: 0, bounds: {min: [-60, 0, -3], max: [60, 20, 3]}});
  assert.equal(f.w, 70);
  assert.equal(f.h, 8);
  assert.equal(s, other);
});

test("setObjectOf keeps and removes the look", () => {
  const [o] = heap();
  const a = setObjectOf([o], o.id, {look: "a"})[0];
  assert.equal(a.look, "a");
  assert.equal(setObjectOf([a], a.id, {look: ""})[0].look, undefined);
  assert.equal("look" in setObjectOf([a], a.id, {look: null})[0], false);
});

test("with a post as its look the export draws no bunker and no wall collision, but keeps the tip floor, the triggers and the XML", async () => {
  const [o] = heap();
  const fit = fitToPost([o], o.id, {id: "a", x: 20, z: 10, y: 0.5, rot: 0, bounds});
  const r = await makeModPackage({name: "Stack", posts, objects: fit});
  const i3d = text(r.files.get("house.i3d")), xml = text(r.files.get("house.xml"));
  for (const n of ["heapVisuals", "heapFloor", "heapWall1", "heapWallCollision1", "tipCollisionWall1"]) assert.ok(!i3d.includes(`name="${n}"`), `no ${n}`);
  for (const n of ["tipCollision", "tipAreaStart", "activationTrigger", "heapLoadingTrigger", "heapInfoTrigger", "heapClearAreaStart"]) assert.ok(i3d.includes(`name="${n}"`), `has ${n}`);
  assert.match(xml, /<manureHeap node="manureHeap"/);
  const bunker = await makeModPackage({name: "Stack", posts, objects: [o]});
  assert.ok(text(bunker.files.get("house.i3d")).includes('name="heapWall1"'), "without a look it is the bunker as before");
});

test("a prop that is a heap's look gets the bunker's collision (0x1034 and collisionHeight = the heap's height); a prop that is not keeps the plain one", async () => {
  const [o] = heap(), fit = fitToPost([o], o.id, {id: "a", x: 20, z: 10, y: 0.5, rot: 0, bounds});
  const wall = {shape: "box", name: "Wall", w: 4, h: 3, d: 0.5, color: "#336699"};
  const ps = [{...posts[0], data: {kind: "prop", parts: [wall]}}, {...posts[0], id: "b", x: 40, data: {kind: "prop", parts: [wall]}}];
  const r = await makeModPackage({name: "Stack", posts: ps, objects: fit});
  const mine = text(r.files.get("posts/p1/prop.i3d")), other = text(r.files.get("posts/p2/prop.i3d"));
  assert.match(mine, /collisionFilterGroup="0x1034"/);
  assert.match(mine, new RegExp(`name="collisionHeight" type="float" value="${fit[0].h}"`));
  assert.match(other, /collisionFilterGroup="0x3e"/);
  assert.ok(!/collisionHeight/.test(other));
});

test("the object card of a heap has the look choice and the Fit to post button", () => {
  const page = readFileSync(new URL("../src/app/mods/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /t\("Fit to post"\)/);
  assert.match(page, /fitToPost\(/);
});
