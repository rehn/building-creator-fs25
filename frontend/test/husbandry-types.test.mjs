// The catalogue of the game's husbandry placeable types: what each has, read from the game's dataS/placeableTypes.xml (Lars uploaded the xmlDoku folder, 2026-12-07).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { HUSBANDRY_TYPES, SPECIALIZATIONS, specializationsOf, typeInfo, typesFor, typeSupports } from "../src/editor/mod/husbandryTypes.mjs";
import { COW_PLACEABLE, SHEEP_PLACEABLE, HEN_PLACEABLE } from "../src/editor/mod/yard.mjs";

test("every husbandry type of the game is there, for the five animals", () => {
  assert.deepEqual(Object.keys(HUSBANDRY_TYPES).sort(), [
    "chickenHusbandry", "chickenHusbandryPasture", "cowHusbandry", "cowHusbandryBarn", "cowHusbandryBarnMilk", "cowHusbandryBarnMilkFeedingRobot", "cowHusbandryPasture", "cowHusbandryPastureStraw",
    "horseHusbandry", "horseHusbandryPasture", "pigHusbandry", "pigHusbandryPasture", "sheepHusbandry"]);
  assert.deepEqual([...new Set(Object.values(HUSBANDRY_TYPES).map(t => t.animal))].sort(), ["chicken", "cow", "horse", "pig", "sheep"]);
});

test("a type has what its parents have: the base husbandry's parts, and for the aliases what the type they extend has", () => {
  const base = ["husbandry", "husbandryAnimals", "husbandryFood", "husbandryFence", "infoTrigger", "solarPanels", "incomePerHour"];
  for (const name of Object.keys(HUSBANDRY_TYPES)) for (const s of base) assert.ok(specializationsOf(name).includes(s), `${name} has ${s}`);
  assert.deepEqual(specializationsOf("cowHusbandry").sort(), specializationsOf("cowHusbandryBarnMilk").sort());
  assert.ok(specializationsOf("cowHusbandryBarnMilkFeedingRobot").includes("husbandryFeedingRobot") && specializationsOf("cowHusbandryBarnMilkFeedingRobot").includes("husbandryMilk"));
  assert.equal(specializationsOf("nope").length, 0, "an unknown type has nothing");
});

test("what each type can do, as in the game's table", () => {
  const has = (t, s) => specializationsOf(t).includes(s);
  assert.ok(!has("cowHusbandryPasture", "husbandryStraw") && has("cowHusbandryPastureStraw", "husbandryStraw") && !has("cowHusbandryPastureStraw", "husbandryLiquidManure"));
  assert.ok(has("cowHusbandryBarn", "husbandryStraw") && has("cowHusbandryBarn", "husbandryLiquidManure") && !has("cowHusbandryBarn", "husbandryMilk"));
  assert.ok(has("cowHusbandryBarnMilk", "husbandryMilk"));
  assert.ok(has("sheepHusbandry", "husbandryPallets") && !has("sheepHusbandry", "husbandryStraw"));
  assert.ok(has("pigHusbandry", "husbandryStraw") && has("pigHusbandry", "husbandryLiquidManure") && !has("pigHusbandryPasture", "husbandryStraw"));
  assert.ok(has("horseHusbandry", "husbandryStraw") && !has("horseHusbandryPasture", "husbandryStraw"));
  assert.ok(has("chickenHusbandry", "husbandryPallets") && !has("chickenHusbandry", "husbandryMeadow") && has("chickenHusbandryPasture", "husbandryMeadow") && !has("chickenHusbandry", "husbandryWater"));
});

test("typeInfo gives the functions, with a name each, and the objects of the app that the type reads", () => {
  const i = typeInfo("cowHusbandryBarn");
  assert.equal(i.animal, "cow"); assert.equal(i.parent, "baseHusbandry");
  const labels = i.functions.map(f => f.label);
  assert.ok(labels.includes("Straw bedding") && labels.includes("Liquid manure") && labels.includes("Water") && !labels.includes("Milk"), labels.join(", "));
  assert.ok(i.functions.every(f => f.label && f.spec in SPECIALIZATIONS), "every function has a label and is a known specialization");
  assert.ok(i.objects.includes("straw") && i.objects.includes("food") && i.objects.includes("loading"));
  assert.ok(!typeInfo("cowHusbandryPasture").objects.includes("straw"), "the pen's type does not read a straw area");
  assert.ok(typeInfo("chickenHusbandry").objects.includes("pallets") && !typeInfo("cowHusbandryBarn").objects.includes("pallets"));
  assert.equal(typeInfo("nope"), null);
});

test("typesFor lists a type of an animal, and typeSupports answers for one object", () => {
  assert.deepEqual(typesFor("cow").map(t => t.name).sort(), ["cowHusbandry", "cowHusbandryBarn", "cowHusbandryBarnMilk", "cowHusbandryBarnMilkFeedingRobot", "cowHusbandryPasture", "cowHusbandryPastureStraw"]);
  assert.equal(typeSupports("cowHusbandryBarn", "straw"), true);
  assert.equal(typeSupports("cowHusbandryPasture", "straw"), false);
  assert.equal(typeSupports("cowHusbandryPasture", "sleep"), null, "an object that has nothing to do with a husbandry: no answer");
});

test("the types the app writes today are in the catalogue and support their own objects", () => {
  for (const p of [COW_PLACEABLE, SHEEP_PLACEABLE, HEN_PLACEABLE]) assert.ok(HUSBANDRY_TYPES[p.type], p.type);
  assert.equal(typeSupports(HEN_PLACEABLE.type, "pallets"), true);
});

test("it agrees with the game's own placeableTypes.xml when that file is at hand", { skip: !existsSync(new URL("../../.uploaded/xmlDoku/placeableTypes.xml", import.meta.url)) }, () => {
  const xml = readFileSync(new URL("../../.uploaded/xmlDoku/placeableTypes.xml", import.meta.url), "utf8");
  const game = {};
  for (const m of xml.matchAll(/<type name="(\w+)" parent="(\w+)"\s*(?:\/>|>([\s\S]*?)<\/type>)/g)) game[m[1]] = {parent: m[2], own: [...(m[3] || "").matchAll(/specialization name="(\w+)"/g)].map(s => s[1])};
  const husbandry = Object.keys(game).filter(n => /^(cow|sheep|pig|horse|chicken)Husbandry/.test(n));
  assert.deepEqual(husbandry.sort(), Object.keys(HUSBANDRY_TYPES).sort());
  for (const n of husbandry) { assert.equal(HUSBANDRY_TYPES[n].parent, game[n].parent, n + " parent"); assert.deepEqual([...HUSBANDRY_TYPES[n].own].sort(), game[n].own.sort(), n + " own"); }
});

// ---- the type card of the mod page ----
import { objectProblemsOf, usableTypes, autoType } from "../src/editor/mod/husbandryTypes.mjs";
import { makeModPackage } from "../src/editor/modExport.mjs";
import { addGroup, settingsFor } from "../src/lib/modObjects.mjs";

const text = bytes => (typeof bytes === "string" ? bytes : Buffer.from(bytes).toString("latin1"));
const posts = [{id: "a", kind: "building", name: "Ladugården", x: 20, z: 10, y: 0, rot: 0, data: {kind: "shed", width: 14, depth: 8, foundation: 0.3, doorStyle: "hole"}}];
const yard = group => addGroup([], group, settingsFor({width: 14, depth: 8, foundation: 0.3}), [20, 10]);
const typeOf = async (objects, extra = {}) => { const r = await makeModPackage({name: "Kogården", posts, objects, animal: "cows", cows: 12, ...extra}); return text(r.files.get("house.xml")).match(/<placeable type="([^"]+)"/)[1]; };

test("a type the app writes all the parts of can be chosen; milk and the feeding robot need XML the app does not write", () => {
  assert.equal(typeInfo("cowHusbandryBarn").writable, true);
  assert.equal(typeInfo("cowHusbandryBarnMilk").writable, false);
  assert.equal(typeInfo("cowHusbandryBarnMilkFeedingRobot").writable, false);
  assert.deepEqual(usableTypes("cows").map(t => t.name), ["cowHusbandryPasture", "cowHusbandryPastureStraw", "cowHusbandryBarn"]);
  assert.deepEqual(usableTypes("sheep").map(t => t.name), ["sheepHusbandry"]);
  assert.deepEqual(usableTypes("hens").map(t => t.name), ["chickenHusbandry", "chickenHusbandryPasture"]);
  assert.deepEqual(usableTypes("nope"), []);
});

test("an object the chosen type does not read is named", () => {
  const objs = [{type: "straw"}, {type: "food"}, {type: "sleep"}];
  assert.deepEqual(objectProblemsOf("cowHusbandryPasture", objs), ["straw"]);
  assert.deepEqual(objectProblemsOf("cowHusbandryBarn", objs), []);
  assert.deepEqual(objectProblemsOf("nope", objs), []);
});

test("the mod's own choice of type is what the placeable is, and nothing chosen leaves it as it was", async () => {
  assert.equal(await typeOf(yard("cows")), "cowHusbandryPasture");
  assert.equal(await typeOf(yard("cows"), {husbandryType: ""}), "cowHusbandryPasture");
  assert.equal(await typeOf(yard("cows"), {husbandryType: "cowHusbandryBarn"}), "cowHusbandryBarn");
  const withStraw = [...yard("cows"), {id: 99, type: "straw", x: 20, z: 10, w: 8, d: 4, h: 0.3}];
  assert.equal(await typeOf(withStraw), "cowHusbandryBarn", "automatic: the straw area makes it the barn");
  assert.equal(await typeOf(withStraw, {husbandryType: "cowHusbandryPastureStraw"}), "cowHusbandryPastureStraw");
  assert.equal(await typeOf(yard("cows"), {husbandryType: "sheepHusbandry"}), "cowHusbandryPasture", "a type of another animal is not used");
  assert.equal(await typeOf(yard("cows"), {husbandryType: "cowHusbandryBarnMilk"}), "cowHusbandryPasture", "nor one that needs what the app does not write");
});

test("autoType is what the export writes when nothing is chosen", async () => {
  const straw = [...yard("cows"), {id: 99, type: "straw", x: 20, z: 10, w: 8, d: 4, h: 0.3}];
  assert.equal(autoType("cows", yard("cows")), await typeOf(yard("cows")));
  assert.equal(autoType("cows", straw), await typeOf(straw));
  assert.equal(autoType("sheep", yard("sheep")), await typeOf(yard("sheep"), {animal: "sheep"}));
  assert.equal(autoType("hens", yard("hens")), await typeOf(yard("hens"), {animal: "hens"}));
});
