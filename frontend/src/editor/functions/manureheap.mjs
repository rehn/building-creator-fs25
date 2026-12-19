// The manure heap as a game function (docs/PLAN_GODSELSTACK.md, docs/PLAN_FUNKTIONER.md step 4): a concrete bunker with three walls and no floor, open on the +z side of its box, as the game's own manureHeap (w across, d deep; the box turns with the
// object, like every object of a mod), where the player tips manure from a trailer (the tip area) and loads it with a loader (the loading trigger on the open side). The look is the bunker itself, drawn
// here; with a look (o.look: the id of a building or a prop of the mod, put there by the mod page's Fit to post button) the post is the look and has the walls' collision itself, so the bunker's floor, walls and
// wall collision are left out and only the tip floor and the triggers are written (docs/PLAN_GODSELSTACK.md).
// The nodes and the XML follow what the map app's own bunker (fs25map-creator internal/ownheap) took from the game's manureHeap template (data/placeables/brandless/manureHeap): <manureHeap> with a tip
// area and its activation trigger, a clear area, a loading station with one load trigger for MANURE, a LOADING hotspot, a load marker and an info trigger; trigger filters 0x20000000 with mask 0x40000000
// (loading) and 0x110000 (activation, info); wall collision 0x1034 / 0xfffffbff with the collisionHeight attribute; tipCollision 0x8 / 0x1. The nodes are named, so the XML names them
// (the i3dMappings are made from the names, not copied as index paths). NOT TRIED IN THE GAME: all of it. Chosen here, not read from the template: the open side, the sizes of the triggers, the AI
// node's turn, the capacity scale, and that the loading marker and hotspot are linked as the grain intake's are.
import { tg } from "../i3d.mjs";
import { objectOf, boxOf, iconOf } from "../objects.mjs";
import { GAME_TYPES } from "./gametypes.mjs";
import { WALL, APRON, TIP_BACK, TIP_SIDE, TIP_FRONT, ACTIVATION, partsOf } from "./heapparts.mjs";

const MARKER = "$data/shared/assets/marker/markerIconLoad.i3d";
const MARGIN = 0.2;
// No floor: the game's own bunker has none, and a slab over the ground hid the manure (it is laid from the ground up; a thin layer under a 2 cm slab does not show). The concrete is the game's (manureConcrete_mat of its manureHeap);
// like the straw bed it is a plain material with the same three maps, laid out every 4 m (a guess, not read from the game).
const FLAT = 0.016;
// The tip area is inset from the walls and the opening. 0.38 m all round worked in the game (Lars's hand-made i3d; 1.4-1.5 m worked too); Lars wanted the manure closer to the back wall and the sides, so 0.1 m there (2026-12-12, not tried).
// (TIP_BACK, TIP_SIDE, TIP_FRONT: heapparts.mjs, where the tip area object is put from them)
const CONCRETE = {name: "manureConcrete_mat", tile: 4, maps: [["Texture", "diffuse"], ["Normalmap", "normal"], ["Glossmap", "specular"]].map(([kind, k]) => [kind, `$data/placeables/brandless/manureHeap/manureConcrete_${k}.png`])};
/** The size the game's own bunker has (walls 0.6 m thick and 3.2 m high, as its collision: read from its manureHeap), and the capacity it has at that size (litres); a bigger or smaller volume has a capacity in proportion. */
export const STANDARD = {w: 9.6, d: 14.6, h: 3.2, capacity: 4000000};
/** The capacity of a heap (litres): the tip area object's `cap`, else in proportion to the bunker's volume (the heap object's box). */
export const capacityOf = (o, tip = null) => (tip && tip.cap > 0 ? Math.round(tip.cap) : Math.max(1000, Math.round(STANDARD.capacity * (o.w * o.d * o.h) / (STANDARD.w * STANDARD.d * STANDARD.h))));

const round = v => Math.round(v * 1000) / 1000;
const box = (x0, x1, y0, y1, z0, z1) => ({center: [round((x0 + x1) / 2), round((y0 + y1) / 2), round((z0 + z1) / 2)], size: [round(x1 - x0), round(y1 - y0), round(z1 - z0)]});
/**
 * A start node with a width node and a height node as children: a rectangle on the ground, laid out exactly as the game's own manureHeap lays out its tip area and clear area. The bunker is open on +z, as the
 * game's: the start is at the back wall's -x corner, the width runs along +x (across the back wall) and the height along +z (towards the opening); no rotation on any node, width x height positive. The game
 * tips along the line from the start along the width, so the line has to be along the back wall (Lars, 2026-12-10). NOT TRIED IN THE GAME.
 */
const rect = (name, x0, x1, y, z0, z1) => tg(`${name}Start`, [round(x0), round(y), round(z0)], [tg(`${name}Width`, [round(x1 - x0), 0, 0]), tg(`${name}Height`, [0, 0, round(z1 - z0)])]);

/** The ground the heap needs, turned with it: its box and the apron on the open side, as a rectangle round them. */
function groundOf(o) {
  const hw = o.w / 2, hd = o.d / 2, a = (o.turn || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const pts = [[-hw - MARGIN, -hd - MARGIN], [hw + MARGIN, -hd - MARGIN], [hw + MARGIN, hd + APRON + 0.5], [-hw - MARGIN, hd + APRON + 0.5]].map(([x, z]) => [o.x + x * c + z * s, o.z - x * s + z * c]);
  return {x0: Math.min(...pts.map(q => q[0])), x1: Math.max(...pts.map(q => q[0])), z0: Math.min(...pts.map(q => q[1])), z1: Math.max(...pts.map(q => q[1]))};
}

/** The bunker of a heap object, before it is turned, from its box (w across x, d deep along z, open on +z): the three walls (back, then the two sides) as boxes {center, size}, and the inside the manure lies in. The export and the 3D view both use it. */
export function bunkerOf(o) {
  const cx = o.x, cz = o.z, y0 = o.y || 0, hw = o.w / 2, hd = o.d / 2, h = o.h;
  const xi0 = cx - hw + WALL, xi1 = cx + hw - WALL, zi0 = cz - hd + WALL, ze = cz + hd;   // (the inside: from the back wall to the open side, between the side walls)
  return {
    walls: [box(cx - hw, cx + hw, y0, y0 + h, cz - hd, zi0), box(cx - hw, xi0, y0, y0 + h, zi0, ze), box(xi1, cx + hw, y0, y0 + h, zi0, ze)],
    inside: {x0: xi0, x1: xi1, z0: zi0, z1: ze, y0, h},
  };
}

/** The two trigger boxes a player works with, in the mod's frame before the heap's turn: where tipping is allowed (the activation trigger: the tip area grown) and where "start filling" is (the loading trigger). Of a heap object as its parts start. */
export function triggersOf(o) {
  const {tip, load} = partsOf(o);
  return {activation: activationOf(tip), loading: boxOf(load)};
}
/** The activation trigger of a tip area object: the area grown by the sides, the back and the opening, as high as the object. */
const activationOf = t => box(t.x - t.w / 2 - ACTIVATION.side, t.x + t.w / 2 + ACTIVATION.side, t.y || 0, (t.y || 0) + t.h, t.z - t.d / 2 - ACTIVATION.back, t.z + t.d / 2 + ACTIVATION.front);

/** Where a new heap goes: the game's size (9.6 across, 14.6 deep), with its tip area, its loading point (and the load icon on the open side, +z) and an info box inside and round it. */
export function heapDefaults() {
  const body = {type: "heap", x: 0, z: 0, w: STANDARD.w, d: STANDARD.d, h: STANDARD.h, ix: 0, iz: 0}, {tip, load, info} = partsOf(body);
  return [body, tip, load, info];
}

/** The nodes and the XML of the heap, when the mod has one (c: the export context): the bunker, the tip area, the loading point and the info box are objects of their own, each turned with its own box. */
export function heapScene(c) {
  const {p} = c, o = objectOf(p, "heap");
  if (!o) return {nodes: [], xml: "", areas: []};
  const parts = partsOf(o), tip = objectOf(p, "heaptip") || parts.tip, load = objectOf(p, "heapload") || parts.load, info = objectOf(p, "heapinfo");
  const cx = o.x, cz = o.z, y0 = o.y || 0, hw = o.w / 2, hd = o.d / 2, h = o.h;
  const {walls, inside: {z1: ze}} = bunkerOf(o);
  const [mx, my, mz] = iconOf(load);
  const own = !o.look;   // (the bunker is drawn here unless a post is its look)
  // The tip collision: a thin FLAT apron outside the open side (6 x 8.7 m, 0.2 m from the walls), as the game's own tipCollision. NO tipCollisionWall: the game's has a flat footprint with collisionHeight, but with it in
  // our heap the manure was pushed out to the back of the bunker (Lars tried it by hand in the game, 2026-12-12: taking it away made the manure lie inside).
  const flat = (x0, x1, z0, z1) => box(x0, x1, y0 - FLAT / 2, y0 + FLAT / 2, z0, z1);
  const apronW = Math.min(8.66, o.w - 2 * WALL), apron = flat(cx - apronW / 2, cx + apronW / 2, ze + 0.2, ze + 0.2 + Math.min(6, APRON - 0.2));
  const concrete = "#9a9a94";
  const wallAttrs = {static: true, collisionFilterGroup: "0x1034", collisionFilterMask: "0xfffffbff", userAttributes: [["collisionHeight", "float", String(h)]]};
  const tipAttrs = {static: true, collisionFilterGroup: "0x8", collisionFilterMask: "0x1"};
  const ty = tip.y || 0;
  const nodes = [tg("manureHeap", [0, 0, 0], [
    tg("heapBody", [0, 0, 0], [
      ...(own ? [tg("heapVisuals", [0, 0, 0], [...walls.map((b, i) => c.solid(`heapWall${i + 1}`, b, concrete, CONCRETE))])] : []),
      tg("heapCollisions", [0, 0, 0], [
        ...(own ? walls.map((b, i) => c.box(`heapWallCollision${i + 1}`, b, wallAttrs)) : []),
        c.box("tipCollision", apron, tipAttrs),
      ]),
      rect("heapClearArea", cx - hw - MARGIN, cx + hw + MARGIN, y0, cz - hd - MARGIN, ze + APRON),
    ]),
    // the tip area (the rectangle the manure is tipped on: its start at the back wall's -x corner, the width along +x and the height along +z) and the trigger a trailer tips from
    tg("heapTip", [0, 0, 0], [
      tg("tipArea", [0, 0, 0], [rect("tipArea", tip.x - tip.w / 2, tip.x + tip.w / 2, ty, tip.z - tip.d / 2, tip.z + tip.d / 2)]),
      c.box("activationTrigger", activationOf(tip), c.trigger("0x20000000", "0x110000")),
    ]),
    tg("heapLoad", [0, 0, 0], [
      c.box("heapLoadingTrigger", boxOf(load), c.trigger("0x20000000", "0x40000000")),
      tg("heapLoadingTriggerAINode", [load.x, load.y || 0, round(load.z + load.d / 2 + 0.55)], [], {rotation: [0, 180, 0]}),
      tg("heapLoadingTriggerMarker", [round(mx), round(my + 1), round(mz)]),
    ]),
    ...(info ? [c.box("heapInfoTrigger", boxOf(info), c.trigger("0x20000000", "0x110000"))] : []),
  ])];
  const xml = `
    <triggerMarkers>
        <triggerMarker node="heapLoadingTriggerMarker" filename="${MARKER}"/>
    </triggerMarkers>

    <hotspots>
        <hotspot type="LOADING" teleportNode="heapLoadingTriggerMarker"/>
    </hotspots>
${info ? `
    <infoTrigger triggerNode="heapInfoTrigger"/>
` : ""}
    <manureHeap node="manureHeap" capacity="${capacityOf(o, tip)}" isExtension="true" needsBarn="false">
        <area startNode="tipAreaStart" widthNode="tipAreaWidth" heightNode="tipAreaHeight" activationTriggerNode="activationTrigger"/>
        <clearArea startNode="heapClearAreaStart" widthNode="heapClearAreaWidth" heightNode="heapClearAreaHeight"/>
        <loadingStation storageRadius="10" supportsExtension="false">
            <loadTrigger triggerNode="heapLoadingTrigger" aiNode="heapLoadingTriggerAINode" fillTypes="MANURE" fillLitersPerSecond="2000"/>
        </loadingStation>
    </manureHeap>
`;
  return {nodes, xml, areas: [groundOf(o)]};
}

export default {parts: {heap: ["heapBody"], heaptip: ["heapTip"], heapload: ["heapLoad"], heapinfo: ["heapInfoTrigger"]}, has: p => !!objectOf(p, "heap"), scene: heapScene, defaults: heapDefaults,
  specializations: GAME_TYPES.manureHeap, fn: null, name: "ManureHeap",
  note: `Manure heap: use <placeable type="manureHeap" ...>, as the base game's manure heaps (data/placeables/brandless/manureHeap). Not tried in the game.`};
