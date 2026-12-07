// A straw area in a cow yard (Lars, 2026-12-06; read from the base game's cowBarnMedium): an optional game object, a box where straw is unloaded, which the game
// spreads as bedding: a storage for STRAW, an unloading station at the box, and a straw plane that rises with the straw.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeModPackage } from "../src/editor/modExport.mjs";
import { readShapes } from "../src/editor/shapes.mjs";
import { addGroup, settingsFor, GROUPS } from "../src/lib/modObjects.mjs";
import { OBJECT_TYPES, objectProblems } from "../src/editor/objects.mjs";
import { COW_TYPES, SHEEP_TYPES, HEN_TYPES } from "../src/editor/kinds/modframe.mjs";

const text = bytes => (typeof bytes === "string" ? bytes : Buffer.from(bytes).toString("latin1"));
const posts = [{id: "a", kind: "building", name: "Ladugården", x: 20, z: 10, y: 0, rot: 0, data: {kind: "shed", width: 14, depth: 8, foundation: 0.3, doorStyle: "hole"}}];
const yard = group => addGroup([], group, settingsFor({width: 14, depth: 8, foundation: 0.3}), [20, 10]);
const withStraw = (objects, extra = {}) => [...objects, {id: Math.max(...objects.map(o => o.id)) + 1, type: "straw", x: 20, z: 10, w: 8, d: 4, h: 0.3, ...extra}];
const nodesOf = xml => [...xml.matchAll(/(?:node|triggerNode|exactFillRootNode|rootNode)="([A-Za-z0-9_]+)"/g)].map(m => m[1]).filter(n => n !== "0");

test("the straw area is an optional object of the cows only, and the mod does not start with one", () => {
  assert.ok(OBJECT_TYPES.straw && OBJECT_TYPES.straw.indoors, "it may stand inside a building: the bedding is in the barn");
  assert.ok(COW_TYPES.includes("straw") && !SHEEP_TYPES.includes("straw") && !HEN_TYPES.includes("straw"));
  assert.ok(!yard("cows").some(o => o.type === "straw"), "optional: not there to start with");
  assert.ok(GROUPS.some(g => g.id === "cows"));
  const o = withStraw(yard("cows")).find(q => q.type === "straw");
  assert.equal(objectProblems({width: 14, depth: 8, windows: [], objects: [o]}).has(o.id), false, "no complaint that it is in the building");
});

test("a cow yard with a straw area has the game's straw nodes and XML, in the order the base game writes them", async () => {
  const {files} = await makeModPackage({name: "Kogården", posts, objects: withStraw(yard("cows")), animal: "cows", cows: 18});
  const xml = text(files.get("house.xml")), i3d = text(files.get("house.i3d"));
  for (const n of ["strawPlane", "exactFillRootNodeStraw", "storage"]) assert.ok(i3d.includes(`name="${n}"`), n + " is a node");
  // (as cowBarnMedium: the store holds STRAW and MANURE with room for none of it itself, a manure heap in reach is the room; the station has a trigger without a node that takes the manure the straw becomes)
  assert.match(xml, /<storage node="storage" fillTypes="LIQUIDMANURE STRAW MANURE" isExtension="false">\s*<capacity fillType="STRAW" capacity="\d+"\/>\s*<capacity fillType="MANURE" capacity="0"\/>\s*<capacity fillType="LIQUIDMANURE" capacity="0"\/>\s*<\/storage>/);
  assert.match(xml, /<unloadingStation [^>]*>\s*<unloadTrigger exactFillRootNode="exactFillRootNodeStraw" fillTypes="STRAW"\/>\s*<unloadTrigger fillTypes="MANURE LIQUIDMANURE"\/>\s*<\/unloadingStation>/);
  assert.match(xml, /<straw>\s*<manure factor="1.5"\/>\s*<strawPlane node="strawPlane" minY="-?[\d.]+" maxY="-?[\d.]+" colorChange="false"\/>/);
  const at = s => xml.indexOf(s);
  assert.ok(at("<storage ") < at("<animals ") && at("<unloadingStation") < at("<animals "), "storage and unloading station before the animals, as in cowBarnMedium");
  assert.ok(at("</water>") < at("<straw>") && at("<straw>") < at("<fence "), "the straw after the water and before the fence");
  assert.equal((xml.match(/<storage /g) || []).length, 1);
  for (const n of nodesOf(xml)) assert.ok(i3d.includes(`name="${n}"`), `${n} is named in the XML and is a node`);
  const cap = +xml.match(/capacity fillType="STRAW" capacity="(\d+)"/)[1];
  assert.ok(cap >= 18 * 300 && cap <= 18 * 600, `the straw store is about 425 l a cow (${cap})`);
});

test("the straw plane shows from the first litres: it starts a hair under the floor and gets about 14 cm thick when full", async () => {
  const objs = withStraw(yard("cows"), {y: 0.3});
  const {files} = await makeModPackage({name: "Kogården", posts, objects: objs, animal: "cows", cows: 12});
  const xml = text(files.get("house.xml")), i3d = text(files.get("house.i3d"));
  const m = xml.match(/<strawPlane node="strawPlane" minY="(-?[\d.]+)" maxY="(-?[\d.]+)"/), lo = +m[1], hi = +m[2];
  const floor = 0.3, at = f => lo + (hi - lo) * f;   // the plane's level when the store is f full
  assert.ok(hi - lo > 0.12 && hi - lo < 0.16, `a bed of about 14 cm (${lo}..${hi})`);
  assert.ok(lo < floor && lo > floor - 0.01, `empty: a hair under the floor (${lo})`);
  assert.ok(at(0.05) > floor, `5 % full is already over the floor: ${(at(0.05) - floor).toFixed(4)} m`);
  assert.ok(at(0.25) > floor + 0.025, `a quarter full: ${(at(0.25) - floor).toFixed(3)} m`);
  assert.ok(at(0.78) > floor + 0.1, `a bale of 4000 l in 12 cows' 5100 l (78 %) is a hand high: ${(at(0.78) - floor).toFixed(3)} m`);
  const node = i3d.match(/<Shape name="strawPlane"[^>]*>/)[0];
  assert.match(node, new RegExp(`translation="[-\\d.]+ ${hi} [-\\d.]+"`), "the node stands at the highest level, as the food plane does");
  assert.match(i3d.match(/<Shape name="exactFillRootNodeStraw"[^>]*>/)[0], /collisionFilterGroup="0x40000000"[^>]*collisionFilterMask="0x20000000"|collisionFilterMask="0x20000000"[^>]*collisionFilterGroup="0x40000000"/, "solid for the unloading raycast, like the feed pad");
});

test("the spread surface is a thin flat box over the floor, as in the base barn (23 x 19 m and 9 cm high), whatever height the object has", async () => {
  const objs = withStraw(yard("cows"), {w: 10, d: 6, h: 2, y: 0.3});
  const {files} = await makeModPackage({name: "Kogården", posts, objects: objs, animal: "cows", cows: 12});
  const i3d = text(files.get("house.i3d")), shapes = readShapes(new Uint8Array(files.get("house.i3d.shapes")));
  const node = i3d.match(/<Shape name="exactFillRootNodeStraw"[^>]*>/)[0], id = +node.match(/shapeId="(\d+)"/)[1], at = node.match(/translation="([^"]+)"/)[1].split(" ").map(Number);
  const sh = shapes.find(q => q.id === id), lo = [0, 1, 2].map(a => Math.min(...sh.positions.filter((_, k) => k % 3 === a))), hi = [0, 1, 2].map(a => Math.max(...sh.positions.filter((_, k) => k % 3 === a)));
  assert.ok(hi[0] - lo[0] > 9.9 && hi[0] - lo[0] < 10.1 && hi[2] - lo[2] > 5.9 && hi[2] - lo[2] < 6.1, "the box's width and depth");
  assert.ok(hi[1] - lo[1] > 0.05 && hi[1] - lo[1] < 0.15, `thin: ${(hi[1] - lo[1]).toFixed(3)} m, not the 2 m of the object`);
  const floor = 0.3, bottom = at[1] + lo[1];
  assert.ok(bottom > floor + 0.18 && bottom < floor + 0.3, `a few cm over the straw bed's highest level, floor + 0.165 (the floor ${floor}, the surface from ${bottom.toFixed(3)})`);
});

test("without a straw area nothing of it is written, so a mod made before is unchanged", async () => {
  const {files} = await makeModPackage({name: "Kogården", posts, objects: yard("cows"), animal: "cows", cows: 18});
  const xml = text(files.get("house.xml")), i3d = text(files.get("house.i3d"));
  assert.doesNotMatch(xml, /STRAW|<straw>|unloadingStation|<storage/);
  assert.ok(!i3d.includes("strawPlane") && !i3d.includes("exactFillRootNodeStraw"));
});

test("a straw area that is turned turns its nodes about its middle (gameobjects.mjs turnNodes: each in a group at the middle)", async () => {
  const make = extra => makeModPackage({name: "K", posts, objects: withStraw(yard("cows"), {w: 8, d: 4, ...extra}), animal: "cows", cows: 12}).then(r => text(r.files.get("house.i3d")));
  const flat = await make({}), turned = await make({turn: 90});
  assert.ok(!flat.includes("exactFillRootNodeStrawTurn") && !flat.includes("strawPlaneTurn"), "not turned: nothing added");
  for (const n of ["exactFillRootNodeStraw", "strawPlane"]) assert.match(turned, new RegExp(`<TransformGroup name="${n}Turn"[^>]*rotation="0 90 0"`), n + " turns");
});

// ---- adding and taking away the one object (the page offered only whole groups: nothing could add an optional object) ----
import { OPTIONAL, optionalFree, isOptional, addOptional, removeOne, removeGroup, groupOf } from "../src/lib/modObjects.mjs";

test("the straw area is offered to a mod with a cow yard that has none, and to nothing else", () => {
  assert.deepEqual(OPTIONAL, {cows: ["straw"]});
  assert.deepEqual(optionalFree(yard("cows"), "cows"), ["straw"]);
  assert.deepEqual(optionalFree(withStraw(yard("cows")), "cows"), [], "one is enough");
  assert.deepEqual(optionalFree(yard("sheep"), "sheep"), [], "not for sheep");
  assert.deepEqual(optionalFree(yard("hens"), "hens"), [], "not for hens");
  assert.deepEqual(optionalFree([], "cows"), [], "no cow yard, no straw area");
  assert.ok(isOptional("straw", "cows") && !isOptional("food", "cows") && !isOptional("straw", "sheep"));
});

test("adding it puts a box of its own size at the point, and the mod is written with it", async () => {
  const objs = addOptional(yard("cows"), "straw", "cows", [21.25, 11], 0.3), o = objs.find(q => q.type === "straw");
  assert.equal(o.y, 0.3, "on the floor of the building (its foundation)");
  assert.equal(addOptional(yard("cows"), "straw", "cows", [0, 0]).find(q => q.type === "straw").y, undefined, "on the ground when there is no foundation");
  assert.ok(o && o.x === 21.25 && o.z === 11 && [o.w, o.d, o.h].join() === OBJECT_TYPES.straw.size.join(), JSON.stringify(o));
  assert.equal(new Set(objs.map(q => q.id)).size, objs.length, "its own id");
  assert.equal(addOptional(objs, "straw", "cows", [0, 0]), objs, "not twice");
  assert.deepEqual(addOptional(yard("cows"), "food", "cows", [0, 0]), yard("cows"), "only the optional types can be added this way");
  const {files} = await makeModPackage({name: "K", posts, objects: objs, animal: "cows", cows: 12});
  assert.match(text(files.get("house.xml")), /<straw>/);
});

test("it is taken away on its own, but the whole yard goes with the cow yard", () => {
  const objs = withStraw(yard("cows")), o = objs.find(q => q.type === "straw");
  assert.deepEqual(removeOne(objs, o.id).map(q => q.type).sort(), yard("cows").map(q => q.type).sort());
  assert.equal(groupOf("straw", "cows"), "cows");
  assert.deepEqual(removeGroup(objs, objs.find(q => q.type === "food").id, "cows"), [], "removing the yard takes the straw area too");
});

// ---- the type (the game log of a mod with a straw area: no warning, the straw ignored: cowHusbandryPasture has no husbandryStraw) ----
const desc = async (objects, extra = {}) => { const r = await makeModPackage({name: "Kogården", posts, objects, animal: "cows", cows: 12, ...extra}); return {xml: text(r.files.get("house.xml")), desc: text(r.files.get("modDesc.xml"))}; };

test("a cow yard with a straw area is the game's cow barn type (it has the straw), and the modDesc defines nothing", async () => {
  const {xml, desc: d} = await desc(withStraw(yard("cows")));
  assert.match(xml, /<placeable type="cowHusbandryBarn">/);
  assert.doesNotMatch(d, /<placeableTypes>|husbandryStraw/);
});

test("the store and station are the base cow barn's: liquid manure too, and a loading station for the straw", async () => {
  const {xml} = await desc(withStraw(yard("cows")));
  assert.match(xml, /<storage node="storage" fillTypes="LIQUIDMANURE STRAW MANURE"/);
  assert.match(xml, /<capacity fillType="LIQUIDMANURE" capacity="0"\/>/);
  assert.match(xml, /<unloadTrigger fillTypes="MANURE LIQUIDMANURE"\/>/);
  assert.match(xml, /<loadingStation supportsExtension="true" storageRadius="50" fillTypes="STRAW"\/>/);
});

test("without a straw area the type is the game's cow pen and the modDesc defines nothing, as before", async () => {
  const {xml, desc: d} = await desc(yard("cows"));
  assert.match(xml, /<placeable type="cowHusbandryPasture">/);
  assert.doesNotMatch(d, /<placeableTypes>|husbandryStraw/);
});

test("a straw area and a shared object (a workshop) make one type of the mod's own on the cow barn", async () => {
  const shared = addGroup(yard("cows"), "workshop", settingsFor({width: 14, depth: 8, foundation: 0.3}), [20, 10]);
  const {xml, desc: d} = await desc(withStraw(shared));
  const type = xml.match(/<placeable type="([^"]+)"/)[1];
  assert.equal((d.match(/<type name=/g) || []).length, 1, "one type");
  assert.ok(d.includes('parent="cowHusbandryBarn"') && /workshop/i.test(d), d);
  assert.ok(type.includes("Workshop"), type);
});

// ---- the plane has the game's straw bed texture (Lars's screenshot, 2026-12-06: a flat pale yellow rectangle came up in the barn) ----
test("the straw plane uses the game's own strawBed maps, tiled over the plane", async () => {
  const {files} = await makeModPackage({name: "Kogården", posts, objects: withStraw(yard("cows"), {w: 10, d: 6}), animal: "cows", cows: 12});
  const i3d = text(files.get("house.i3d"));
  for (const k of ["diffuse", "normal", "specular"]) assert.ok(i3d.includes(`filename="$data/placeables/rudolfHormann/shared/strawBed_${k}.png"`), k);
  const mat = i3d.match(/<Material name="straw_mat"[^>]*>[\s\S]*?<\/Material>/)[0];
  assert.ok(/<Texture fileId/.test(mat) && /<Normalmap fileId/.test(mat) && /<Glossmap fileId/.test(mat), mat);
  assert.equal([...files.keys()].some(k => /straw/i.test(k) && /dds$/.test(k)), false, "nothing of its own to ship");
});
