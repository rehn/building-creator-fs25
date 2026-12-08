// The pallet shop as a game function (docs/PLAN_FUNKTIONER.md): the game's warehouse is a selling station with a pallet buying station (scene and defaults: kinds/palletshop.mjs).
import { objectOf } from "../objects.mjs";
import { palletScene, palletDefaults } from "../kinds/palletshop.mjs";
import { GAME_TYPES } from "./gametypes.mjs";

export default {parts: {palletcounter: ["palletBuyingActivationTrigger", "palletBuyingActivationTriggerMarker"], palletspawn: ["palletSpawner"], unload: ["unloadTrigger", "unloadTriggerMarker", "unloadTriggerAINode", "palletTrigger"]},
  has: p => !!objectOf(p, "palletcounter") && !!objectOf(p, "palletspawn") && !!objectOf(p, "unload"), scene: palletScene, defaults: palletDefaults,
  specializations: GAME_TYPES.warehouse, fn: null, name: "PalletShop",
  note: `Pallet shop: use <placeable type="warehouse" ...>: a selling station with a pallet buying station, as the base game's warehouses (mapEU/warehouseEU, mapAS/warehouseAS).`};
