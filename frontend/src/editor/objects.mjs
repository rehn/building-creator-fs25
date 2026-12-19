// Game objects: what the game needs around a building (where you sleep, tip feed, drop bales, load
// animals, collect egg pallets, see the info box) and the pasture's fence, as objects in a list
// (p.objects) that the player adds, drags and sizes. Each kind of building says which it can have,
// which it must have, and where they go to start with (kind.objects). Pure; no DOM.
//
// A box object: {id, type, x, z (its middle on the ground), y (how high above the ground its bottom is, left out when 0), w (along x), d (along z), h, ix, iz (its icon,
// from the middle)}. The pasture: {id, type: "pasture", wall, a (m from the wall's start), b (m from its
// end: 0 is the far corner, so a pasture snapped to the corners stays there when the building changes
// size; less than 0 runs past the corner), depth (m out from the wall)}.
import { wallsOf, liveWings, openingSpan } from "./layout.mjs";
import { GROUP_TYPES } from "./functions/index.mjs";
import { partsOf } from "./functions/heapparts.mjs";
/** The building's own four walls (a pasture goes on one of them). */
const WALLS = ["front", "back", "left", "right"];

export const OBJECT_TYPES = {
  sleep: {name: "Sleep point", glyph: "sleep", icon: true, size: [1.8, 1.8, 2.2],
    hint: "Walk into the box to get the option to sleep; the bed icon floats over it. With a sleep point the house is a farmhouse in the game."},
  food: {name: "Feed pad", glyph: "food", icon: true, size: [4, 3, 0.3],
    hint: "Tip feed onto it from a trailer, shovel, auger or mixer. Low on the ground; its icon shows in the game."},
  bales: {name: "Bale drop", glyph: "bales", icon: true, size: [4, 3, 2.5],
    hint: "Drop bales here; the game unpacks them into the feed."},
  loading: {name: "Animal trailer spot", glyph: "animals", icon: true, size: [4, 4, 3],
    hint: "Where a livestock trailer loads and unloads the animals. The map's teleport point is 3 m further out from the building."},
  straw: {name: "Straw area", glyph: null, icon: false, indoors: true, size: [8, 4, 0.3],
    hint: "A flat area on the floor where straw is spread as bedding for the cows: drive in and spread it with a straw blower or unload a bale shredder over it. Put it where the cows lie, in the barn, and set Y to the height of the floor. The straw shows over it as a bed up to 18 cm thick as it fills, and sinks under the floor as the animals use it up; its height is only for seeing it here, the spread surface is thin and flat."},
  pallets: {name: "Egg pallets", glyph: "pallet", icon: false, size: [4, 3.2, 2.5],
    hint: "Where egg pallets appear (two rows inside it), with warning stripes in its corners."},
  feedTrough: {name: "Feed trough", glyph: null, icon: false, size: [3, 0.7, 0.75],
    hint: "Where the animals eat. Put it where they can get to it, inside the fence (against the barn wall or free in the pasture); the long side is where they stand, and the height is the top edge. The feed pad fills it."},
  waterTrough: {name: "Water trough", glyph: null, icon: false, size: [2, 0.7, 0.7],
    hint: "Where the animals drink (the water is automatic). Put it inside the fence, where they can get to it; the long side is where they stand."},
  counter: {name: "Shop counter", glyph: "cart", icon: true, indoors: true, size: [2, 1.2, 2.2],
    hint: "Walk into the box to open the vehicle shop; the shopping icon floats over it. It goes inside the building, by the counter."},
  spawn: {name: "Vehicle spawn area", glyph: null, icon: false, size: [12, 5, 3],
    hint: "Where a bought vehicle appears: vehicles line up along the long side of the box. Keep it on open ground outside the building, with room for the biggest machine you sell."},
  workshop: {name: "Vehicle workshop", glyph: null, icon: false, indoors: true, size: [6, 4, 3.5],
    hint: "Vehicles driven into this box can be repaired, painted and fitted out. Put it where a vehicle fits inside the building. The player's spot, with the wrench icon, is a box of its own."},
  workshopplayer: {name: "Workshop player spot", glyph: "wrench", icon: true, indoors: true, size: [6, 4, 3.5],
    hint: "Where the player stands to use the workshop: walk into the box to open it, with the wrench icon floating over it. It usually covers the same floor as the vehicle area."},
  intake: {name: "Grain intake", glyph: "food", icon: true, indoors: true, size: [5, 4, 1.5],
    hint: "Where vehicles tip their grain: the station buys what lands in this box, and the unload icon floats over it. It may stand inside the hall or on open ground beside it; the AI helper stops at its front edge."},
  pump: {name: "Fuel area", glyph: "fuel", icon: true, indoors: true, size: [8, 5, 4],
    hint: "Where the player fills up: vehicles standing in this box can fuel from the pumps, and the fuel icon floats over it. It covers the island and the lanes beside it, under the canopy; keep it high enough for the tallest machine."},
  info: {name: "Info area", glyph: null, icon: false, size: [10, 10, 3],
    hint: "Standing in it shows the building's info box. It usually goes round the whole building."},
  palletcounter: {name: "Pallet shop counter", glyph: "cart", icon: true, indoors: true, size: [2.4, 1.4, 2.2],
    hint: "Walk into the box to open the shop where the player buys pallets; the shopping icon floats over it. It goes inside the building, by the counter."},
  palletspawn: {name: "Pallet delivery area", glyph: null, icon: false, size: [3, 8, 0.4],
    hint: "Where the pallets the player buys appear: in lines along the long side of the box."},
  unload: {name: "Selling area", glyph: "pallet", icon: true, size: [6, 4, 3],
    hint: "Where the player sells: goods tipped or pallets put down in this box are bought."},
  heap: {name: "Manure heap", glyph: null, icon: false, size: [9.6, 14.6, 3],
    hint: "A concrete bunker with three walls and no floor, open on its +z side like the game itself (turn it with the Turn slider): tip manure into it from a trailer and load it with a loader from the open side, where the load icon floats. Width is across the back wall, Depth is how deep it goes. The capacity follows the volume: 4 000 000 l at 9.6 x 14.6 x 3.2 m. Not tried in the game."},
  tank: {name: "Liquid manure tank", glyph: null, icon: false, size: [18, 18, 0.8],
    hint: "A round open concrete tank on the ground that the barns fill with liquid manure by themselves (a tank extension in the game). Width and Depth are the tank across (equal: a circle), Height is the rim, and the liquid rises from the floor to just under it. Turn it with the Turn slider. Keep it near a barn of the mod."},
  heaptip: {name: "Tip area", glyph: null, icon: false, size: [8.2, 13.52, 6],
    hint: "Where manure is tipped into the heap: the area the manure lies on (Width across, Depth along its length) and the box a trailer has to stand in to tip (Height). Put it inside the heap, with its +z towards the open side. Turn it with the Turn slider. The heap's capacity is set here too."},
  heapload: {name: "Loading point", glyph: "food", icon: true, size: [7, 4.9, 4.4],
    hint: "Where a loader fills up from the heap: the box the loader stands in, with the load icon floating over it. It goes on the open side of the heap, where the loader drives in."},
  heapinfo: {name: "Heap info box", glyph: null, icon: false, size: [19.6, 24.6, 10],
    hint: "Standing in this box shows how much manure there is. It usually goes round the whole heap."},
  tankplane: {name: "Liquid plane", glyph: null, icon: false, size: [17.2, 17.2, 0.7],
    hint: "The surface the game raises and lowers with the stock of liquid manure. Put it inside the tank: Width and Depth are how far it reaches (to the corners of a polygon), Y is its lowest level and Height how far it rises to its highest. Turn it with the Turn slider. The storage's capacity is set here too."},
  tankinfo: {name: "Tank info box", glyph: null, icon: false, size: [28, 28, 10],
    hint: "Standing in this box shows how much liquid manure there is. It usually goes round the whole tank."},
  strawplane: {name: "Straw plane", glyph: null, icon: false, indoors: true, size: [8, 4, 0.143],
    hint: "The bed that rises with the straw in the store: its box is the plane (Width and Depth across, Y its lowest level, a hair under the floor, and Height how far it rises, 14 cm to start). Put it over the straw area. The straw store's capacity is set here too, 425 litres a cow unless you set one."},
  pasture: {name: "Pasture (fence)", glyph: null, icon: false,
    hint: "The fence, out from one wall. Its ends snap to the building's corners; the animals' way out is in the middle of the wall it encloses. In the game you can still drag the fence to any shape when placing the building."},
};
/** What the kind calls a type of object, and its hint (a sheep barn's pallets are wool): OBJECT_TYPES overridden by kind.objects.labels. */
export const objectInfo = (kind, type) => ({...OBJECT_TYPES[type], ...((kind.objects && kind.objects.labels && kind.objects.labels[type]) || {})});
/** Ranges: positions and sizes of box objects, icons, and a pasture's ends along its wall. */
export const heightLimit = type => (type === "strawplane" ? [0.02, 8] : OBJECT_LIMITS.h);   // (a straw plane rises 14 cm)
export const OBJECT_LIMITS = {x: [-80, 80], z: [-80, 80], y: [-2, 30], w: [0.5, 70], d: [0.5, 70], h: [0.2, 8], ix: [-10, 10], iz: [-10, 10], end: [-40, 40]};
/** The opening to the pasture: width and height ranges, and what it is to start with. */
export const GAP_LIMITS = {w: [0.8, 10], h: [1.2, 8]};
const GAP_DEFAULT = {w: 1.6, h: 2.2};
export const TROUGH_KINDS = ["cow", "sheep"];
/** The objects a building can have several of (the rest are one each), and how many. */
export const MANY = ["feedTrough", "waterTrough"];
export const MAX_TROUGHS = 8;
const GRID = 0.25, CORNER_SNAP = 0.6;

const num = (v, d) => { v = +v; return Number.isFinite(v) ? v : d; };
const clamp = (v, [lo, hi]) => Math.min(hi, Math.max(lo, v));
const round = v => +v.toFixed(3);
const snap = v => Math.round(v / GRID) * GRID;

/** The object types every kind of building can have, besides its own (editor/functions/index.mjs is the list; kinds/gameobjects.mjs has their export, and a test keeps the two together). */
// (a group is the object types that go together: a shop counter needs its delivery place)
export const SHARED_GROUPS = GROUP_TYPES;
/** Whether the kind uses a group's object types for its own thing (kind.handles: the warehouse's and the map shop's counters), so the shared export leaves them alone. */
const handled = (kind, types) => (kind.handles || []).some(t => types.includes(t));
/** The kind's objects spec, or one with nothing. */
const specOf = kind => kind.objects || {types: [], required: [], defaults: () => []};
/** The types a building of this kind can have: the kind's own and the shared ones. */
/** The types a building can have: none (the game objects belong to the mod, docs/PLAN_MALLAR.md), but for the mod's frame (kind.gameObjects): its own and the shared ones. */
export const allowedTypes = kind => (kind.gameObjects ? [...new Set([...specOf(kind).types, ...Object.values(SHARED_GROUPS).filter(ts => !handled(kind, ts)).flat()])] : []);

/** An old straw area was one object, its plane worked out from its box (a hair under the floor, 14 cm thick); the plane is an object now: a straw area without one gets it where it was. The same list when it is done. */
export function migrateStraw(list) {
  if (!Array.isArray(list)) return list;
  const s = list.find(o => o && o.type === "straw");
  if (!s || list.some(o => o && o.type === "strawplane")) return list;
  const id = list.reduce((m, o) => (o && Number.isFinite(+o.id) ? Math.max(m, +o.id) : m), 0) + 1;
  return [...list, {id, type: "strawplane", x: s.x, z: s.z, y: round((+s.y || 0) - 0.003), w: s.w, d: s.d, h: 0.143, ...(s.turn ? {turn: s.turn} : {}), ix: 0, iz: 0}];
}

/** The old workshop was one box with both triggers and the wrench icon (its ix, iz); the player's spot is an object now, the same box with the icon: a workshop without one gets it. The same list when it is done. */
export function migrateWorkshop(list) {
  if (!Array.isArray(list)) return list;
  const w = list.find(o => o && o.type === "workshop");
  if (!w || list.some(o => o && o.type === "workshopplayer")) return list;
  const id = list.reduce((m, o) => (o && Number.isFinite(+o.id) ? Math.max(m, +o.id) : m), 0) + 1;
  return [...list.map(o => (o === w ? {...w, ix: 0, iz: 0} : o)), {...w, id, type: "workshopplayer"}];
}

/** The parts of a function that are never added by themselves (the info boxes: the player adds and removes them). */
const OPTIONAL_PARTS = ["tankinfo", "heapinfo"];

/**
 * The old heap was one object (its tip area, loading trigger, load icon and info box were worked out from its box, the icon as its ix and iz); they are objects now (heaptip, heapload, heapinfo): a heap
 * without a tip area gets them put where they were. The same list when it is done.
 */
export function migrateHeap(list) {
  if (!Array.isArray(list)) return list;
  const h = list.find(o => o && o.type === "heap");
  if (!h || list.some(o => o && o.type === "heaptip")) return list;
  let id = list.reduce((m, o) => (o && Number.isFinite(+o.id) ? Math.max(m, +o.id) : m), 0);
  const w = +h.w || 9.6, d = +h.d || 14.6, body = {...h, w, d}, hd = d / 2, parts = partsOf(body, [+h.ix || 0, (Number.isFinite(+h.iz) ? +h.iz : hd + 2) - (hd + 4.9 / 2 - 1)]);
  const out = list.map(o => (o === h ? {...h, ix: 0, iz: 0} : o));
  out.push({id: ++id, ...parts.tip});
  if (!list.some(o => o && o.type === "heapload")) out.push({id: ++id, ...parts.load});
  if (!list.some(o => o && o.type === "heapinfo")) out.push({id: ++id, ...parts.info});
  return out;
}

/** The old tank had its plane, capacity and info box as fields of its own (inset, lo, hi, plane, sides, pturn, cap, info); they are objects now (tankplane, tankinfo), made from the fields. The same list when it is done. */
export function migrateTank(list) {
  if (!Array.isArray(list)) return list;
  const t = list.find(o => o && o.type === "tank");
  if (!t) return list;
  const OLD = ["inset", "lo", "hi", "plane", "sides", "pturn", "cap", "info"];
  const hasOld = OLD.some(k => t[k] !== undefined), hasPlane = list.some(o => o && o.type === "tankplane");
  if (!hasOld && hasPlane) return list;
  let id = list.reduce((m, o) => Math.max(m, o && Number.isFinite(+o.id) ? +o.id : 0), 0);
  const w = +t.w || 18, d = +t.d || 18, h = +t.h || 0.8, y0 = +t.y || 0, ins = Number.isFinite(+t.inset) && t.inset !== null ? +t.inset : 0.4;
  const lo = Number.isFinite(+t.lo) && t.lo !== null && t.lo !== undefined ? +t.lo : 0.05, hi = Math.max(lo + 0.01, Number.isFinite(+t.hi) && t.hi !== null && t.hi !== undefined ? +t.hi : h - 0.05);
  const out = list.map(o => (o === t ? Object.fromEntries(Object.entries(t).filter(([k]) => !OLD.includes(k))) : o));
  if (!hasPlane) out.push({id: ++id, type: "tankplane", x: t.x, z: t.z, ...(y0 + lo ? {y: round(y0 + lo)} : {}), w: round(Math.max(0.2, w - 2 * ins)), d: round(Math.max(0.2, d - 2 * ins)), h: round(hi - lo),
    ...(t.turn || t.pturn ? {turn: round((((+t.turn || 0) + (t.plane === "polygon" ? +t.pturn || 0 : 0)) % 360 + 360) % 360)} : {}), ix: 0, iz: 0,
    ...(t.plane === "square" || t.plane === "polygon" ? {plane: t.plane} : {}), ...(t.plane === "polygon" ? {sides: t.sides || 12} : {}),
    cap: +t.cap > 0 ? Math.round(+t.cap) : Math.max(1000, Math.round(500000 * (w * d) / (18 * 18)))});
  if (t.info && !list.some(o => o && o.type === "tankinfo")) out.push({id: ++id, type: "tankinfo", x: t.x, z: t.z, ...(y0 ? {y: y0} : {}), w: round(w + 10), d: round(d + 10), h: 10, ...(t.turn ? {turn: t.turn} : {}), ix: 0, iz: 0});
  return out;
}

/**
 * The objects as the building can have them: known types its kind takes, one of each, numbers in range;
 * any it must have and doesn't get the kind's default. p: the building's settings (for its walls).
 */
export function cleanObjects(list, kind, p, sharedDefaults = null) {
  list = migrateWorkshop(migrateStraw(migrateHeap(migrateTank(list))));
  const spec = specOf(kind), allowed = allowedTypes(kind), out = [], seen = new Set();
  let id = 0;
  for (const o of Array.isArray(list) ? list : []) {
    const many = o && MANY.includes(o.type);
    if (!o || !allowed.includes(o.type) || (many ? out.filter(x => x.type === o.type).length >= MAX_TROUGHS : seen.has(o.type))) continue;
    const c = o.type === "pasture" ? cleanPasture(o, spec.pasture, p) : cleanBox(o);
    if (!c) continue;
    seen.add(o.type); out.push({id: ++id, ...c});
  }
  const missing = spec.required.filter(t => !seen.has(t));
  if (missing.length) {
    const defs = spec.defaults(p);
    for (const t of missing) { const d = defs.find(x => x.type === t); if (d) out.push({...(t === "pasture" ? cleanPasture(d, spec.pasture, p) : cleanBox(d)), id: ++id}); }
  }
  // objects that go together (a shop counter and its delivery place): the one that is missing is added where it goes to start with
  if (sharedDefaults) for (const types of Object.values(SHARED_GROUPS)) {
    if (handled(kind, types) || !types.some(t => out.some(o => o.type === t))) continue;
    for (const t of types) if (!OPTIONAL_PARTS.includes(t) && !out.some(o => o.type === t)) { const d = sharedDefaults(p, t)[0]; if (d) out.push({...cleanBox(d), id: ++id}); }
  }
  return out;
}
/** A turn in degrees kept between 0 and 360 and to a tenth; 0 for anything else. */
const turnOf = v => { v = typeof v === "number" || typeof v === "string" && v.trim() !== "" ? +v : NaN; return Number.isFinite(v) ? Math.round((((v % 360) + 360) % 360) * 10) / 10 % 360 : 0; };
function cleanBox(o) {
  const def = OBJECT_TYPES[o.type].size, L = OBJECT_LIMITS;
  // a trough can look like one of the user's items (its id; assets.mjs, use feedTrough | waterTrough)
  const look = (o.type === "feedTrough" || o.type === "waterTrough") && typeof o.asset === "string" && o.asset
    ? {asset: o.asset.slice(0, 64), ...(turnOf(o.rot) ? {rot: turnOf(o.rot)} : {})} : {};   // (turned any angle; width and depth are the box round the turned model)
  const y = round(clamp(num(o.y, 0), L.y));   // (left out when 0: the object stands on the ground, as every saved one does)
  const turn = turnOf(o.turn);   // (a mod's objects can be turned round the Y axis, about their middle; width along the turned X, depth along the turned Z)
  const postLook = (o.type === "heap" || o.type === "tank") && typeof o.look === "string" && o.look ? {look: o.look.slice(0, 64)} : {};   // (a heap that looks like a post of the mod: its id; none is the built-in bunker)
  // the liquid plane: its shape (round, rectangle or a polygon with sides) and the storage capacity (0 = by its size); where it is and how big is the box (liquidmanure.mjs planeOf)
  // a trough's plane levels (food or water), up from the bottom; left out = automatic
  const given = k => o[k] !== null && o[k] !== undefined && o[k] !== "" && Number.isFinite(+o[k]);
  const troughSet = (o.type === "feedTrough" || o.type === "waterTrough") ? {...(given("lo") ? {lo: round(clamp(+o.lo, [0, 8]))} : {}), ...(given("hi") ? {hi: round(clamp(+o.hi, [0, 8]))} : {})} : {};
  const tankSet = o.type === "heaptip" || o.type === "strawplane" ? (+o.cap > 0 ? {cap: Math.min(100000000, Math.round(+o.cap))} : {}) : o.type !== "tankplane" ? {} : {
    ...(o.plane === "square" ? {plane: "square"} : o.plane === "polygon" ? {plane: "polygon", sides: Math.max(3, Math.min(64, Math.round(num(o.sides, 12))))} : {}),
    ...(+o.cap > 0 ? {cap: Math.min(100000000, Math.round(+o.cap))} : {})};
  return {type: o.type, ...look, ...postLook, ...tankSet, ...troughSet, ...(turn ? {turn} : {}), x: round(clamp(num(o.x, 0), L.x)), z: round(clamp(num(o.z, 0), L.z)), ...(y ? {y} : {}),
    w: round(clamp(num(o.w, def[0]), L.w)), d: round(clamp(num(o.d, def[1]), L.d)), h: round(clamp(num(o.h, def[2]), heightLimit(o.type))),
    ix: round(clamp(num(o.ix, 0), L.ix)), iz: round(clamp(num(o.iz, 0), L.iz))};
}
/** A pasture on a wall of the building, at least minWidth wide (spread evenly past the ends if need be). */
function cleanPasture(o, ps = {minWidth: 0, depth: [2, 60]}, p) {
  const walls = wallsOf(p), wall = walls[o.wall] && WALLS.includes(o.wall) ? o.wall : "back", L = walls[wall].L;
  let a = clamp(num(o.a, 0), OBJECT_LIMITS.end), b = clamp(num(o.b, 0), OBJECT_LIMITS.end);
  if (a > L - b - 1) { const m = (a + L - b) / 2; a = m - 0.5; b = L - m - 0.5; }
  const short = ps.minWidth - (L - a - b);
  if (short > 0) { a -= short / 2; b -= short / 2; }
  // a fence drawn by hand: its posts [[x, z] ...] from where it starts to where it stops (the wall, a and b then only say where the animals go out)
  const pts = Array.isArray(o.points) ? o.points.filter(q => Array.isArray(q) && Number.isFinite(+q[0]) && Number.isFinite(+q[1]) && q[0] !== null && q[1] !== null).slice(0, MAX_FENCE_POINTS)
    .map(q => [round(clamp(+q[0], OBJECT_LIMITS.x)), round(clamp(+q[1], OBJECT_LIMITS.z))]) : [];
  // the opening to the pasture (a doorway or hatch): where along the wall (its middle) and how big; left out until the player sets it
  const has = v => v !== undefined && v !== null && v !== "" && Number.isFinite(+v);
  const gw = has(o.gapW) ? clamp(+o.gapW, GAP_LIMITS.w) : null, half = (gw ?? GAP_DEFAULT.w) / 2;
  const gapAt = has(o.gapAt) ? clamp(+o.gapAt, [half, Math.max(half, L - half)]) : null;
  return {type: "pasture", wall, a: round(a), b: round(b), depth: round(clamp(num(o.depth, ps.depth[0]), ps.depth)),
    ...(gapAt !== null ? {gapAt: round(gapAt)} : {}), ...(gw !== null ? {gapW: round(gw)} : {}), ...(has(o.gapH) ? {gapH: round(clamp(+o.gapH, GAP_LIMITS.h))} : {}),
    ...(o.noGap ? {noGap: true} : {}), ...(o.gapRamp ? {gapRamp: true} : {}), ...(pts.length >= 2 ? {points: pts} : {})};
}

/** The building's object of a type (the first, if it can have several), or null. */
export const objectOf = (p, type) => (p.objects || []).find(o => o.type === type) || null;
/** All the building's objects of a type, in order. */
export const objectsOf = (p, type) => (p.objects || []).filter(o => o.type === type);
/** A box object as a world-axis box {center, size}, standing on the ground or o.y above it. */
export const boxOf = o => ({center: [o.x, (o.y || 0) + o.h / 2, o.z], size: [o.w, o.h, o.d]});
/** Where a box object's icon is: on the ground, or o.y above it (the box's bottom). */
export const iconOf = o => [o.x + o.ix, o.y || 0, o.z + o.iz];
/** A box from a world-axis box {center, size} and an icon point (as the kinds place them to start with). */
export function boxFrom(type, box, icon = null) {
  const [x, , z] = box.center, [w, h, d] = box.size;
  return {type, x, z, w, d, h, ix: icon ? icon[0] - x : 0, iz: icon ? icon[2] - z : 0};
}

/**
 * The pasture in the building: its wall's frame w, the stretch of the wall it encloses [ea, eb] and its
 * middle (where the animals go out), and the fence posts from one end round to the other (the base
 * game's winding: when it runs past a corner, back along the wall's line to the building). A pasture with points is a fence the player drew:
 * those posts in that order (its wall, a and b still say where the animals go out).
 */
export function pastureOf(p, o = objectOf(p, "pasture")) {
  if (!o) return null;
  const w = wallsOf(p)[o.wall];
  if (!w) return null;
  const L = w.L, s0 = o.a, s1 = L - o.b, post = 0.15, d = o.depth;
  const at = (s, dd) => [w.o[0] + w.u[0] * s + w.n[0] * dd, 0, w.o[2] + w.u[2] * s + w.n[2] * dd];
  const free = Array.isArray(o.points) && o.points.length >= 2;
  let fence = [];
  if (free) fence = o.points.map(([x, z]) => [x, 0, z]);
  else {
    if (s1 > L + 1e-6) fence.push(at(L, post));
    fence.push(at(s1, post), at(s1, d), at(s0, d), at(s0, post));
    if (s0 < -1e-6) fence.push(at(0, post));
  }
  const ea = Math.max(0, s0), eb = Math.min(L, s1);
  const pts = [at(s0, 0), at(s1, d), ...fence];
  const rect = {x0: Math.min(...pts.map(q => q[0])), x1: Math.max(...pts.map(q => q[0])), z0: Math.min(...pts.map(q => q[2])), z1: Math.max(...pts.map(q => q[2]))};
  const gapW = o.gapW ?? GAP_DEFAULT.w, gapH = o.gapH ?? GAP_DEFAULT.h, mid = o.gapAt ?? (ea + eb) / 2;
  return {wall: o.wall, w, L, s0, s1, ea, eb, mid, gapW, gapH, noGap: !!o.noGap, gapRamp: !!o.gapRamp, depth: d, fence, rect, at, free};
}

/** Box objects snap to a 25 cm grid and are kept out of the building (pushed out the shortest way). */
export function snapBox(o, p) {
  let x = snap(o.x), z = snap(o.z);
  if (o.type !== "info" && !OBJECT_TYPES[o.type].indoors) for (const r of footprints(p)) {
    const hx = o.w / 2, hz = o.d / 2;
    if (x + hx <= r.x0 || x - hx >= r.x1 || z + hz <= r.z0 || z - hz >= r.z1) continue;
    const moves = [[r.x0 - hx - x, 0], [r.x1 + hx - x, 0], [0, r.z0 - hz - z], [0, r.z1 + hz - z]];
    const [mx, mz] = moves.reduce((m, v) => Math.hypot(...v) < Math.hypot(...m) ? v : m);
    x += mx; z += mz;
  }
  return {...o, x: round(x), z: round(z)};
}
/** Most posts of a fence drawn by hand. */
export const MAX_FENCE_POINTS = 40;
/** The fence as it is now, as posts [[x, z] ...] to start drawing it by hand from. */
export const fencePoints = p => { const pa = pastureOf(p); return pa ? pa.fence.map(q => [round(q[0]), round(q[2])]) : []; };
/**
 * Where a fence post dragged to q = [x, z] goes: a corner of the building within 80 cm (a fence starts and stops at a corner), else onto the line of
 * a wall within 40 cm, else the 25 cm grid; never inside the building.
 */
export function snapFencePoint(p, q) {
  const rects = footprints(p);
  let best = null;
  for (const r of rects) for (const c of [[r.x0, r.z0], [r.x1, r.z0], [r.x0, r.z1], [r.x1, r.z1]]) {
    const dd = Math.hypot(c[0] - q[0], c[1] - q[1]);
    if (dd < 0.8 && (!best || dd < best.dd)) best = {dd, at: c};
  }
  if (best) return [round(best.at[0]), round(best.at[1])];
  let x = snap(q[0]), z = snap(q[1]);
  for (const r of rects) {
    // onto a wall's line, along it
    if (q[0] > r.x0 - 0.4 && q[0] < r.x1 + 0.4) { if (Math.abs(q[1] - r.z0) < 0.4) z = r.z0; else if (Math.abs(q[1] - r.z1) < 0.4) z = r.z1; }
    if (q[1] > r.z0 - 0.4 && q[1] < r.z1 + 0.4) { if (Math.abs(q[0] - r.x0) < 0.4) x = r.x0; else if (Math.abs(q[0] - r.x1) < 0.4) x = r.x1; }
  }
  // not inside the building: out through the nearest side
  for (const r of rects) if (x > r.x0 + 1e-6 && x < r.x1 - 1e-6 && z > r.z0 + 1e-6 && z < r.z1 - 1e-6) {
    const moves = [[r.x0 - x, 0], [r.x1 - x, 0], [0, r.z0 - z], [0, r.z1 - z]], [mx, mz] = moves.reduce((m, v) => Math.hypot(...v) < Math.hypot(...m) ? v : m);
    x += mx; z += mz;
  }
  return [round(x), round(z)];
}
/** A pasture's ends snap to the wall's corners (within 60 cm), else to the grid; it keeps its minimum width. */
export function snapPasture(o, kind, p) {
  const L = (wallsOf(p)[o.wall] || {L: 0}).L, end = v => Math.abs(v) < CORNER_SNAP ? 0 : snap(v);
  return {...cleanPasture({...o, a: end(o.a), b: end(o.b), depth: snap(o.depth), points: o.points}, specOf(kind).pasture, p), id: o.id};
}

/** The building's footprints on the ground: its rectangle and its wing's. */
export function footprints(p) {
  const out = [{x0: -p.width / 2, x1: p.width / 2, z0: -p.depth / 2, z1: p.depth / 2}];
  for (const w of liveWings(p)) out.push(w.rect);
  return out;
}

const overlap = (a, b, m = 0) => a.x0 < b.x1 - m && b.x0 < a.x1 - m && a.z0 < b.z1 - m && b.z0 < a.z1 - m;
const rectOf = o => ({x0: o.x - o.w / 2, x1: o.x + o.w / 2, z0: o.z - o.d / 2, z1: o.z + o.d / 2});

/**
 * What's wrong with the objects, to show the player: Map id -> message. A box in the building or in
 * the pasture, boxes on top of each other (the info area goes round things, so it's left out), a door
 * on the stretch of wall the pasture encloses.
 */
export function objectProblems(p) {
  const out = new Map(), boxes = (p.objects || []).filter(o => o.type !== "pasture" && o.type !== "info"), past = pastureOf(p);
  for (const o of boxes) {
    const r = rectOf(o), trough = o.type === "feedTrough" || o.type === "waterTrough";
    if (OBJECT_TYPES[o.type].indoors) continue;   // (the shop counter and the workshop belong inside)
    if (footprints(p).some(f => overlap(r, f, 0.01))) out.set(o.id, "It’s in the building");
    else if (trough) { if (past && !insidePoly(past.fence, o.x, o.z)) out.set(o.id, "The animals can’t reach it: put it inside the fence"); }
    else if (past && overlap(r, past.rect, 0.01)) out.set(o.id, "It’s in the pasture, behind the fence");
    // (the bale drop may lie over the feed pad, as it does to start with: one is solid, the other a trigger)
    else { const pair = q => [o.type, q.type].sort().join() === "bales,food", other = boxes.find(q => q !== o && !pair(q) && overlap(r, rectOf(q), 0.01)); if (other) out.set(o.id, `It’s on top of the ${OBJECT_TYPES[other.type].name.toLowerCase()}`); }
  }
  if (past) {
    const po = objectOf(p, "pasture"), L = past.L;
    const door = (p.windows || []).find(w => w.type === "door" && w.floor === 0 && w.wall === past.wall && w.pos * L > past.ea && w.pos * L < past.eb);
    if (door) out.set(po.id, "A door opens into the pasture: move the door or the pasture");
    else if (liveWings(p).some(w => overlap(w.rect, past.rect, 0.01))) out.set(po.id, "A wing stands in the pasture: move the wing or the pasture");
  }
  return out;
}

/** Is the point inside the polygon of posts [[x, y, z] ...] (seen from above)? */
export function insidePoly(poly, x, z) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, , zi] = poly[i], [xj, , zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
  }
  return c;
}
/** What the building lacks, for the player to read (no ids to hang it on): a kind with troughs that has none of one. */
/**
 * Where the animals can go into the building from the pasture: the pasture's doorway (unless it is off), and a door on the pasture's wall that is an empty
 * framed doorway (style "hole"): [{wall, s0, s1}]. Hens and the like have none.
 */
export function animalEntrances(p) {
  const pa = pastureOf(p), w = pa && wallsOf(p)[pa.wall];
  if (!pa || !w || !TROUGH_KINDS.includes(p.kind)) return [];
  const out = [];
  if (!pa.noGap) out.push({wall: pa.wall, s0: pa.mid - pa.gapW / 2, s1: pa.mid + pa.gapW / 2});
  for (const d of p.windows || []) {
    if (d.type !== "door" || d.floor !== 0 || d.wall !== pa.wall) continue;
    if ((d.style && d.style !== "default" ? d.style : p.doorStyle) !== "hole") continue;
    const [s0, s1] = openingSpan(d, w.L);
    out.push({wall: pa.wall, s0, s1});
  }
  return out;
}
export function objectWarnings(p) {
  const out = [];
  if (!TROUGH_KINDS.includes(p.kind)) return out;
  if (p.animalsInside !== false && objectOf(p, "pasture") && !animalEntrances(p).length)
    out.push("The animals stay outside: there is no open doorway on the pasture side. Turn the pasture's doorway on, or make a door there an empty framed doorway (style \"Open doorway, framed\").");
  for (const t of ["feedTrough", "waterTrough"]) if (!objectOf(p, t))
    out.push(t === "feedTrough" ? "No feed trough: the animals have nothing to eat from. Add one under Game objects." : "No water trough: the animals have nothing to drink from. Add one under Game objects.");
  return out;
}

/**
 * Where one more trough of a type can go: like the last one it has (size, look), moved sideways or along until it is inside the
 * fence and clear of the building and the other boxes; the same spot if nothing is free. Without a trough of the type: the type's own size,
 * in the middle of the pasture. {x, z, w, d, h, asset?, rot?} (no id or type).
 */
export function nextTroughSpot(p, type) {
  const list = objectsOf(p, type), last = list[list.length - 1], size = OBJECT_TYPES[type].size, pa = pastureOf(p);
  const from = last || (pa ? {x: (pa.rect.x0 + pa.rect.x1) / 2, z: (pa.rect.z0 + pa.rect.z1) / 2, w: size[0], d: size[1], h: size[2]} : {x: 0, z: 0, w: size[0], d: size[1], h: size[2]});
  const {x, z, w, d, h, asset, rot} = from, out = {type, x, z, w, d, h, ...(asset ? {asset} : {}), ...(rot ? {rot} : {})};
  const others = (p.objects || []).filter(o => o.type !== "pasture" && o.type !== "info").map(rectOf), feet = footprints(p);
  const free = (cx, cz) => {
    const r = rectOf({x: cx, z: cz, w, d});
    return !feet.some(f => overlap(r, f, 0.01)) && !others.some(f => overlap(r, f, 0.01)) && (!pa || insidePoly(pa.fence, cx, cz));
  };
  const gap = 0.3;
  if (!last && free(x, z)) return out;
  for (let k = 1; k <= 24; k++) for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
    const cx = round(x + dx * k * (dx ? w + gap : d + gap)), cz = round(z + dz * k * (dz ? d + gap : w + gap));
    if (free(cx, cz)) return {...out, x: cx, z: cz};
  }
  return out;
}
