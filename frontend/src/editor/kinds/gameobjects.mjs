// Game objects that belong to no kind of building (docs/PLAN_MOD.md): a sleep point and a vehicle workshop can be put on any building.
// Each has its own export (the nodes and the placeable XML), where it goes to start with, and what the game needs to run it: a placeable
// type that has the right specializations. A kind that returns a plain placeable gets the game's own type (a farmhouse, a garage with a
// workshop); one with its own type, or a building with several of these, gets a type of the mod's own built on it (sharedPlaceable).
// Imports only the i3d writer and the layout helpers, never model.mjs; the core hands in the export context (see kinds/index.mjs).
import { tg } from "../i3d.mjs";
import { objectOf } from "../objects.mjs";
import { FUNCTIONS } from "../functions/index.mjs";
import { EXPORTS } from "../functions/exports.mjs";
import { GAME_TYPES } from "../functions/gametypes.mjs";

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

/**
 * The shared objects, in the order their nodes are written. types: the object types it owns (editor/functions/index.mjs, where objects.mjs SHARED_GROUPS comes from too); has(p): the building has it;
 * scene(c): its nodes and XML; defaults(p): where new ones go; gameType: the game's placeable type that has what it needs (null: the game has none, the mod defines one),
 * with its specializations (the ones that type adds to simplePlaceable); fn: the shop function. A kind that uses the same object types for its own thing says so in
 * kind.handles, and the shared export leaves it alone.
 */
export const SHARED = Object.fromEntries(FUNCTIONS.map(f => [f.id, {...EXPORTS[f.id], types: f.types, gameType: f.gameType}]));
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
  const has = sharedOf(p, kind), moreOf = has.flatMap(t => (SHARED[t].extra ? SHARED[t].extra(p) : [])), extra = [...(base.extraSpecializations || []), ...moreOf];   // (a function can need a specialization its game type has not, e.g. the tank's info box)   // (extra: what the kind needs on top of its own type, with extraName in the name of the type)
  if (!has.length && !extra.length) return {...base, modType: null};
  const fns = [...new Set([].concat(base.fn).filter(f => f !== "$l10n_function_decoration").concat(has.map(t => SHARED[t].fn)).filter(Boolean))];
  if (!fns.length) fns.push("$l10n_function_decoration");
  const notes = [base.note, ...has.map(t => SHARED[t].note)].filter(Boolean);
  if (has.length === 1 && base.type === "simplePlaceable" && SHARED[has[0]].gameType && !moreOf.length) return {...base, type: SHARED[has[0]].gameType, fn: fns, note: SHARED[has[0]].note, modType: null};
  const local = base.type.split(".").pop();   // (a type the kind defines for the mod is `<mod>.<name>`)
  const have = new Set(GAME_TYPES[base.type] || []);
  const specializations = [...new Set([...extra, ...has.flatMap(t => SHARED[t].specializations)])].filter(s => !have.has(s));
  const name = local.replace(/[^A-Za-z0-9]/g, "") + "With" + [base.extraName, ...has.map(t => SHARED[t].name)].filter(Boolean).join("And");
  const modType = {name, parent: base.type, specializations};
  return {...base, type: mod ? `${mod}.${name}` : name, fn: fns, note: notes.join(" "), modType};
}
