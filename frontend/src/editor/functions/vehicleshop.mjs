// The vehicle shop as a game function (docs/PLAN_FUNKTIONER.md): a shop counter and a delivery place, the player buys vehicles (its scene and defaults are kinds/vehicleshop.mjs, which the dealership uses too);
// the game has no type for it, so the mod defines one.
import { objectOf } from "../objects.mjs";
import { shopScene, shopDefaults } from "../kinds/vehicleshop.mjs";

export default {parts: {counter: ["shopTrigger", "markerShop"], spawn: ["vehicleSpawnStart01"]}, has: p => !!objectOf(p, "counter") && !!objectOf(p, "spawn"), scene: shopScene, defaults: shopDefaults,
  specializations: ["vehicleBuyingStation"], fn: null, name: "VehicleShop",
  note: `Vehicle shop: add the placeable type to your modDesc.xml (<placeableTypes>, parent simplePlaceable, specialization vehicleBuyingStation).`};
