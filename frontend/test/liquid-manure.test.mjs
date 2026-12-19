// The liquid manure tank as a game function (docs/PLAN_FUNKTIONER.md): an open concrete tank on the ground with a liquid surface that rises with the stock, as the game's own siloExtension tanks
// (data/placeables/brandless/liquidManureTanks: extensionSmall/extensionLarge, the .uploaded copy). NOT tried in the game: all of it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeModPackage } from "../src/editor/modExport.mjs";
import { addGroup, settingsFor, GROUPS, PLACEABLE_TYPES, placeableOf, setObjectOf } from "../src/lib/modObjects.mjs";
import { FUNCTIONS } from "../src/editor/functions/index.mjs";
import { OBJECT_TYPES } from "../src/editor/objects.mjs";

const text = bytes => (typeof bytes === "string" ? bytes : Buffer.from(bytes).toString("latin1"));
const posts = [{id: "a", kind: "building", name: "Ladan", x: 20, z: 10, y: 0, rot: 0, data: {kind: "shed", width: 14, depth: 8, foundation: 0.3, doorStyle: "hole"}}];
const p = settingsFor({width: 14, depth: 8, foundation: 0.3});
const tank = () => addGroup([], "liquidmanure", p, [20, 10]);
const make = async objects => { const r = await makeModPackage({name: "Tank", posts, objects}); return {...r, xml: text(r.files.get("house.xml")), i3d: text(r.files.get("house.i3d"))}; };

test("the tank is a function in the registry: Storage, the game's siloExtension, three object types", () => {
  const f = FUNCTIONS.find(x => x.id === "liquidmanure");
  assert.deepEqual({name: f.name, category: f.category, gameType: f.gameType, types: f.types}, {name: "Liquid manure tank", category: "storage", gameType: "siloExtension", types: ["tank", "tankplane", "tankinfo"]});
  assert.ok(OBJECT_TYPES.tank.name && OBJECT_TYPES.tank.hint && OBJECT_TYPES.tank.size.length === 3);
  assert.ok(GROUPS.some(g => g.id === "liquidmanure" && g.category === "storage"));
  assert.ok(PLACEABLE_TYPES.some(t => t.id === "liquidmanure" && t.gameType === "siloExtension"));
});

test("a new tank is as big as the game's small one: 18 m across with a 0.8 m rim", () => {
  const [o] = tank();
  assert.deepEqual([o.type, o.x, o.z, o.w, o.d, o.h], ["tank", 20, 10, 18, 18, 0.8]);
  assert.equal(placeableOf([o], "hens"), "liquidmanure");
});

test("a mod with a tank is the game's siloExtension with a liquid manure storage and a fill plane, and no info trigger (the game's extensions have none)", async () => {
  const {xml, i3d} = await make(tank());
  assert.match(xml, /<placeable type="siloExtension">/);
  assert.match(xml, /<siloExtension nearSiloWarning="\$l10n_warning_liquidManureTankNotNearBarn">/);
  assert.match(xml, /<storage node="tankStorage" fillTypes="LIQUIDMANURE" capacity="500000" isExtension="true">/);
  assert.match(xml, /<fillPlane fillType="LIQUIDMANURE" node="tankFillPlane" minY="[-\d.]+" maxY="[-\d.]+"\/>/);
  assert.doesNotMatch(xml, /infoTrigger/);
  for (const n of ["liquidManureTank", "tankVisuals", "tankWall1", "tankWall24", "tankCollisions", "tankWallCollision1", "tankStorage", "tankFillPlane"]) assert.ok(i3d.includes(`name="${n}"`), `has ${n}`);
  assert.match(i3d, /\$data\/fillPlanes\/liquidManure_normal\.png/, "the game's liquid manure maps");
});

test("the fill plane rises from the floor to just under the rim, and the walls have the bunker's collision", async () => {
  const [o] = tank(), {xml, i3d} = await make([{...o, y: 1}]);
  const [, lo, hi] = xml.match(/fillPlane fillType="LIQUIDMANURE" node="tankFillPlane" minY="([-\d.]+)" maxY="([-\d.]+)"/).map(Number);
  assert.ok(lo > 1 && hi > lo && hi < 1 + o.h, `from ${lo} to ${hi}, the walls reach ${1 + o.h}`);
  const col = i3d.match(/<Shape name="tankWallCollision1"[^>]*>/)[0];
  assert.match(col, /static="true"/);
  assert.match(col, /collisionFilterGroup="0x1034"/);
  assert.match(col, /collisionFilterMask="0xfffffbff"/);
});

test("the wall is round: 24 straight segments on an ellipse, each turned along its chord, and the plane is a disc", async () => {
  const {tankOf, discMesh} = await import("../src/editor/functions/liquidmanure.mjs");
  const [o] = tank(), {walls, inside} = tankOf({...o, x: 0, z: 0});
  assert.equal(walls.length, 24);
  for (const w of walls) { const r = Math.hypot(w.center[0], w.center[2]); assert.ok(Math.abs(r - 8.8) < 0.1, `on the wall's middle line, r=${r}`); assert.equal(w.size[2], 0.4); }
  assert.ok(new Set(walls.map(w => w.rotation[1])).size > 20, "each turned its own way");
  assert.deepEqual([inside.rx, inside.rz], [8.6, 8.6]);
  const m = discMesh(8.6, 8.6), up = (a, b, c) => (m.p[3 * b + 2] - m.p[3 * a + 2]) * (m.p[3 * c] - m.p[3 * a]) - (m.p[3 * b] - m.p[3 * a]) * (m.p[3 * c + 2] - m.p[3 * a + 2]);
  for (let k = 0; k < m.i.length; k += 3) assert.ok(up(m.i[k], m.i[k + 1], m.i[k + 2]) > 0, "faces up");
  const {i3d} = await make([{...o, w: 20, d: 12}]);
  assert.match(i3d, /<Shape name="tankWall7"[^>]*rotation="[^"]*"/);
});

test("the capacity is in proportion to the floor area, 500 000 l at the game's 18 x 18 m", async () => {
  const [o] = tank();
  const big = await make([{...o, w: 36, d: 18}]), small = await make([{...o, w: 9, d: 9}]);
  assert.match(big.xml, /capacity="1000000"/);
  assert.match(small.xml, /capacity="125000"/);
});

test("a turned tank has its nodes turned with it, the plane's levels unchanged", async () => {
  const [o] = tank(), flat = await make([o]), turned = await make(setObjectOf([o], o.id, {turn: 90}));
  assert.ok(turned.i3d.includes('name="liquidManureTankTurn"'));
  assert.ok(!flat.i3d.includes('name="liquidManureTankTurn"'));
  const lv = x => x.match(/fillPlane fillType="LIQUIDMANURE" node="tankFillPlane" minY="([-\d.]+)" maxY="([-\d.]+)"/).slice(1).join(" ");
  assert.equal(lv(turned.xml), lv(flat.xml));
});

test("the tank is in the mod's ground (the clear and level areas cover it)", async () => {
  const [o] = tank(), {i3d} = await make([o]);
  assert.ok(/name="clearAreaStart01"/.test(i3d));
});

// A prop as the tank's look (Lars, 2026-12-15): the prop has the walls and their collision, the mod writes the storage and the liquid.
test("a tank that looks like a prop: no walls of its own, the plane and the XML stay, the prop gets the tank walls' collision (0x1034, no collisionHeight)", async () => {
  const { fitToPost } = await import("../src/lib/modObjects.mjs");
  const [o] = tank(), bounds = {min: [-9, 0, -9], max: [9, 1.2, 9]};
  const fit = fitToPost([o], o.id, {id: "a", x: 20, z: 10, y: 0, rot: 0, bounds});
  assert.deepEqual([fit[0].w, fit[0].d, fit[0].h, fit[0].look], [18, 18, 1.2, "a"]);
  assert.equal(fit[0].ix, undefined, "no load icon: that is the heap's");
  const wall = {shape: "box", name: "Wall", w: 4, h: 1.2, d: 0.5, color: "#336699"};
  const ps = [{id: "a", kind: "prop", name: "Ring", x: 20, z: 10, y: 0, rot: 0, data: {kind: "prop", parts: [wall]}}, {id: "b", kind: "prop", name: "Other", x: 40, z: 10, y: 0, rot: 0, data: {kind: "prop", parts: [wall]}}];
  const r = await makeModPackage({name: "Tank", posts: ps, objects: fit}), i3d = text(r.files.get("house.i3d")), xml = text(r.files.get("house.xml"));
  for (const n of ["tankVisuals", "tankWall1", "tankCollisions", "tankWallCollision1"]) assert.ok(!i3d.includes(`name="${n}"`), `no ${n}`);
  for (const n of ["tankStorage", "tankFillPlane"]) assert.ok(i3d.includes(`name="${n}"`), `has ${n}`);
  assert.match(xml, /<storage node="tankStorage" fillTypes="LIQUIDMANURE"/);
  const mine = text(r.files.get("posts/p1/prop.i3d")), other = text(r.files.get("posts/p2/prop.i3d"));
  assert.match(mine, /collisionFilterGroup="0x1034"/);
  assert.ok(!/collisionHeight/.test(mine));
  assert.match(other, /collisionFilterGroup="0x3e"/);
});

test("the object card offers the look for a tank too", async () => {
  const { readFileSync } = await import("node:fs");
  const page = readFileSync(new URL("../src/app/mods/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /object\.type === "heap" \|\| object\.type === "tank"/);
  assert.match(page, /t\("The built-in tank"\)/);
});
