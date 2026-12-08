// The fuel area as a game function (docs/PLAN_FUNKTIONER.md): the game's own gas station is a buyingStation (scene and defaults: kinds/fuelpump.mjs).
import { objectOf } from "../objects.mjs";
import { pumpScene, pumpDefaults } from "../kinds/fuelpump.mjs";
import { GAME_TYPES } from "./gametypes.mjs";

export default {parts: {pump: ["gasStationTrigger", "mapPosition"]}, has: p => !!objectOf(p, "pump"), scene: pumpScene, defaults: pumpDefaults,
  specializations: GAME_TYPES.buyingStation, fn: null, name: "FuelPump",
  note: `Fuel area: use <placeable type="buyingStation" ...> with canBeSold and showInStore false for a map to place, as the base game's gasStation (mapUS/sellingPoints).`};
