// The liquid manure tank as a game function (docs/PLAN_FUNKTIONER.md): an open concrete tank (a round low wall of straight segments round a liquid surface, standing on the ground, like the game's baseTank) that the game fills with the barns' liquid
// manure by itself, as the game's own tank extensions (data/placeables/brandless/liquidManureTanks/extensionSmall and extensionLarge, read from the .uploaded copy with i3dToObj): placeable type
// siloExtension with <siloExtension><storage ... isExtension="true"><fillPlane .../></storage></siloExtension>, and nothing else (no stations: the barn's unloading station takes the manure
// in, `supportsExtension`). The game's pit is sunk into the ground and its surface rises only 0.763 m; this one is a tub on the ground, so the walls are the rim. The plane is the game's own liquidManure
// material. NOT TRIED IN THE GAME: all of it. Chosen here, not read from the template: the wall thickness, the capacity scale (in proportion to the floor area, 500 000 l at the game's 18 x 18 m: the game
// sinks its pit, so it is not the volume), the levels of the plane, and that a mod placeable of this type works with the other functions.
import { tg, shape } from "../i3d.mjs";
import { objectOf } from "../objects.mjs";
import { GAME_TYPES } from "./gametypes.mjs";

const WALL = 0.4, MARGIN = 0.5, FLAT_TILE = 4, SEGMENTS = 24;
const CONCRETE = {name: "manureConcrete_mat", tile: 4, maps: [["Texture", "diffuse"], ["Normalmap", "normal"], ["Glossmap", "specular"]].map(([kind, k]) => [kind, `$data/placeables/brandless/manureHeap/manureConcrete_${k}.png`])};
const LIQUID = {name: "liquidManure_mat", maps: [["Texture", "$data/placeables/brandless/liquidManureTanks/shared/liquidManure_diffuse.png"], ["Normalmap", "$data/fillPlanes/liquidManure_normal.png"], ["Glossmap", "$data/fillPlanes/liquidManure_specular.png"]]};
/** The size of a tank as the game's small one (its pit 18.4 x 18.7 m, the fill plane rising 0.763 m), the rim of the tub, the liquid plane inside it, and the capacity it has at that size (litres). */
export const STANDARD = {w: 18, d: 18, h: 0.8, plane: 17.2, rise: 0.7, capacity: 500000};
/** The storage's capacity (the liquid plane object's `cap`, litres; else in proportion to its area, 500 000 l at the game's size). */
export const capacityOf = pl => pl.cap > 0 ? Math.round(pl.cap) : Math.max(1000, Math.round(STANDARD.capacity * (pl.w * pl.d) / (STANDARD.plane * STANDARD.plane)));
/**
 * The liquid plane object (Lars, 2026-12-19: each part of the tank is an object of its own): its box is the plane: Width and Depth how far it reaches (rx, rz: to the corners of a polygon),
 * Y its lowest level and Height how far it rises, `plane` = "round" (a disc) | "square" (a rectangle) | "polygon" (`sides` corners); the box's own turn turns it.
 */
export function planeOf(o) {
  const lo = o.y || 0, poly = o.plane === "polygon";
  return {rx: Math.max(0.1, o.w / 2), rz: Math.max(0.1, o.d / 2), lo: round(lo), hi: round(Math.max(lo + 0.01, lo + o.h)), square: o.plane === "square", sides: poly ? Math.max(3, Math.min(64, Math.round(o.sides || 12))) : 32, turn: 0};
}

const round = v => Math.round(v * 1000) / 1000;
const box = (x0, x1, y0, y1, z0, z1) => ({center: [round((x0 + x1) / 2), round((y0 + y1) / 2), round((z0 + z1) / 2)], size: [round(x1 - x0), round(y1 - y0), round(z1 - z0)]});

/**
 * The round wall of the tank (Width x Depth: a circle when they are equal, as the game's baseTank) as SEGMENTS straight boxes {center, size, rotation} along the wall's middle line, each a little
 * longer than its chord so the corners close on the outside; and the inside the liquid lies in (radii rx, rz). The export and the 3D view both use it.
 */
export function tankOf(o) {
  const cx = o.x, cz = o.z, y0 = o.y || 0, h = o.h, rx = o.w / 2 - WALL, rz = o.d / 2 - WALL, mx = rx + WALL / 2, mz = rz + WALL / 2;
  const at = k => [cx + mx * Math.cos(2 * Math.PI * k / SEGMENTS), cz + mz * Math.sin(2 * Math.PI * k / SEGMENTS)];
  const walls = Array.from({length: SEGMENTS}, (_, k) => {
    const [x0, z0] = at(k), [x1, z1] = at(k + 1), len = Math.hypot(x1 - x0, z1 - z0);
    return {center: [round((x0 + x1) / 2), round(y0 + h / 2), round((z0 + z1) / 2)], size: [round(len + WALL * Math.tan(Math.PI / SEGMENTS)), round(h), WALL],
      rotation: [0, round(-Math.atan2(z1 - z0, x1 - x0) * 180 / Math.PI), 0]};
  });
  return {walls, inside: {rx, rz, y0, h}};
}

/** The liquid's surface: a disc (a fan of triangles from the middle) of radii rx, rz, its picture repeating every `tile` metres. */
export function discMesh(rx, rz, tile = FLAT_TILE, sides = 32, turn = 0) {   // (sides: 32 is a disc; fewer is a regular polygon with a corner at `turn` degrees from +x, rx and rz reaching its corners)
  const t0 = turn * Math.PI / 180, ring = Array.from({length: sides}, (_, k) => [rx * Math.cos(t0 + 2 * Math.PI * k / sides), rz * Math.sin(t0 + 2 * Math.PI * k / sides)]);
  const pts = [[0, 0], ...ring];
  return {p: pts.flatMap(([x, z]) => [round(x), 0, round(z)]), n: pts.flatMap(() => [0, 1, 0]), uv: pts.flatMap(([x, z]) => [round(x / tile), round(z / tile)]),
    i: ring.flatMap((_, k) => [0, 1 + (k + 1) % sides, 1 + k])};
}

/** The liquid's surface as a rectangle (two triangles), rx and rz half its sides. */
export function squareMesh(rx, rz, tile = FLAT_TILE) {
  const pts = [[-rx, -rz], [rx, -rz], [rx, rz], [-rx, rz]];
  return {p: pts.flatMap(([x, z]) => [round(x), 0, round(z)]), n: pts.flatMap(() => [0, 1, 0]), uv: pts.flatMap(([x, z]) => [round(x / tile), round(z / tile)]), i: [0, 2, 1, 0, 3, 2]};
}

/** The ground the tank needs, turned with it: its box and a margin, as the rectangle round them. */
function groundOf(o) {
  const hw = o.w / 2 + MARGIN, hd = o.d / 2 + MARGIN, a = (o.turn || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => [o.x + x * c + z * s, o.z - x * s + z * c]);
  return {x0: Math.min(...pts.map(q => q[0])), x1: Math.max(...pts.map(q => q[0])), z0: Math.min(...pts.map(q => q[1])), z1: Math.max(...pts.map(q => q[1]))};
}

/** Where a new tank goes: the game's size. */
export function tankDefaults() {
  return [{type: "tank", x: 0, z: 0, w: STANDARD.w, d: STANDARD.d, h: STANDARD.h}, {type: "tankplane", x: 0, z: 0, y: 0.05, w: STANDARD.plane, d: STANDARD.plane, h: STANDARD.rise}];
}

/** The nodes and the XML of the tank, when the mod has one (c: the export context): the body, the storage with the liquid plane and the info box are objects of their own. */
export function tankScene(c) {
  const {p, doc} = c, o = objectOf(p, "tank");
  if (!o) return {nodes: [], xml: "", areas: []};
  const pl = objectOf(p, "tankplane"), info = objectOf(p, "tankinfo"), cx = o.x, cz = o.z, y0 = o.y || 0, {walls} = tankOf(o);
  const concrete = "#9a9a94";
  const wallAttrs = {static: true, collisionFilterGroup: "0x1034", collisionFilterMask: "0xfffffbff"};
  const own = !o.look;   // (the wall is drawn here unless a prop is its look: the prop has the walls and their collision)
  const nodes = [tg("liquidManureTank", [0, 0, 0], own ? [tg("tankVisuals", [0, 0, 0], walls.map((b, k) => c.solid(`tankWall${k + 1}`, b, concrete, CONCRETE))),
    tg("tankCollisions", [0, 0, 0], walls.map((b, k) => c.box(`tankWallCollision${k + 1}`, b, wallAttrs)))] : [])];
  let lo = 0, hi = 0, capacity = capacityOf({w: STANDARD.plane, d: STANDARD.plane});
  if (pl) {
    const g = planeOf(pl);
    lo = g.lo; hi = g.hi; capacity = capacityOf(pl);
    // the plane: the game's has its material without a shader of its own (liquidManure_mat); the picture repeats every FLAT_TILE metres
    const geo = g.square ? squareMesh(g.rx, g.rz) : discMesh(g.rx, g.rz, FLAT_TILE, g.sides, 0);
    const liquid = doc.material(LIQUID.name, {}, LIQUID.maps);
    nodes.push(tg("tankStorage", [0, 0, 0], [shape("tankFillPlane", {translation: [round(pl.x), lo, round(pl.z)], rotation: [0.01, 0, 0], shapeId: doc.shape("tankFillPlane", geo), castsShadows: false, receiveShadows: true, materialIds: liquid})]));
  } else nodes.push(tg("tankStorage", [0, 0, 0], []));
  if (info) nodes.push(c.box("tankInfoTrigger", {center: [round(info.x), round((info.y || 0) + info.h / 2), round(info.z)], size: [round(info.w), round(info.h), round(info.d)]}, c.trigger("0x20000000", "0x110000")));
  // (an info box is the trigger and the specialization infoTrigger, which the game's siloExtension type has not: the mod's own type then, see `extra`; the game's own tank extensions have none)
  const xml = `${info ? `
    <infoTrigger triggerNode="tankInfoTrigger"/>
` : ""}
    <siloExtension nearSiloWarning="$l10n_warning_liquidManureTankNotNearBarn">
        <storage node="tankStorage" fillTypes="LIQUIDMANURE" capacity="${capacity}" isExtension="true">
${pl ? `            <fillPlane fillType="LIQUIDMANURE" node="tankFillPlane" minY="${lo}" maxY="${hi}"/>\n` : ""}        </storage>
    </siloExtension>
`;
  return {nodes, xml, areas: [groundOf(o)]};
}

export default {parts: {tank: ["liquidManureTank"], tankplane: ["tankStorage"], tankinfo: ["tankInfoTrigger"]}, has: p => !!objectOf(p, "tank"), scene: tankScene, defaults: tankDefaults,
  specializations: GAME_TYPES.siloExtension, extra: p => objectOf(p, "tankinfo") ? ["infoTrigger"] : [], fn: null, name: "LiquidManureTank",
  note: `Liquid manure tank: use <placeable type="siloExtension" ...>, as the base game's tank extensions (data/placeables/brandless/liquidManureTanks). Not tried in the game.`};
