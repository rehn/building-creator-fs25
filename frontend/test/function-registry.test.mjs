// The registry of the mod's game functions (docs/PLAN_FUNKTIONER.md, step 1): what a function IS (id, name, category, object types, the game's placeable type) is written once, in
// editor/functions/index.mjs, and the lists the rest of the app uses are made from it. The export itself is unchanged by this: the other mod tests pin it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { FUNCTIONS, CATEGORIES } from "../src/editor/functions/index.mjs";
import { SHARED_GROUPS } from "../src/editor/objects.mjs";
import { SHARED } from "../src/editor/kinds/gameobjects.mjs";
import { GROUPS, PLACEABLE_TYPES } from "../src/lib/modObjects.mjs";

test("every function has an id, a name, a category from the list and the object types it owns, once each", () => {
  assert.deepEqual(FUNCTIONS.map(f => f.id), ["sleep", "workshop", "vehicleshop", "intake", "pump", "warehouse", "manureheap", "liquidmanure"]);
  assert.equal(new Set(FUNCTIONS.map(f => f.id)).size, FUNCTIONS.length);
  const types = FUNCTIONS.flatMap(f => f.types);
  assert.equal(new Set(types).size, types.length, "an object type belongs to one function");
  for (const f of FUNCTIONS) {
    assert.ok(f.name && f.placeableName && f.types.length, f.id);
    assert.ok(CATEGORIES.some(c => c.id === f.category), `${f.id}: category ${f.category}`);
  }
});

test("the lists the app uses are made from the registry: the groups of object types, the shared exports, the group list and the types of placeable", () => {
  assert.deepEqual(SHARED_GROUPS, Object.fromEntries(FUNCTIONS.map(f => [f.id, f.types])));
  assert.deepEqual(Object.keys(SHARED), FUNCTIONS.map(f => f.id));
  for (const f of FUNCTIONS) {
    assert.deepEqual(SHARED[f.id].types, f.types, f.id);
    assert.equal(SHARED[f.id].gameType, f.gameType, f.id);
    assert.deepEqual(GROUPS.find(g => g.id === f.id), {id: f.id, name: f.name, types: f.types, category: f.category}, f.id);
    assert.deepEqual(PLACEABLE_TYPES.find(t => t.id === f.id), {id: f.id, group: f.id, gameType: f.gameType, name: f.placeableName}, f.id);
  }
});

test("the types of placeable keep their order: the decoration, the game's own types, the one the mod defines, the animals", () => {
  assert.deepEqual(PLACEABLE_TYPES.map(t => t.id), ["decoration", "sleep", "workshop", "intake", "pump", "warehouse", "manureheap", "liquidmanure", "vehicleshop", "hens", "cows", "sheep"]);
});

// Step 2: how a function is exported lives in a module of its own (editor/functions/<id>.mjs), and kinds/gameobjects.mjs SHARED is the registry's data and those modules put together.
import { EXPORTS } from "../src/editor/functions/exports.mjs";

test("every function has an export module with its scene, its starting objects, what says a building has it and what the game needs", () => {
  assert.deepEqual(Object.keys(EXPORTS), FUNCTIONS.map(f => f.id));
  for (const f of FUNCTIONS) {
    const e = EXPORTS[f.id];
    assert.equal(typeof e.scene, "function", f.id);
    assert.equal(typeof e.defaults, "function", f.id);
    assert.equal(typeof e.has, "function", f.id);
    assert.ok(e.parts && Array.isArray(e.specializations) && e.specializations.length && typeof e.name === "string" && e.name && typeof e.note === "string" && e.note, f.id);
    assert.ok(e.fn === null || typeof e.fn === "string", f.id);
  }
});

test("SHARED is the registry's data and the export modules put together, nothing else", () => {
  for (const f of FUNCTIONS) {
    const {types, gameType, ...rest} = SHARED[f.id];
    assert.deepEqual(types, f.types);
    assert.equal(gameType, f.gameType);
    assert.deepEqual(rest, EXPORTS[f.id], f.id);
  }
});
