// The liquid manure tank as a game function (docs/PLAN_FUNKTIONER.md): an open concrete tank (four low walls round a liquid surface, standing on the ground) that the game fills with the barns' liquid
// manure by itself, as the game's own tank extensions (data/placeables/brandless/liquidManureTanks/extensionSmall and extensionLarge, read from the .uploaded copy with i3dToObj): placeable type
// siloExtension with <siloExtension><storage ... isExtension="true"><fillPlane .../></storage></siloExtension>, and nothing else (no stations: the barn's unloading station takes the manure
// in, `supportsExtension`). The game's pit is sunk into the ground and its surface rises only 0.763 m; this one is a tub on the ground, so the walls are the rim. The plane is the game's own liquidManure
// material. NOT TRIED IN THE GAME: all of it. Chosen here, not read from the template: the wall thickness, the capacity scale (in proportion to the floor area, 500 000 l at the game's 18 x 18 m: the game
// sinks its pit, so it is not the volume), the levels of the plane, and that a mod placeable of this type works with the other functions.
import { tg, shape } from "../i3d.mjs";
import { objectOf } from "../objects.mjs";
import { planeQuad } from "../mod/yard.mjs";
import { GAME_TYPES } from "./gametypes.mjs";

const WALL = 0.4, MARGIN = 0.5, FLAT_TILE = 4;
const CONCRETE = {name: "manureConcrete_mat", tile: 4, maps: [["Texture", "diffuse"], ["Normalmap", "normal"], ["Glossmap", "specular"]].map(([kind, k]) => [kind, `$data/placeables/brandless/manureHeap/manureConcrete_${k}.png`])};
const LIQUID = {name: "liquidManure_mat", maps: [["Texture", "$data/placeables/brandless/liquidManureTanks/shared/liquidManure_diffuse.png"], ["Normalmap", "$data/fillPlanes/liquidManure_normal.png"], ["Glossmap", "$data/fillPlanes/liquidManure_specular.png"]]};
/** The size of the game's small tank (its pit 18.4 x 18.7 m, the fill plane rising 0.763 m), the rim of the tub, and the capacity it has at that size (litres). */
export const STANDARD = {w: 18, d: 18, h: 0.8, capacity: 500000};
export const capacityOf = o => Math.max(1000, Math.round(STANDARD.capacity * (o.w * o.d) / (STANDARD.w * STANDARD.d)));

const round = v => Math.round(v * 1000) / 1000;
const box = (x0, x1, y0, y1, z0, z1) => ({center: [round((x0 + x1) / 2), round((y0 + y1) / 2), round((z0 + z1) / 2)], size: [round(x1 - x0), round(y1 - y0), round(z1 - z0)]});

/** The four walls of the tub as boxes {center, size}: the two along x (full width), then the two between them; and the inside the liquid lies in. The export and the 3D view both use it. */
export function tankOf(o) {
  const cx = o.x, cz = o.z, y0 = o.y || 0, hw = o.w / 2, hd = o.d / 2, h = o.h;
  return {
    walls: [box(cx - hw, cx + hw, y0, y0 + h, cz - hd, cz - hd + WALL), box(cx - hw, cx + hw, y0, y0 + h, cz + hd - WALL, cz + hd),
      box(cx - hw, cx - hw + WALL, y0, y0 + h, cz - hd + WALL, cz + hd - WALL), box(cx + hw - WALL, cx + hw, y0, y0 + h, cz - hd + WALL, cz + hd - WALL)],
    inside: {x0: cx - hw + WALL, x1: cx + hw - WALL, z0: cz - hd + WALL, z1: cz + hd - WALL, y0, h},
  };
}

/** The ground the tank needs, turned with it: its box and a margin, as the rectangle round them. */
function groundOf(o) {
  const hw = o.w / 2 + MARGIN, hd = o.d / 2 + MARGIN, a = (o.turn || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => [o.x + x * c + z * s, o.z - x * s + z * c]);
  return {x0: Math.min(...pts.map(q => q[0])), x1: Math.max(...pts.map(q => q[0])), z0: Math.min(...pts.map(q => q[1])), z1: Math.max(...pts.map(q => q[1]))};
}

/** Where a new tank goes: the game's size. */
export function tankDefaults() {
  return [{type: "tank", x: 0, z: 0, w: STANDARD.w, d: STANDARD.d, h: STANDARD.h}];
}

/** The nodes and the XML of the tank, when the mod has one (c: the export context). */
export function tankScene(c) {
  const {p, doc} = c, o = objectOf(p, "tank");
  if (!o) return {nodes: [], xml: "", areas: []};
  const cx = o.x, cz = o.z, y0 = o.y || 0, {walls, inside: i} = tankOf(o);
  const lo = round(y0 + 0.05), hi = round(y0 + o.h - 0.05);   // (the levels of the plane: just above the floor, just under the rim)
  const concrete = "#9a9a94";
  const wallAttrs = {static: true, collisionFilterGroup: "0x1034", collisionFilterMask: "0xfffffbff"};
  // the plane: the game's has its material without a shader of its own (liquidManure_mat); the picture repeats every FLAT_TILE metres
  const quad = planeQuad(i.x1 - i.x0, i.z1 - i.z0), sx = (i.x1 - i.x0) / FLAT_TILE, sz = (i.z1 - i.z0) / FLAT_TILE;
  const geo = {...quad, uv: quad.uv.map((v, k) => v * (k % 2 ? sz : sx))};
  const liquid = doc.material(LIQUID.name, {}, LIQUID.maps);
  const nodes = [tg("liquidManureTank", [0, 0, 0], [
    tg("tankVisuals", [0, 0, 0], walls.map((b, k) => c.solid(`tankWall${k + 1}`, b, concrete, CONCRETE))),
    tg("tankCollisions", [0, 0, 0], walls.map((b, k) => c.box(`tankWallCollision${k + 1}`, b, wallAttrs))),
    tg("tankStorage", [0, 0, 0], [shape("tankFillPlane", {translation: [round(cx), lo, round(cz)], rotation: [0.01, 0, 0], shapeId: doc.shape("tankFillPlane", geo), castsShadows: false, receiveShadows: true, materialIds: liquid})]),
  ])];
  // (no info trigger: the game's tank extensions have none, and the type siloExtension has no such specialization)
  const xml = `
    <siloExtension nearSiloWarning="$l10n_warning_liquidManureTankNotNearBarn">
        <storage node="tankStorage" fillTypes="LIQUIDMANURE" capacity="${capacityOf(o)}" isExtension="true">
            <fillPlane fillType="LIQUIDMANURE" node="tankFillPlane" minY="${lo}" maxY="${hi}"/>
        </storage>
    </siloExtension>
`;
  return {nodes, xml, areas: [groundOf(o)]};
}

export default {parts: {tank: ["liquidManureTank"]}, has: p => !!objectOf(p, "tank"), scene: tankScene, defaults: tankDefaults,
  specializations: GAME_TYPES.siloExtension, fn: null, name: "LiquidManureTank",
  note: `Liquid manure tank: use <placeable type="siloExtension" ...>, as the base game's tank extensions (data/placeables/brandless/liquidManureTanks). Not tried in the game.`};
