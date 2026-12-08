// The vehicle workshop as a game function (docs/PLAN_FUNKTIONER.md): its nodes and placeable XML, where it goes to start with, and what the game needs to run it.
import { tg } from "../i3d.mjs";
import { objectOf, boxOf, iconOf } from "../objects.mjs";
import { GAME_TYPES } from "./gametypes.mjs";

/** Scene: the workshop's vehicle and player triggers and the wrench icon, when the building has a workshop object. */
function workshopScene(c) {
  const {p} = c, o = objectOf(p, "workshop");
  if (!o) return {nodes: [], xml: "", areas: []};
  const nodes = [tg("workShop", [0, 0, 0], [
    c.box("vehicleTrigger", boxOf(o), c.trigger("0x20000000", "0x10000")),
    c.box("playerTrigger", boxOf(o), c.trigger("0x20000000", "0x100000")),
    tg("markerWrench", (([x, y, z]) => [x, p.foundation + y, z])(iconOf(o))),
  ])];
  const xml = `
    <triggerMarkers>
        <triggerMarker node="markerWrench" filename="$data/shared/assets/marker/markerIconWrench.i3d"/>
    </triggerMarkers>

    <hotspots>
        <hotspot type="SHOP" linkNode="vehicleTrigger" teleportNode="playerTrigger"/>
    </hotspots>

    <workshop>
        <sellingPoint playerTriggerNode="playerTrigger" iconNode="markerWrench" sellTriggerNode="vehicleTrigger" ownWorkshop="true" mobileWorkshop="false"/>
    </workshop>
`;
  return {nodes, xml, areas: []};
}

/** Where a new vehicle workshop goes: a box over most of the floor, its wrench icon in the middle. */
function workshopDefaults(p) {
  const w = Math.max(2, Math.min(40, p.width - 1)), d = Math.max(2, Math.min(40, p.depth - 1));
  return [{type: "workshop", x: 0, z: 0, w, d, h: p.foundation + Math.min(4, Math.max(2.5, p.floorHeight)), ix: 0, iz: 0}];
}

export default {parts: {workshop: ["vehicleTrigger", "playerTrigger", "markerWrench"]}, has: p => !!objectOf(p, "workshop"), scene: workshopScene, defaults: workshopDefaults,
  specializations: GAME_TYPES.garageWorkshopSolarPanels, fn: "$l10n_function_workshop", name: "Workshop",
  note: `Vehicle workshop: use <placeable type="garageWorkshopSolarPanels" ...>, as in the base game's garages with a workshop.`};
