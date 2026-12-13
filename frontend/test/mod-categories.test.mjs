// The game objects a mod can still add are sorted into categories on the mod page (docs/PLAN_FUNKTIONER.md, step 3): the registry says which category each function is in, and the animals' yards are Animals.
// Only categories with something to add are listed, in the registry's order (DESIGN.md 4.3: secondary tabs with counts; a row with one choice is not shown).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CATEGORIES } from "../src/editor/functions/index.mjs";
import { GROUPS, groupsByCategory, addGroup, settingsFor } from "../src/lib/modObjects.mjs";
import sv from "../src/i18n/locales/sv.json" with { type: "json" };

const p = settingsFor({width: 14, depth: 8, foundation: 0.3});

test("every category has a name, every group is in one of them, and the animals' yards are Animals", () => {
  assert.deepEqual(CATEGORIES.map(c => c.id), ["animals", "trade", "production", "services", "storage"]);
  assert.ok(CATEGORIES.every(c => c.name));
  for (const g of GROUPS) assert.ok(CATEGORIES.some(c => c.id === g.category), `${g.id}: ${g.category}`);
  assert.deepEqual(GROUPS.filter(g => g.category === "animals").map(g => g.id), ["hens", "cows", "sheep"]);
  assert.deepEqual(GROUPS.filter(g => g.category === "services").map(g => g.id), ["sleep", "workshop", "vehicleshop"]);
  assert.deepEqual(GROUPS.filter(g => g.category === "trade").map(g => g.id), ["intake", "pump", "warehouse"]);
});

test("a mod with nothing offers every group, sorted: only the categories with something in them, in order", () => {
  const cats = groupsByCategory([], "hens");
  assert.deepEqual(cats.map(c => c.id), ["animals", "trade", "services", "storage"]);
  assert.deepEqual(cats.map(c => c.name), ["Animals", "Buy and sell", "Services", "Storage"]);
  assert.deepEqual(cats.map(c => c.groups.map(g => g.id)), [["hens", "cows", "sheep"], ["intake", "pump", "warehouse"], ["sleep", "workshop", "vehicleshop"], ["manureheap", "liquidmanure"]]);
  assert.deepEqual(cats.map(c => c.optional), [[], [], [], []]);
});

test("what the mod has is not offered, a category with nothing left goes away, and a yard's optional objects are in Animals", () => {
  const sleep = addGroup([], "sleep", p, [0, 0]);
  assert.deepEqual(groupsByCategory(sleep, "hens").find(c => c.id === "services").groups.map(g => g.id), ["workshop", "vehicleshop"]);
  const all = ["sleep", "workshop", "vehicleshop"].reduce((o, g) => addGroup(o, g, p, [0, 0]), []);
  assert.ok(!groupsByCategory(all, "hens").some(c => c.id === "services"));
  // (a mod has one kind of animals: with a cow yard no yard is offered, only the optional straw area)
  const cows = groupsByCategory(addGroup([], "cows", p, [0, 0], {wall: "back"}), "cows").find(c => c.id === "animals");
  assert.deepEqual(cows.groups, []);
  assert.deepEqual(cows.optional, ["straw"]);
});

test("the page sorts the objects it offers by category, in tabs with counts, and the names are translated", () => {
  const page = readFileSync(new URL("../src/app/mods/[id]/page.tsx", import.meta.url), "utf8");
  assert.match(page, /groupsByCategory\(/);
  assert.match(page, /aria-label=\{t\("Categories"\)\}/);
  for (const c of CATEGORIES) assert.ok(c.name in sv, `sv.json: ${c.name}`);
  assert.ok("Categories" in sv);
});
