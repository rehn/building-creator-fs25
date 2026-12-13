// How each shared function is exported, one module per function (docs/PLAN_FUNKTIONER.md, step 2), in the order of the registry (functions/index.mjs). kinds/gameobjects.mjs SHARED is the registry's data
// (types, gameType) and these put together. A module is {parts (the nodes of each object type's box that turn with it), has(p), scene(c), defaults(p), specializations (what the game's type has not
// already), fn (the shop function text, or null), name (in the name of the mod's own type), note}. They import objects.mjs and the writers, never the registry's lists, so there is no cycle with objects.mjs.
import sleep from "./sleep.mjs";
import workshop from "./workshop.mjs";
import vehicleshop from "./vehicleshop.mjs";
import intake from "./intake.mjs";
import pump from "./pump.mjs";
import warehouse from "./warehouse.mjs";
import manureheap from "./manureheap.mjs";
import liquidmanure from "./liquidmanure.mjs";

export const EXPORTS = {sleep, workshop, vehicleshop, intake, pump, warehouse, manureheap, liquidmanure};
