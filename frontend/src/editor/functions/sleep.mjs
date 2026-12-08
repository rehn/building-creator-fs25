// The sleep point as a game function (docs/PLAN_FUNKTIONER.md): its nodes and placeable XML, where it goes to start with, and what the game needs to run it (functions/exports.mjs puts it with the
// registry's data into kinds/gameobjects.mjs SHARED). parts: for each object type the nodes of its box (by name) that turn with it (turnNodes): the sleep point's spawn point and camera come from the building, so they stay.
import { tg, camera } from "../i3d.mjs";
import { wallsOf, openingSpan } from "../layout.mjs";
import { placeOnWall } from "../places.mjs";
import { objectOf, boxFrom } from "../objects.mjs";
import { GAME_TYPES } from "./gametypes.mjs";

/** Scene nodes and placeable XML for the sleep point (an object outside or the sleep point piece inside). c: {p, geo, box, trigger, sleepPoint}. */
function sleepScene(c) {
  const {p, geo} = c;
  const sp = c.sleepPoint(geo, p);
  if (!sp) return {nodes: [], xml: "", areas: []};
  const nodes = [tg("farmhouseFeatures", [0, 0, 0], [
    c.box("sleepingTrigger", sp.trigger, c.trigger("0x20000000", "0x100000")),
    tg("sleepTriggerMarker", sp.marker),
    tg("spawnPoint", sp.spawn.pos, [], {rotation: sp.spawn.rot}),
    camera("sleepCamera", {translation: sp.camera.pos, rotation: sp.camera.rot, fov: "54.4322", nearClip: "0.1", farClip: "560"}),
  ])];
  const xml = `
    <hotspots>
        <hotspot type="FARM" linkNode="0>" teleportNode="spawnPoint"/>
    </hotspots>

    <triggerMarkers>
        <triggerMarker node="sleepTriggerMarker" filename="$data/shared/assets/marker/markerIconSleep.i3d"/>
    </triggerMarkers>

    <farmhouse spawnNode="spawnPoint">
        <sleeping triggerNode="sleepingTrigger" cameraNode="sleepCamera"/>
    </farmhouse>
`;
  return {nodes, xml, areas: []};
}

/** Where the sleep point goes to start with: in front of the first door (the window list's first), 1.8 m square, 2.2 m high above the floor. */
function sleepDefaults(p) {
  if (p.sleepPoint === false) return [];
  const walls = wallsOf(p), doors = (p.windows || []).filter(w => w.type === "door" && w.floor === 0 && walls[w.wall]).sort((a, b) => a.id - b.id);
  const pl = placeOnWall(walls, doors.length ? doors[0].wall : "front", (w, key) => {
    const d = doors.find(x => x.wall === key), s = d ? openingSpan(d, w.L).reduce((u, v) => (u + v) / 2) : w.L / 2;
    return {s, d: 0.9, along: 1.8, out: 1.8, h: p.foundation + 2.2, icon: [s, 0.9]};
  });
  return [boxFrom("sleep", pl.box, pl.icon)];
}

export default {parts: {sleep: ["sleepingTrigger", "sleepTriggerMarker"]}, has: p => !!objectOf(p, "sleep") || (p.items || []).some(it => it.type === "sleeppoint"), scene: sleepScene, defaults: sleepDefaults,
  specializations: GAME_TYPES.farmhouse, fn: "$l10n_function_farmHouse", name: "SleepPoint",
  note: `Sleep point: use <placeable type="farmhouse" ...> so the player can sleep here, as in the base game's farmhouses.`};
