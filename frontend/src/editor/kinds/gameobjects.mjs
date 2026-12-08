// Game objects that belong to no kind of building (docs/PLAN_MOD.md): a sleep point and a vehicle workshop can be put on any building.
// Each has its own export (the nodes and the placeable XML), where it goes to start with, and what the game needs to run it: a placeable
// type that has the right specializations. A kind that returns a plain placeable gets the game's own type (a farmhouse, a garage with a
// workshop); one with its own type, or a building with several of these, gets a type of the mod's own built on it (sharedPlaceable).
// Imports only the i3d writer and the layout helpers, never model.mjs; the core hands in the export context (see kinds/index.mjs).
import { tg, camera } from "../i3d.mjs";
import { wallsOf, openingSpan } from "../layout.mjs";
import { placeOnWall } from "../places.mjs";
import { objectOf, boxOf, iconOf, boxFrom } from "../objects.mjs";
import { functionOf } from "../functions/index.mjs";
import { shopScene, shopDefaults } from "./vehicleshop.mjs";
import { intakeScene, intakeDefaults } from "./grainintake.mjs";
import { pumpScene, pumpDefaults } from "./fuelpump.mjs";
import { palletScene, palletDefaults } from "./palletshop.mjs";

/**
 * The nodes with the given names (at any depth) turned round the Y axis, about the point [cx, cz], by deg degrees (as three.js turns: x' = x cos + z sin, z' = -x sin + z cos): each is put in a group at
 * the point that is turned, with a group inside it that moves the node back (translation minus the point), so the node keeps its own coordinates and turns with everything it has under it. Used for an
 * object that is turned (a mod's game objects, o.turn): its nodes are made for the unturned box and turned afterwards. No turn: the same nodes.
 */
export function turnNodes(nodes, names, [cx, cz], deg) {
  if (!deg || !names.length) return nodes;
  const set = new Set(names);
  const wrap = n => tg(`${n.name}Turn`, [cx, 0, cz], [tg(`${n.name}Off`, [-cx, 0, -cz], [n])], {rotation: [0, deg, 0]});
  const walk = list => list.map(n => (set.has(n.name) ? wrap(n) : n.children.length ? {...n, children: walk(n.children)} : n));
  return walk(nodes);
}

/** The specializations each of the game's placeable types has of its own on top of simplePlaceable (sdk/xmlDoku/placeableTypes.xml). */
const GAME_TYPES = {
  farmhouse: ["farmhouse", "wardrobe", "cartridgePlayer", "npcSpot"],
  garageWorkshopSolarPanels: ["workshop", "solarPanels", "incomePerHour"],
  sellingStation: ["sellingStation"],
  buyingStation: ["buyingStation"],
  warehouse: ["sellingStation", "palletBuyingStation"],
};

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

/**
 * The shared objects, in the order their nodes are written. types: the object types it owns (editor/functions/index.mjs, where objects.mjs SHARED_GROUPS comes from too); has(p): the building has it;
 * scene(c): its nodes and XML; defaults(p): where new ones go; gameType: the game's placeable type that has what it needs (null: the game has none, the mod defines one),
 * with its specializations (the ones that type adds to simplePlaceable); fn: the shop function. A kind that uses the same object types for its own thing says so in
 * kind.handles, and the shared export leaves it alone.
 */
export const SHARED = {
  // parts: for each object type the nodes of its box (by name) that turn with it (turnNodes): the sleep point's spawn point and camera come from the building, so they stay
  sleep: {parts: {sleep: ["sleepingTrigger", "sleepTriggerMarker"]}, types: functionOf("sleep").types, has: p => !!objectOf(p, "sleep") || (p.items || []).some(it => it.type === "sleeppoint"), scene: sleepScene, defaults: sleepDefaults,
    gameType: functionOf("sleep").gameType, specializations: GAME_TYPES.farmhouse, fn: "$l10n_function_farmHouse", name: "SleepPoint",
    note: `Sleep point: use <placeable type="farmhouse" ...> so the player can sleep here, as in the base game's farmhouses.`},
  workshop: {parts: {workshop: ["vehicleTrigger", "playerTrigger", "markerWrench"]}, types: functionOf("workshop").types, has: p => !!objectOf(p, "workshop"), scene: workshopScene, defaults: workshopDefaults,
    gameType: functionOf("workshop").gameType, specializations: GAME_TYPES.garageWorkshopSolarPanels, fn: "$l10n_function_workshop", name: "Workshop",
    note: `Vehicle workshop: use <placeable type="garageWorkshopSolarPanels" ...>, as in the base game's garages with a workshop.`},
  // a shop counter and a delivery place: the player buys vehicles (kinds/vehicleshop.mjs); the game has no type for it, so the mod defines one
  vehicleshop: {parts: {counter: ["shopTrigger", "markerShop"], spawn: ["vehicleSpawnStart01"]}, types: functionOf("vehicleshop").types, has: p => !!objectOf(p, "counter") && !!objectOf(p, "spawn"), scene: shopScene, defaults: shopDefaults,
    gameType: functionOf("vehicleshop").gameType, specializations: ["vehicleBuyingStation"], fn: null, name: "VehicleShop",
    note: `Vehicle shop: add the placeable type to your modDesc.xml (<placeableTypes>, parent simplePlaceable, specialization vehicleBuyingStation).`},
  // the game's unload station and the selling station that buys the grain tipped in it (kinds/grainintake.mjs); the game's own type for it is sellingStation
  intake: {parts: {intake: ["unloadStationTrailer"]}, types: functionOf("intake").types, has: p => !!objectOf(p, "intake"), scene: intakeScene, defaults: intakeDefaults,
    gameType: functionOf("intake").gameType, specializations: GAME_TYPES.sellingStation, fn: null, name: "Intake",
    note: `Grain intake: use <placeable type="sellingStation" ...> with canBeSold and showInStore false for a map to place, as the base game's selling points (mapUS/sellingPoints).`},
  // the fuel area: the game's own gas station is a buyingStation (kinds/fuelpump.mjs)
  pump: {parts: {pump: ["gasStationTrigger", "mapPosition"]}, types: functionOf("pump").types, has: p => !!objectOf(p, "pump"), scene: pumpScene, defaults: pumpDefaults,
    gameType: functionOf("pump").gameType, specializations: GAME_TYPES.buyingStation, fn: null, name: "FuelPump",
    note: `Fuel area: use <placeable type="buyingStation" ...> with canBeSold and showInStore false for a map to place, as the base game's gasStation (mapUS/sellingPoints).`},
  // the pallet shop: the game's warehouse is a sellingStation with a palletBuyingStation (kinds/palletshop.mjs)
  warehouse: {parts: {palletcounter: ["palletBuyingActivationTrigger", "palletBuyingActivationTriggerMarker"], palletspawn: ["palletSpawner"], unload: ["unloadTrigger", "unloadTriggerMarker", "unloadTriggerAINode", "palletTrigger"]}, types: functionOf("warehouse").types, has: p => !!objectOf(p, "palletcounter") && !!objectOf(p, "palletspawn") && !!objectOf(p, "unload"), scene: palletScene, defaults: palletDefaults,
    gameType: functionOf("warehouse").gameType, specializations: GAME_TYPES.warehouse, fn: null, name: "PalletShop",
    note: `Pallet shop: use <placeable type="warehouse" ...>: a selling station with a pallet buying station, as the base game's warehouses (mapEU/warehouseEU, mapAS/warehouseAS).`},
};
/** The shared objects (ids) the building has, except those its kind uses the object types of for its own (kind.handles). */
export const sharedOf = (p, kind = null) => Object.keys(SHARED).filter(id => !(kind && (kind.handles || []).some(t => SHARED[id].types.includes(t))) && SHARED[id].has(p));
/** Where a new shared object of a type goes (a list with one box, or none). */
export const sharedDefaults = (p, type) => {
  const id = Object.keys(SHARED).find(k => SHARED[k].types.includes(type));
  return id ? SHARED[id].defaults(p).filter(o => o.type === type) : [];
};

/**
 * One <triggerMarkers> and one <hotspots> in the placeable XML: the game reads only the first of each, so the ones that several objects (or a kind and an object) each write
 * are merged into the first, with every entry in order.
 */
export function mergeContainers(xml, tags = ["triggerMarkers", "hotspots", "sellingStation"]) {
  for (const tag of tags) {
    // (the first one's own tag, with its attributes, is kept: a selling station has some; the others' children are moved into it)
    const re = new RegExp(`[ \\t]*(<${tag}\\b[^>]*>)([\\s\\S]*?)</${tag}>[ \\t]*\\n?`, "g"), found = [...xml.matchAll(re)];
    if (found.length < 2) continue;
    const entries = found.map(m => m[2].replace(/^\s*\n/, "").replace(/\s+$/, "")).filter(Boolean).join("\n");
    let first = true;
    xml = xml.replace(re, () => { if (!first) return ""; first = false; return `    ${found[0][1]}\n${entries}\n    </${tag}>\n`; });
  }
  return xml;
}

/** The nodes and XML of the shared objects the building has, merged. c: the export context. */
export function sharedScene(c) {
  const out = {nodes: [], xml: "", areas: []};
  for (const t of sharedOf(c.p, c.kind)) {
    const s = SHARED[t].scene(c);
    // (an object that is turned: its nodes turn about its middle)
    for (const [type, names] of Object.entries(SHARED[t].parts || {})) { const o = objectOf(c.p, type); if (o && o.turn) s.nodes = turnNodes(s.nodes, names, [o.x, o.z], o.turn); }
    out.nodes.push(...s.nodes); out.xml += s.xml; out.areas.push(...s.areas);
  }
  return out;
}

/**
 * The placeable the building exports: what the kind says (base: {type, fn, shop, note}) with the shared objects added. -> {...base, modType}
 * where modType is a type the modDesc must define ({name, parent, specializations}) or null. A plain simplePlaceable with one shared object is the game's own
 * type for it; otherwise the type is the mod's (`<mod>.<name>`), built on the kind's type with the specializations it does not have.
 * mod: the mod's name (the game puts it in front of a type the mod defines); left out, the type is named without it (the snippet).
 */
export function sharedPlaceable(p, base, mod = "", kind = null) {
  const has = sharedOf(p, kind), extra = base.extraSpecializations || [];   // (extra: what the kind needs on top of its own type, with extraName in the name of the type)
  if (!has.length && !extra.length) return {...base, modType: null};
  const fns = [...new Set([].concat(base.fn).filter(f => f !== "$l10n_function_decoration").concat(has.map(t => SHARED[t].fn)).filter(Boolean))];
  if (!fns.length) fns.push("$l10n_function_decoration");
  const notes = [base.note, ...has.map(t => SHARED[t].note)].filter(Boolean);
  if (has.length === 1 && base.type === "simplePlaceable" && SHARED[has[0]].gameType) return {...base, type: SHARED[has[0]].gameType, fn: fns, note: SHARED[has[0]].note, modType: null};
  const local = base.type.split(".").pop();   // (a type the kind defines for the mod is `<mod>.<name>`)
  const have = new Set(GAME_TYPES[base.type] || []);
  const specializations = [...new Set([...extra, ...has.flatMap(t => SHARED[t].specializations)])].filter(s => !have.has(s));
  const name = local.replace(/[^A-Za-z0-9]/g, "") + "With" + [base.extraName, ...has.map(t => SHARED[t].name)].filter(Boolean).join("And");
  const modType = {name, parent: base.type, specializations};
  return {...base, type: mod ? `${mod}.${name}` : name, fn: fns, note: notes.join(" "), modType};
}
