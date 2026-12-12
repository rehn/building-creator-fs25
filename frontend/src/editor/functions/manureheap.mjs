// The manure heap as a game function (docs/PLAN_GODSELSTACK.md, docs/PLAN_FUNKTIONER.md step 4): a concrete bunker with a floor and three walls, open on the +x side of its box (the box turns with the
// object, like every object of a mod), where the player tips manure from a trailer (the tip area) and loads it with a loader (the loading trigger on the open side). The look is the bunker itself, drawn
// here; with a look (o.look: the id of a building or a prop of the mod, put there by the mod page's Fit to post button) the post is the look and has the walls' collision itself, so the bunker's floor, walls and
// wall collision are left out and only the tip floor and the triggers are written (docs/PLAN_GODSELSTACK.md).
// The nodes and the XML follow what the map app's own bunker (fs25map-creator internal/ownheap) took from the game's manureHeap template (data/placeables/brandless/manureHeap): <manureHeap> with a tip
// area and its activation trigger, a clear area, a loading station with one load trigger for MANURE, a LOADING hotspot, a load marker and an info trigger; trigger filters 0x20000000 with mask 0x40000000
// (loading) and 0x110000 (activation, info); wall collision 0x1034 / 0xfffffbff with the collisionHeight attribute; tipCollision and tipCollisionWall 0x8 / 0x1. The nodes are named, so the XML names them
// (the i3dMappings are made from the names, not copied as index paths). NOT TRIED IN THE GAME: all of it. Chosen here, not read from the template: the open side, the sizes of the triggers, the AI
// node's turn, the capacity scale, and that the loading marker and hotspot are linked as the grain intake's are.
import { tg } from "../i3d.mjs";
import { objectOf, boxOf, iconOf } from "../objects.mjs";
import { GAME_TYPES } from "./gametypes.mjs";

const MARKER = "$data/shared/assets/marker/markerIconLoad.i3d";
const WALL = 0.6, APRON = 5, MARGIN = 0.2;
// No floor: the game's own bunker has none, and a slab over the ground hid the manure (it is laid from the ground up; a thin layer under a 2 cm slab does not show). The concrete is the game's (manureConcrete_mat of its manureHeap);
// like the straw bed it is a plain material with the same three maps, laid out every 4 m (a guess, not read from the game).
const FLAT = 0.016;
const CONCRETE = {name: "manureConcrete_mat", tile: 4, maps: [["Texture", "diffuse"], ["Normalmap", "normal"], ["Glossmap", "specular"]].map(([kind, k]) => [kind, `$data/placeables/brandless/manureHeap/manureConcrete_${k}.png`])};
/** The size the game's own bunker has (walls 0.6 m thick and 3.2 m high, as its collision: read from its manureHeap), and the capacity it has at that size (litres); a bigger or smaller volume has a capacity in proportion. */
export const STANDARD = {w: 9.6, d: 14.6, h: 3.2, capacity: 4000000};
export const capacityOf = o => Math.max(1000, Math.round(STANDARD.capacity * (o.w * o.d * o.h) / (STANDARD.w * STANDARD.d * STANDARD.h)));

const round = v => Math.round(v * 1000) / 1000;
const box = (x0, x1, y0, y1, z0, z1) => ({center: [round((x0 + x1) / 2), round((y0 + y1) / 2), round((z0 + z1) / 2)], size: [round(x1 - x0), round(y1 - y0), round(z1 - z0)]});
/**
 * A start node with a width node and a height node as children: a rectangle on the ground, laid out as the game's own manureHeap lays out its tip area and clear area, turned to our open side.
 * The game's bunker is open on +z: tipAreaStart at the back wall's corner (-4.25, -6.73), tipAreaWidth along +x (across the back wall), tipAreaHeight along +z (towards the opening), width x height positive.
 * Ours is open on +x, so the template is turned by (x, z) -> (z, -x): the start is at the back wall's +z corner, the width runs along -z (across the back wall) and the height along +x (towards the opening),
 * the same winding. The start node is turned 90 degrees about y (rotation 0 90 0), so that its OWN axes are the template's: local x along the width (world -z) and local z along the height (world +x), and the width
 * and height nodes are children at (w, 0, 0) and (0, 0, h) as in the template; the world positions are the same as without the turn (Lars: "x should point to the back corner on the other side", 2026-12-12). The game seems to tip along the line from the start along the width (the manure came out in heaps along the edges, outside the walls, with the line along a side wall or with the other
 * winding; Lars, 2026-12-10), so the line has to be along the back wall, as in the template. NOT TRIED IN THE GAME.
 */
const rect = (name, x0, x1, y, z0, z1) => tg(`${name}Start`, [round(x0), round(y), round(z1)], [tg(`${name}Width`, [round(z1 - z0), 0, 0]), tg(`${name}Height`, [0, 0, round(x1 - x0)])], {rotation: [0, 90, 0]});

/** The ground the heap needs, turned with it: its box and the apron on the loading side, as a rectangle round them. */
function groundOf(o) {
  const hw = o.w / 2, hd = o.d / 2, a = (o.turn || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const pts = [[-hw - MARGIN, -hd - MARGIN], [hw + APRON + 0.5, -hd - MARGIN], [hw + APRON + 0.5, hd + MARGIN], [-hw - MARGIN, hd + MARGIN]].map(([x, z]) => [o.x + x * c + z * s, o.z - x * s + z * c]);
  return {x0: Math.min(...pts.map(q => q[0])), x1: Math.max(...pts.map(q => q[0])), z0: Math.min(...pts.map(q => q[1])), z1: Math.max(...pts.map(q => q[1]))};
}

/** The bunker of a heap object, before it is turned, from its box: the floor and the three walls (back, then the two sides) as boxes {center, size}, and the inside the manure lies in. The export and the 3D view both use it. */
export function bunkerOf(o) {
  const cx = o.x, cz = o.z, y0 = o.y || 0, hw = o.w / 2, hd = o.d / 2, h = o.h;
  const xi = cx - hw + WALL, xe = cx + hw, zi0 = cz - hd + WALL, zi1 = cz + hd - WALL;   // (the inside: from the back wall to the open side, between the side walls)
  return {
    walls: [box(cx - hw, xi, y0, y0 + h, cz - hd, cz + hd), box(xi, xe, y0, y0 + h, cz - hd, zi0), box(xi, xe, y0, y0 + h, zi1, cz + hd)],
    inside: {x0: xi, x1: xe, z0: zi0, z1: zi1, y0, h},
  };
}

/** The two trigger boxes a player works with, in the mod's frame before the heap's turn: where tipping is allowed (the activation trigger) and where "start filling" is (the loading trigger). The export and the mod view both use these. */
export function triggersOf(o) {
  const cx = o.x, cz = o.z, y0 = o.y || 0, hw = o.w / 2, {inside: {x0: xi, x1: xe, z0: zi0, z1: zi1}} = bunkerOf(o);
  return {
    activation: box(xi - 0.3, xe + 3.1, y0, y0 + 6, zi0 - 0.3, zi1 + 0.3),
    loading: {center: [round(cx + hw + 4.9 / 2 - 1), round(y0 + 2.2), cz], size: [4.9, 4.4, round(Math.min(7, o.d - 2 * WALL))]},
  };
}

/** Where a new heap goes: the map app's size, its load icon on the open side. */
export function heapDefaults() {
  return [{type: "heap", x: 0, z: 0, w: STANDARD.w, d: STANDARD.d, h: STANDARD.h, ix: STANDARD.w / 2 + 2, iz: 0}];
}

/** The nodes and the XML of the heap, when the mod has one (c: the export context). */
export function heapScene(c) {
  const {p} = c, o = objectOf(p, "heap");
  if (!o) return {nodes: [], xml: "", areas: []};
  const cx = o.x, cz = o.z, y0 = o.y || 0, hw = o.w / 2, hd = o.d / 2, h = o.h;
  const {walls, inside: {x0: xi, x1: xe, z0: zi0, z1: zi1}} = bunkerOf(o);
  const [mx, my, mz] = iconOf(o), triggers = triggersOf(o);
  const own = !o.look;   // (the bunker is drawn here unless a post is its look)
  // The game's own tip collisions (read from its manureHeap, and the map app's bunker copies them): both are thin FLAT surfaces at the ground, 1.6 cm thick: tipCollisionWall is the floor over the whole footprint
  // (walls and all) and tipCollision a floor on the apron outside the open side (6 x 8.7 m, 0.2 m from the walls); not wall boxes, and not the floor inside. The same whatever the look.
  const flat = (x0, x1, z0, z1) => box(x0, x1, y0 - FLAT / 2, y0 + FLAT / 2, z0, z1);
  const footprint = flat(cx - hw, xe, cz - hd, cz + hd), apronW = Math.min(8.66, o.d - 2 * WALL), apron = flat(xe + 0.2, xe + 0.2 + Math.min(6, APRON - 0.2), cz - apronW / 2, cz + apronW / 2);
  const concrete = "#9a9a94";
  const wallAttrs = {static: true, collisionFilterGroup: "0x1034", collisionFilterMask: "0xfffffbff", userAttributes: [["collisionHeight", "float", String(h)]]};
  const tipAttrs = {static: true, collisionFilterGroup: "0x8", collisionFilterMask: "0x1"};
  const nodes = [tg("manureHeap", [0, 0, 0], [
    ...(own ? [tg("heapVisuals", [0, 0, 0], [...walls.map((b, i) => c.solid(`heapWall${i + 1}`, b, concrete, CONCRETE))])] : []),
    tg("heapCollisions", [0, 0, 0], [
      ...(own ? walls.map((b, i) => c.box(`heapWallCollision${i + 1}`, b, wallAttrs)) : []),
      c.box("tipCollision", apron, tipAttrs),
      c.box("tipCollisionWall", footprint, {...tipAttrs, userAttributes: [["collisionHeight", "float", String(h)]]}),   // (as the game's: the flat footprint is given the walls' height, which is what holds the manure in)
    ]),
    tg("tipArea", [0, 0, 0], [rect("tipArea", xi - 0.03, xe - 0.4, y0, zi0 - 0.03, zi1 + 0.03)]),
    c.box("activationTrigger", triggers.activation, c.trigger("0x20000000", "0x110000")),
    rect("heapClearArea", cx - hw - MARGIN, xe + APRON, y0, cz - hd - MARGIN, cz + hd + MARGIN),
    c.box("heapLoadingTrigger", triggers.loading, c.trigger("0x20000000", "0x40000000")),
    tg("heapLoadingTriggerAINode", [round(cx + hw + 3), y0, cz], [], {rotation: [0, -90, 0]}),
    tg("heapLoadingTriggerMarker", [round(mx), round(my + 1), round(mz)]),
    c.box("heapInfoTrigger", {center: [cx, round(y0 + 5), cz], size: [round(o.w + 10), 10, round(o.d + 10)]}, c.trigger("0x20000000", "0x110000")),
  ])];
  const xml = `
    <triggerMarkers>
        <triggerMarker node="heapLoadingTriggerMarker" filename="${MARKER}"/>
    </triggerMarkers>

    <hotspots>
        <hotspot type="LOADING" teleportNode="heapLoadingTriggerMarker"/>
    </hotspots>

    <infoTrigger triggerNode="heapInfoTrigger"/>

    <manureHeap node="manureHeap" capacity="${capacityOf(o)}" isExtension="true" needsBarn="false">
        <area startNode="tipAreaStart" widthNode="tipAreaWidth" heightNode="tipAreaHeight" activationTriggerNode="activationTrigger"/>
        <clearArea startNode="heapClearAreaStart" widthNode="heapClearAreaWidth" heightNode="heapClearAreaHeight"/>
        <loadingStation storageRadius="10" supportsExtension="false">
            <loadTrigger triggerNode="heapLoadingTrigger" aiNode="heapLoadingTriggerAINode" fillTypes="MANURE" fillLitersPerSecond="2000"/>
        </loadingStation>
    </manureHeap>
`;
  return {nodes, xml, areas: [groundOf(o)]};
}

export default {parts: {heap: ["manureHeap"]}, has: p => !!objectOf(p, "heap"), scene: heapScene, defaults: heapDefaults,
  specializations: GAME_TYPES.manureHeap, fn: null, name: "ManureHeap",
  note: `Manure heap: use <placeable type="manureHeap" ...>, as the base game's manure heaps (data/placeables/brandless/manureHeap). Not tried in the game.`};
