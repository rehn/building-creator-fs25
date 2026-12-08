// The grain intake as a game function (docs/PLAN_FUNKTIONER.md): the game's unload station and the selling station that buys the grain tipped in it (scene and defaults: kinds/grainintake.mjs);
// the game's own type for it is sellingStation.
import { objectOf } from "../objects.mjs";
import { intakeScene, intakeDefaults } from "../kinds/grainintake.mjs";
import { GAME_TYPES } from "./gametypes.mjs";

export default {parts: {intake: ["unloadStationTrailer"]}, has: p => !!objectOf(p, "intake"), scene: intakeScene, defaults: intakeDefaults,
  specializations: GAME_TYPES.sellingStation, fn: null, name: "Intake",
  note: `Grain intake: use <placeable type="sellingStation" ...> with canBeSold and showInStore false for a map to place, as the base game's selling points (mapUS/sellingPoints).`};
