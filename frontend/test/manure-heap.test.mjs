// The manure heap as a game function (docs/PLAN_GODSELSTACK.md, docs/PLAN_FUNKTIONER.md step 4): a concrete bunker with three walls, open on one side (+x, turned with the object), where the player tips
// manure (the tip area) and loads it with a loader (the loading trigger). The nodes and the XML follow what the map app's own bunker found in the game's manureHeap template
// (data/placeables/brandless/manureHeap). NOT tried in the game: all of it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeModPackage } from "../src/editor/modExport.mjs";
import { addGroup, settingsFor, GROUPS, PLACEABLE_TYPES, groupsByCategory, placeableOf } from "../src/lib/modObjects.mjs";
import { FUNCTIONS } from "../src/editor/functions/index.mjs";
import { OBJECT_TYPES } from "../src/editor/objects.mjs";
import { setObjectOf } from "../src/lib/modObjects.mjs";

const text = bytes => (typeof bytes === "string" ? bytes : Buffer.from(bytes).toString("latin1"));
const posts = [{id: "a", kind: "building", name: "Ladan", x: 20, z: 10, y: 0, rot: 0, data: {kind: "shed", width: 14, depth: 8, foundation: 0.3, doorStyle: "hole"}}];
const p = settingsFor({width: 14, depth: 8, foundation: 0.3});
const heap = (extra = []) => [...addGroup([], "manureheap", p, [20, 10]), ...extra];
const make = async (objects, more = {}) => { const r = await makeModPackage({name: "Stack", posts, objects, ...more}); return {...r, xml: text(r.files.get("house.xml")), i3d: text(r.files.get("house.i3d"))}; };

test("the heap is a function in the registry: Storage, the game's manureHeap, one object type", () => {
  const f = FUNCTIONS.find(x => x.id === "manureheap");
  assert.deepEqual({name: f.name, category: f.category, gameType: f.gameType, types: f.types}, {name: "Manure heap", category: "storage", gameType: "manureHeap", types: ["heap"]});
  assert.ok(OBJECT_TYPES.heap.name && OBJECT_TYPES.heap.hint && OBJECT_TYPES.heap.size.length === 3);
  assert.ok(GROUPS.some(g => g.id === "manureheap" && g.category === "storage"));
  assert.ok(PLACEABLE_TYPES.some(t => t.id === "manureheap" && t.gameType === "manureHeap"));
  assert.deepEqual(groupsByCategory([], "hens").find(c => c.id === "storage").groups.map(g => g.id), ["manureheap"]);
});

test("a new heap is as big as the game's bunker: 9.6 x 14.6 m with 3.2 m walls", () => {
  const [o] = addGroup([], "manureheap", p, [20, 10]);
  assert.deepEqual([o.type, o.x, o.z, o.w, o.d, o.h], ["heap", 20, 10, 9.6, 14.6, 3.2]);
  assert.equal(placeableOf([o], "hens"), "manureheap");
});

test("a mod with a heap is the game's manureHeap, with the heap's XML: tip area, clear area, loading station for manure, marker and hotspot", async () => {
  const {xml, warnings} = await make(heap());
  assert.match(xml, /<placeable type="manureHeap">/);
  assert.match(xml, /<manureHeap node="manureHeap" capacity="4000000" isExtension="true" needsBarn="false">/);
  assert.match(xml, /<area startNode="tipAreaStart" widthNode="tipAreaWidth" heightNode="tipAreaHeight" activationTriggerNode="activationTrigger"\/>/);
  assert.match(xml, /<clearArea startNode="heapClearAreaStart" widthNode="heapClearAreaWidth" heightNode="heapClearAreaHeight"\/>/);
  assert.match(xml, /<loadingStation storageRadius="10" supportsExtension="false">/);
  assert.match(xml, /<loadTrigger triggerNode="heapLoadingTrigger" aiNode="heapLoadingTriggerAINode" fillTypes="MANURE" fillLitersPerSecond="2000"\/>/);
  assert.match(xml, /<triggerMarker node="heapLoadingTriggerMarker" filename="\$data\/shared\/assets\/marker\/markerIconLoad\.i3d"\/>/);
  assert.match(xml, /<hotspot type="LOADING" teleportNode="heapLoadingTriggerMarker"\/>/);
  assert.match(xml, /<infoTrigger triggerNode="heapInfoTrigger"\/>/);
  assert.deepEqual(warnings, []);
});

test("every node the XML names is in the i3d and in the i3dMappings, and the triggers and collisions have the game's filters", async () => {
  const {xml, i3d} = await make(heap());
  const names = ["manureHeap", "tipAreaStart", "tipAreaWidth", "tipAreaHeight", "activationTrigger", "heapClearAreaStart", "heapClearAreaWidth", "heapClearAreaHeight", "heapLoadingTrigger", "heapLoadingTriggerAINode", "heapLoadingTriggerMarker", "heapInfoTrigger"];
  for (const n of names) {
    assert.ok(i3d.includes(`name="${n}"`), `the i3d has ${n}`);
    assert.ok(xml.includes(`<i3dMapping id="${n}"`), `the mappings have ${n}`);
  }
  const attrs = name => i3d.match(new RegExp(`<Shape [^>]*name="${name}"[^>]*>`))[0];
  assert.match(attrs("heapLoadingTrigger"), /trigger="true"/);
  assert.match(attrs("heapLoadingTrigger"), /collisionFilterGroup="0x20000000"[^>]*collisionFilterMask="0x40000000"|collisionFilterMask="0x40000000"[^>]*collisionFilterGroup="0x20000000"/);
  assert.match(attrs("activationTrigger"), /collisionFilterMask="0x110000"/);
  assert.match(attrs("heapInfoTrigger"), /collisionFilterMask="0x110000"/);
  assert.match(attrs("heapWallCollision1"), /collisionFilterGroup="0x1034"[^>]*collisionFilterMask="0xfffffbff"|collisionFilterMask="0xfffffbff"[^>]*collisionFilterGroup="0x1034"/);
  assert.match(attrs("tipCollision"), /collisionFilterGroup="0x8"[^>]*collisionFilterMask="0x1"|collisionFilterMask="0x1"[^>]*collisionFilterGroup="0x8"/);
  assert.match(attrs("tipCollisionWall"), /collisionFilterGroup="0x8"/);
});

test("the bunker is three walls and no floor, open on the +x side; the walls have the collision", async () => {
  const {i3d} = await make(heap());
  for (const n of ["heapWall1", "heapWall2", "heapWall3", "heapWallCollision1", "heapWallCollision2", "heapWallCollision3", "tipCollision", "tipCollisionWall"]) assert.ok(i3d.includes(`name="${n}"`), n);
  assert.ok(!i3d.includes('name="heapWall4"'), "three walls");
  assert.ok(!i3d.includes('name="heapFloor"'), "no floor: the game's own has none, and a slab over the ground hid the manure");
});

test("the capacity follows the size: the same at 9.6 x 14.6 x 3.2, double for double the volume", async () => {
  const o = heap()[0];
  const big = setObjectOf([o], o.id, {h: 6.4});
  const {xml} = await make(big);
  assert.match(xml, /capacity="8000000"/);
});

test("the heap turns with its object: its nodes are put in a turned group", async () => {
  const o = heap()[0];
  const {i3d} = await make(setObjectOf([o], o.id, {turn: 90}));
  assert.ok(i3d.includes('name="manureHeapTurn"'));
});

test("the heap makes the ground it needs on the loading side too (the clear and level areas reach past the box)", async () => {
  const o = heap()[0], a = await make([o]);
  const x1 = Number(a.i3d.match(/name="clearAreaHeight01"[^>]*translation="([^ "]+)/)?.[1]);
  assert.ok(x1 > 0, "the clear area is as wide as the heap and its apron");
});

test("with a sleep point the mod's own type is the farmhouse with the heap's specialization added; with a cow yard there is a warning that it is not tried", async () => {
  const sleep = addGroup([], "sleep", p, [20, 10]).map(o => ({...o, id: o.id + 100}));
  const both = await make([...heap(), ...sleep]);
  assert.match(both.xml, /<placeable type="[^"]*\.[A-Za-z]*ManureHeap[A-Za-z]*"/);
  assert.match(text(both.files.get("modDesc.xml")), /specialization name="manureHeap"|manureHeap/);
  const cows = addGroup([], "cows", p, [20, 10]).map(o => ({...o, id: o.id + 200}));
  const withCows = await make([...heap(), ...cows], {animal: "cows"});
  assert.ok(withCows.warnings.some(w => /manure heap/i.test(w) && /not tried/i.test(w)), JSON.stringify(withCows.warnings));
});

test("the tip area and the clear area are the game's template turned to our open side (+x): they start at the back wall, the width runs across it (-z) and the height towards the opening (+x), with the template's winding", async () => {
  // The template (open on +z): start at the back-left corner, width +x (across), height +z (towards the opening); w x h = +. Turned so that +z becomes +x ((x, z) -> (z, -x)): the start is at the back wall
  // on its +z side, the width goes -z and the height +x. Before, the line along the back wall had the other winding (v0.22.3), and then the right winding along a side wall (v0.22.4 to 0.22.6): the manure
  // came out in heaps along the edges, outside the walls.
  const {i3d} = await make(heap());
  const at = name => (i3d.match(new RegExp(`name="${name}"[^>]*?translation="([^"]+)"`))?.[1] ?? "").split(" ").map(Number);
  const o = heap()[0], [mx, , mz] = at("heapInfoTrigger"), backX = mx - o.w / 2;   // (the i3d is in the mod's frame: the heap's middle is where its info trigger stands)
  for (const area of ["tipArea", "heapClearArea"]) {
    // (the start node is turned 90 degrees about y, so the width and height nodes' translations are local: local (a, 0, b) is world (b, 0, -a); the node's own x points along the width, its z along the height, as the template's)
    assert.match(i3d.match(new RegExp(`<TransformGroup [^>]*name="${area}Start"[^>]*>`))[0], /rotation="0 90 0"/, `${area}Start is turned so that its x is along the width`);
    const w = at(area + "Width"), h = at(area + "Height"), [sx, , sz] = at(area + "Start");
    assert.ok(w[0] > 1 && w[1] === 0 && w[2] === 0, `${area}Width is local +x: ${w}`);
    assert.ok(h[0] === 0 && h[1] === 0 && h[2] > 1, `${area}Height is local +z: ${h}`);
    const [wx, wy, wz] = [w[2], w[1], -w[0]], [hx, hy, hz] = [h[2], h[1], -h[0]];
    assert.ok(wx === 0 && wy === 0 && wz < -1, `${area}Width goes along -z: ${wx} ${wy} ${wz}`);
    assert.ok(hx > 1 && hy === 0 && hz === 0, `${area}Height goes along +x: ${hx} ${hy} ${hz}`);
    assert.ok(wx * hz - wz * hx > 0, `${area}: the same winding as the game's (width x height positive)`);
    assert.ok(Math.abs(sx - backX) < 0.8, `${area}Start is at the back wall (x ${sx}, the wall at ${backX})`);
    assert.ok(sz > mz, `${area}Start is on the +z side (z ${sz}, the middle ${mz}), as the turned template's`);
  }
});


test("the tip collisions are the game's: a thin flat floor over the whole footprint (tipCollisionWall) and a thin flat apron outside the open side (tipCollision), whatever the look", async () => {
  const {STANDARD, heapScene} = await import("../src/editor/functions/manureheap.mjs");
  for (const look of [undefined, "post"]) {
    const o = {type: "heap", x: 20, z: 10, y: 0, w: STANDARD.w, d: STANDARD.d, h: STANDARD.h, ix: 7, iz: 0, ...(look ? {look} : {})}, seen = {};
    const attrs = {};
    const c = {p: {objects: [o]}, solid: (n, b) => { seen[n] = b; return {name: n}; }, box: (n, b, a) => { seen[n] = b; attrs[n] = a; return {name: n}; }, trigger: () => ({})};
    heapScene(c);
    const wall = seen.tipCollisionWall, tip = seen.tipCollision;
    // (the game's tipCollisionWall has collisionHeight = the walls' height in its i3d, as its collision has: with it the flat footprint holds the manure in)
    assert.deepEqual(attrs.tipCollisionWall.userAttributes, [["collisionHeight", "float", String(STANDARD.h)]], "the tip wall has the walls' height");
    assert.ok(!attrs.tipCollision.userAttributes, "the apron has none");
    assert.ok(wall && tip, "both are there");
    assert.ok(wall.size[1] <= 0.03 && tip.size[1] <= 0.03, "flat: the game's are 1.6 cm thick");
    assert.deepEqual([wall.center[0], wall.center[2], wall.size[0], wall.size[2]], [20, 10, STANDARD.w, STANDARD.d], "the floor is the whole footprint");
    assert.ok(tip.center[0] - tip.size[0] / 2 > 20 + STANDARD.w / 2, "the apron starts beyond the open side");
    assert.ok(Math.abs(tip.center[1]) < 0.05 && Math.abs(wall.center[1]) < 0.05, "at the ground");
  }
});

test("the heap's nodes have names of their own: a barn in the same mod has a loadingTrigger and an infoTrigger too, and the i3dMappings and the game's trigger callbacks go by name", async () => {
  const cows = addGroup([], "cows", p, [20, 10]).map(o => ({...o, id: o.id + 200}));
  const {i3d, xml} = await make([...heap(), ...cows], {animal: "cows"});
  const names = [...i3d.matchAll(/<(?:Shape|TransformGroup) [^>]*?name="([^"]+)"/g)].map(m => m[1]);
  for (const n of ["loadingTrigger", "infoTrigger"]) assert.ok(names.filter(x => x === n).length <= 1, `${n} is in the i3d once at most`);
  assert.match(xml, /<loadTrigger triggerNode="heapLoadingTrigger"/);
  assert.match(xml, /<infoTrigger triggerNode="heapInfoTrigger"\/>/);
});

test("the activation trigger (where tipping is allowed) is the game's: a little wider than the inside, 3 m past the opening and 6 m high, so a trailer tipping from outside is in it", async () => {
  const {STANDARD, heapScene} = await import("../src/editor/functions/manureheap.mjs");
  const o = {type: "heap", x: 20, z: 10, y: 0, w: STANDARD.w, d: STANDARD.d, h: STANDARD.h, ix: 7, iz: 0}, seen = {};
  const c = {p: {objects: [o]}, solid: (n, b) => { seen[n] = b; return {name: n}; }, box: (n, b) => { seen[n] = b; return {name: n}; }, trigger: () => ({})};
  heapScene(c);
  const t = seen.activationTrigger, openEdge = 20 + STANDARD.w / 2;
  assert.ok(t.center[0] + t.size[0] / 2 >= openEdge + 3, `reaches 3 m past the opening: ${t.center[0] + t.size[0] / 2} vs ${openEdge}`);
  assert.ok(t.center[0] - t.size[0] / 2 <= 20 - STANDARD.w / 2 + 0.6 - 0.3 + 1e-6, "covers the inside up to the back wall");
  assert.ok(t.size[1] >= 6, "6 m high");
  assert.ok(t.size[2] >= STANDARD.d - 2 * 0.6, "as wide as the inside");
});

test("triggersOf gives the two boxes the export uses and the mod view draws: tipping (activation) and start filling (loading)", async () => {
  const {STANDARD, heapScene, triggersOf} = await import("../src/editor/functions/manureheap.mjs");
  const o = {type: "heap", x: 20, z: 10, y: 0, w: STANDARD.w, d: STANDARD.d, h: STANDARD.h, ix: 7, iz: 0}, seen = {};
  const c = {p: {objects: [o]}, solid: (n, b) => ({name: n}), box: (n, b) => { seen[n] = b; return {name: n}; }, trigger: () => ({})};
  heapScene(c);
  const t = triggersOf(o);
  assert.deepEqual(seen.activationTrigger, t.activation);
  assert.deepEqual(seen.heapLoadingTrigger, t.loading);
});

test("the bunker has the game's measures: walls 0.6 m thick and 3.2 m high, a tip area that starts 3 cm behind the inside of the back wall, is 6 cm wider than the inside and stops 0.4 m before the opening, and a hotspot without linkNode", async () => {
  const {STANDARD, bunkerOf} = await import("../src/editor/functions/manureheap.mjs");
  const o = {type: "heap", x: 0, z: 0, y: 0, w: STANDARD.w, d: STANDARD.d, h: STANDARD.h, ix: 7, iz: 0}, b = bunkerOf(o);
  assert.equal(b.walls[0].size[0], 0.6, "the back wall is 0.6 thick");
  assert.equal(b.walls[1].size[2], 0.6, "so are the side walls");
  assert.equal(b.walls[0].size[1], 3.2);
  const {i3d, xml} = await make(heap());
  const at = name => (i3d.match(new RegExp(`name="${name}"[^>]*?translation="([^"]+)"`))?.[1] ?? "").split(" ").map(Number);
  const [wl] = at("tipAreaWidth"), [, , hl] = at("tipAreaHeight");   // (local: the width along local x, the height along local z)
  assert.ok(Math.abs(wl - (STANDARD.d - 1.2 + 0.06)) < 0.01, `the tip area is 6 cm wider than the inside: ${wl}`);
  assert.ok(Math.abs(hl - (STANDARD.w - 0.6 - 0.4 + 0.03)) < 0.01, `and stops 0.4 m before the opening: ${hl}`);
  assert.match(xml, /<hotspot type="LOADING" teleportNode="heapLoadingTriggerMarker"\/>/);
});

test("the ground the heap makes (clear, level, test and tip occlusion areas) covers the apron with 0.5 m to spare, as the game's tip occlusion area does", async () => {
  const {STANDARD, heapScene} = await import("../src/editor/functions/manureheap.mjs");
  const o = {type: "heap", x: 20, z: 10, y: 0, w: STANDARD.w, d: STANDARD.d, h: STANDARD.h, ix: 7, iz: 0}, seen = {};
  const c = {p: {objects: [o]}, solid: (n, b) => ({name: n}), box: (n, b) => { seen[n] = b; return {name: n}; }, trigger: () => ({})};
  const {areas: [g]} = heapScene(c);
  const apronEnd = seen.tipCollision.center[0] + seen.tipCollision.size[0] / 2;
  assert.ok(g.x1 >= apronEnd + 0.5 - 1e-6, `the area ends at ${g.x1}, the apron at ${apronEnd}`);
});
