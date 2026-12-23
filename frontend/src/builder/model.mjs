// The modeller (docs/PLAN_BUILDER.md), step 1: a project is a list of parts built from primitives (box, cylinder, cone, ball, pipe, bent pipe), each with its base at
// x, y, z, turned about its own middle (rotX, rotZ, then rotY last: R = Ry * Rx * Rz), with a colour. This file is the model: sanitize, a mesh per part and the i3d export.
// Pure, no DOM. It imports the i3d writer only, never the house editor (editor.mjs, model.mjs): the two views share the export code, not each other.
import { I3dDoc, tg, shape, boxMesh, v3 } from "../editor/i3d.mjs";
import { scaleAlong, scaleVertices } from "./meshEdit.mjs";
import { planeMesh, hoodMesh, cleanMesh, meshGeometry, meshFaceIds, meshBounds, meshFromGeometry, planarUv } from "./mesh.mjs";

export const FORMAT = "fs25-builder", VERSION = 1, MAX_PARTS = 200, MAX_MATERIALS = 32, MAX_GROUPS = 64;
export const SHAPES = ["box", "cylinder", "cone", "sphere", "pipe", "bend", "mesh"];
const DEFAULT_COLOR = "#9aa3a8";

const num = (v, d) => { v = +v; return Number.isFinite(v) ? v : d; };
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const round = v => Math.round(v * 1000) / 1000;
const text = (s, d) => (typeof s === "string" ? s.replace(/[<>"&'\u0000-\u001f]/g, "").trim().slice(0, 60) : "") || d;
const unit = (v, d) => round(clamp(num(v, d), 0, 1));
const color = c => (typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c) ? c.toLowerCase() : DEFAULT_COLOR);

/** A part as the model keeps it: known shape, every number in range. id: its place in the list. */
function cleanPart(raw, id) {
  const turn = v => round(((num(v, 0) % 360) + 540) % 360 - 180);   // (-180, 180]
  const part = {
    id, name: text(raw.name, `part${id}`), shape: SHAPES.includes(raw.shape) ? raw.shape : "box",
    x: round(clamp(num(raw.x, 0), -200, 200)), y: round(clamp(num(raw.y, 0), -10, 100)), z: round(clamp(num(raw.z, 0), -200, 200)),
    rotX: turn(raw.rotX), rotY: turn(raw.rotY), rotZ: turn(raw.rotZ),
    w: round(clamp(num(raw.w, 1), 0.01, 50)), h: round(clamp(num(raw.h, 1), 0.01, 50)), d: round(clamp(num(raw.d, 1), 0.01, 50)),
    r: round(clamp(num(raw.r, 0.5), 0.01, 25)), seg: Math.round(clamp(num(raw.seg, 16), 6, 64)),
    color: color(raw.color),
    faces: {}, faceRot: {}, faceUv: {}, collision: raw.collision !== false,
  };
  // anchor: the side of the part that stands on a face it was put on ({axis: 0 x, 1 y, 2 z of the part, side: -1 or 1}); a size change keeps that side where it is (updatePart). A round part has its base only.
  const an = raw.anchor;
  if (an && [0, 1, 2].includes(an.axis) && (an.side === 1 || an.side === -1) && (part.shape === "box" || (an.axis === 1 && part.shape !== "mesh"))) part.anchor = {axis: an.axis, side: an.side};
  if (part.shape === "pipe" || part.shape === "bend") part.t = round(Math.min(clamp(num(raw.t, 0.05), 0.005, 25), part.r * 0.9));   // (the wall leaves a hole)
  if (part.shape === "bend") {
    part.bendR = round(clamp(num(raw.bendR, 1), part.r * 1.1, 50)); part.bendA = round(clamp(num(raw.bendA, 90), 5, 180));
    part.h = round(clamp((part.bendR + part.r) * (part.bendA >= 90 ? 1 : Math.sin(part.bendA * Math.PI / 180)), 0.01, 100));   // (its real height: the turn is about h/2)
  }
  if (part.shape === "mesh") {   // (its own vertices and faces; the size is what they cover, h up from y = 0, which is where meshEdit keeps the mesh)
    part.mesh = cleanMesh(raw.mesh);
    const b = meshBounds(part.mesh);
    part.w = round(clamp(b.max[0] - b.min[0], 0.01, 1000)); part.d = round(clamp(b.max[2] - b.min[2], 0.01, 1000)); part.h = round(clamp(b.max[1], 0.01, 1000));
    // the shape and size it was made from (toMeshPart), so that it can go back (shapeBack)
    if (raw.from && SHAPES.includes(raw.from.shape) && raw.from.shape !== "mesh") {
      const f = cleanPart({...raw.from}, id), o = k => (raw.from[k] && typeof raw.from[k] === "object" ? raw.from[k] : {});
      part.from = {shape: f.shape, w: f.w, h: f.h, d: f.d, r: f.r, seg: f.seg, faces: o("faces"), faceRot: o("faceRot"), faceUv: o("faceUv")};
      for (const k of ["t", "bendR", "bendA"]) if (f[k] !== undefined) part.from[k] = f[k];
    }
  }
  if (part.shape === "sphere") part.h = round(clamp(part.r * 2, 0.01, 50));   // (a ball is turned about its middle, which is r up: h is what placedMesh and groundPart use)
  return part;
}

/** The faces a shape has, in the order its mesh draws them: box -x +x -y +y -z +z (two triangles each), cylinder side, bottom, top, cone side, bottom, ball one surface. */
const BOX_FACES = [["nx", "Left (-x)"], ["px", "Right (+x)"], ["ny", "Bottom (-y)"], ["py", "Top (+y)"], ["nz", "Back (-z)"], ["pz", "Front (+z)"]];
const CYLINDER_FACES = [["side", "Side"], ["bottom", "Bottom"], ["top", "Top"]];
const CONE_FACES = [["side", "Side"], ["bottom", "Bottom"]];
const SPHERE_FACES = [["surface", "Surface"]];
const PIPE_FACES = [["outer", "Outside"], ["inner", "Inside"], ["top", "Top"], ["bottom", "Bottom"]];
const BEND_FACES = [["outer", "Outside"], ["inner", "Inside"], ["start", "Start"], ["end", "End"]];
/** A mesh part's faces are named "f" + their id (stable: a face keeps its material when others are added or go). */
const meshFacesOf = part => (part.mesh ? part.mesh.f : []).map(f => [`f${f.id}`, `Face ${f.id}`]);
const facesOf = (shape, part) => (shape === "mesh" ? meshFacesOf(part) : ({cylinder: CYLINDER_FACES, cone: CONE_FACES, sphere: SPHERE_FACES, pipe: PIPE_FACES, bend: BEND_FACES}[shape] || BOX_FACES));
export const partFaces = part => facesOf(part.shape, part).map(([id, label]) => ({id, label}));

/** For each triangle of partMesh(part) the face it is on. */
export function faceOfTriangle(part) {
  if (part.shape === "mesh") return meshFaceIds(part.mesh).map(id => `f${id}`);
  if (part.shape === "cylinder") return [...Array(part.seg * 2).fill("side"), ...Array(part.seg).fill("bottom"), ...Array(part.seg).fill("top")];
  if (part.shape === "cone") return [...Array(part.seg).fill("side"), ...Array(part.seg).fill("bottom")];
  if (part.shape === "pipe") return ["outer", "inner", "top", "bottom"].flatMap(f => Array(part.seg * 2).fill(f));
  if (part.shape === "bend") { const n = bendSteps(part.seg, part.bendA) * part.seg * 2; return [...Array(n).fill("outer"), ...Array(n).fill("inner"), ...Array(part.seg * 2).fill("start"), ...Array(part.seg * 2).fill("end")]; }
  if (part.shape === "sphere") return Array(part.seg * (sphereRings(part.seg) * 2 - 2)).fill("surface");
  return BOX_FACES.flatMap(([id]) => [id, id]);
}

/** The faces of a part keep only what exists: a face its shape has, pointing at a material row that exists. */
function cleanFaces(part, raw, materialIds) {
  const out = {}, has = new Set(facesOf(part.shape, part).map(f => f[0]));
  if (raw && typeof raw === "object" && !Array.isArray(raw)) for (const [f, m] of Object.entries(raw)) if (has.has(f) && typeof m === "number" && materialIds.has(m)) out[f] = m;
  return out;
}

/** The quarter turns of faces' textures: {faceId: 90 | 180 | 270}, only for faces the shape has (0 is the same as none). */
function cleanRot(part, raw) {
  const out = {}, has = new Set(facesOf(part.shape, part).map(f => f[0]));
  if (raw && typeof raw === "object" && !Array.isArray(raw)) for (const [f, d] of Object.entries(raw)) if (has.has(f) && (d === 90 || d === 180 || d === 270)) out[f] = d;
  return out;
}

const UV_DEFAULT = {du: 0, dv: 0, su: 1, sv: 1, rot: 0};
/** The uv edits of faces: {faceId: {du, dv (moves, in repeats of the texture), su, sv (scales, not 0, a negative one mirrors), rot (degrees)}}, only what differs from none, only for faces the shape has. */
function cleanFaceUv(part, raw) {
  const out = {}, has = new Set(facesOf(part.shape, part).map(f => f[0]));
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  for (const [f, e] of Object.entries(raw)) {
    if (!has.has(f) || !e || typeof e !== "object") continue;
    const scale = v => { v = num(v, 1); return v === 0 ? 1 : round(clamp(v, -20, 20)); };
    const c = {du: round(clamp(num(e.du, 0), -30, 30)), dv: round(clamp(num(e.dv, 0), -30, 30)), su: scale(e.su), sv: scale(e.sv), rot: round(((num(e.rot, 0) % 360) + 360) % 360)}, kept = {};
    for (const k of Object.keys(UV_DEFAULT)) if (c[k] !== UV_DEFAULT[k]) kept[k] = c[k];
    // c: the offsets of single corners ({cornerNumber: [du, dv]}, the number counts the corners of the face in the order the window draws them), on top of the face's own edit
    const corners = {};
    if (e.c && typeof e.c === "object" && !Array.isArray(e.c)) for (const [k, o] of Object.entries(e.c)) {
      if (!/^\d{1,3}$/.test(k) || !Array.isArray(o) || o.length !== 2) continue;
      const d = [round(clamp(num(o[0], 0), -30, 30)), round(clamp(num(o[1], 0), -30, 30))];
      if (d[0] !== 0 || d[1] !== 0) corners[Number(k)] = d;
    }
    if (Object.keys(corners).length) kept.c = corners;
    if (Object.keys(kept).length) out[f] = kept;
  }
  return out;
}

/** A row's texture: one of the user's saved textures (a plain id), the real size of one repeat in metres and fit (the picture once over each whole face, for a logo or a sign: the size is not used); null for colour only. */
function cleanTexture(t) {
  if (!t || typeof t !== "object" || typeof t.id !== "string" || !/^[a-z0-9]{1,64}$/.test(t.id)) return null;
  const meters = round(num(t.meters, 1));
  return {id: t.id, meters: meters > 0 ? Math.min(100, meters) : 1, fit: t.fit === true};
}

/** Material rows: {id, name, color, texture, smoothness (0-1, how shiny: the game's specular map red), metalness (0-1), tint (a realistic material: its picture times the colour), roughness (a realistic material: a factor 0-2 on its roughness map, 1 = as it is), occlusion (a realistic material: how much of its ambient occlusion map shows, 0-1)}, ids kept when they are whole numbers and not taken, else the next free; at most MAX_MATERIALS. */
function cleanMaterials(raw) {
  const rows = (Array.isArray(raw) ? raw : []).filter(m => m && typeof m === "object" && !Array.isArray(m)).slice(0, MAX_MATERIALS), used = new Set(), out = [];
  for (const m of rows) {
    const id = Number.isInteger(m.id) && m.id > 0 && !used.has(m.id) ? m.id : Math.max(0, ...used) + 1;
    used.add(id); out.push({id, name: text(m.name, `material${id}`), color: color(m.color), texture: cleanTexture(m.texture), smoothness: unit(m.smoothness, 0.3), metalness: unit(m.metalness, 0), tint: m.tint === true, roughness: round(clamp(num(m.roughness, 1), 0, 2)), occlusion: unit(m.occlusion, 1), dirt: round(clamp(num(m.dirt, 0), 0, 10)), moss: round(clamp(num(m.moss, 0), 0, 10)), rust: round(clamp(num(m.rust, 0), 0, 10))});   // (dirt, moss: how many metres up the game's dirt and moss reach on faces in this material, 0 none: weatherMask.mjs)
  }
  return out;
}

/** The item (in My items) this project was last saved as: {id}, or null. The next "Save as item" replaces that item's files instead of making another. */
function cleanItem(raw) {
  return raw && typeof raw === "object" && !Array.isArray(raw) && typeof raw.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(raw.id) ? {id: raw.id} : null;
}

/** The project as it can be kept and built: bad input becomes an empty project, the rest is cleaned (ids 1.. in order, at most MAX_PARTS). */
/** Groups (folders of parts with a name): {id, name}, ids kept when they are whole numbers and not taken (they stay when another group goes), else the next free; at most MAX_GROUPS. */
function cleanGroups(raw) {
  const rows = (Array.isArray(raw) ? raw : []).filter(g => g && typeof g === "object" && !Array.isArray(g)).slice(0, MAX_GROUPS), used = new Set(), out = [];
  for (const g of rows) {
    const id = Number.isInteger(g.id) && g.id > 0 && !used.has(g.id) ? g.id : Math.max(0, ...used) + 1;
    used.add(id); out.push({id, name: text(g.name, `group${String(id).padStart(2, "0")}`), ...(g.hidden === true ? {hidden: true} : {})});
  }
  return out;
}

export function sanitize(raw) {
  const o = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const parts = (Array.isArray(o.parts) ? o.parts : []).filter(p => p && typeof p === "object" && !Array.isArray(p)).slice(0, MAX_PARTS);
  const materials = cleanMaterials(o.materials), ids = new Set(materials.map(m => m.id)), groups = cleanGroups(o.groups), groupIds = new Set(groups.map(g => g.id));
  return {format: FORMAT, version: VERSION, kind: "prop", item: cleanItem(o.item), materials, groups, parts: parts.map((p, k) => { const c = cleanPart(p, k + 1); if (groupIds.has(p.group)) c.group = p.group; if (p.hidden === true) c.hidden = true; c.faces = cleanFaces(c, p.faces, ids); c.faceRot = cleanRot(c, p.faceRot); c.faceUv = cleanFaceUv(c, p.faceUv); return c; })};
}

/** An earlier or later state (undo, redo) with the item the prop has now: the link to the item it was saved as is not an edit, so it is not undone. */
export function withItemOf(target, current) {
  return {...target, item: current && current.item ? {...current.item} : null};
}

/** The colour a face is drawn in: its material row's if it has one, else the part's own. */
export function faceColor(model, part, faceId) {
  const m = part.faces[faceId] && model.materials.find(x => x.id === part.faces[faceId]);
  return m ? m.color : part.color;
}

/** The material row a face is drawn in, or null (the part's own colour). */
export function faceMaterial(model, part, faceId) {
  return (part.faces[faceId] && model.materials.find(x => x.id === part.faces[faceId])) || null;
}

const MAX_UV = 30;   // (the game wants uvs inside [-32, 32])

/** Points [[u, v], ...] moved, scaled and turned as the uv edit t says ({du, dv, su, sv, rot}, what is missing is none): scaled and then turned anticlockwise (degrees) about the middle of the points, then moved. */
export function transformUv(points, t = {}) {
  const {du, dv, su, sv, rot} = {...UV_DEFAULT, ...t}, lo = [0, 1].map(k => Math.min(...points.map(p => p[k]))), hi = [0, 1].map(k => Math.max(...points.map(p => p[k])));
  const cu = (lo[0] + hi[0]) / 2, cv = (lo[1] + hi[1]) / 2, a = rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return points.map(([u, v]) => { const x = (u - cu) * su, y = (v - cv) * sv; return [cu + du + x * c - y * s, cv + dv + x * s + y * c]; });
}

/** The corners of an island as the window draws them and the game gets them: the face's own edit (transformUv), then the offsets of single corners (t.c). */
export function faceUvPoints(points, t = {}) {
  const pts = transformUv(points, t), c = t.c || {};
  return pts.map((q, k) => (c[k] ? [q[0] + c[k][0], q[1] + c[k][1]] : q));
}

/** The project with the offset of one corner (its number in the face) set to [du, dv], or taken away with null; the rest of the face's uv edit stays. */
export function setFaceUvCorner(model, partId, faceId, corner, offset) {
  const m = sanitize(model), p = m.parts.find(q => q.id === partId), c = {...((p && p.faceUv[faceId] && p.faceUv[faceId].c) || {})};
  if (offset) c[corner] = offset; else delete c[corner];
  return setFaceUv(m, partId, faceId, {c});
}

const MARGIN = 0.002;   // (of the texture: the layout stays a little inside 0..1)
/**
 * The faces faceIds of a part laid out side by side on the texture, like unwrapping in Blender: every one of them that has a material with a texture of repeats (not a picture that fits the face)
 * gets a place of its own in the first repeat, all at the same scale (the real sizes of the faces keep their proportions), the whole layout filling the texture. A face's own uv edit is replaced
 * (its quarter turn, faceRot, stays). Other faces and faces not in faceIds are not touched. The faces are packed in rows, the tallest first, with a small gap.
 */
export function layoutFaceUvs(model, partId, faceIds, {gap = 0.03} = {}) {
  const m = sanitize(model), part = m.parts.find(p => p.id === partId);
  if (!part) return m;
  const items = [];
  for (const f of new Set(faceIds)) {
    const row = faceMaterial(m, part, f);
    if (!row || !row.texture || row.texture.fit || !partFaces(part).some(x => x.id === f)) continue;
    const {base} = faceUvIsland(m, part, f);
    if (!base.length) continue;
    const lo = [0, 1].map(k => Math.min(...base.map(q => q[k]))), hi = [0, 1].map(k => Math.max(...base.map(q => q[k])));
    items.push({f, lo, w: Math.max(hi[0] - lo[0], 1e-6), h: Math.max(hi[1] - lo[1], 1e-6)});
  }
  if (!items.length) return m;
  const area = items.reduce((a, i) => a + i.w * i.h, 0), W = Math.max(Math.max(...items.map(i => i.w)), Math.sqrt(area * 1.2)), g = gap * W;
  items.sort((a, b) => b.h - a.h);
  let x = 0, y = 0, rowH = 0, usedW = 0;
  for (const i of items) {
    if (x > 0 && x + i.w > W + 1e-9) { y += rowH + g; x = 0; rowH = 0; }
    i.x = x; i.y = y; x += i.w + g; rowH = Math.max(rowH, i.h); usedW = Math.max(usedW, i.x + i.w);
  }
  const extent = Math.max(usedW, y + rowH), s = (1 - 2 * MARGIN) / extent, faceUv = {...part.faceUv};   // (a little inside 0..1: the numbers are kept to a thousandth, and a face below 0 would be moved a whole repeat)
  for (const i of items) {
    const cx = i.lo[0] + i.w / 2, cy = i.lo[1] + i.h / 2;   // (the face's edit scales about the middle of its box)
    faceUv[i.f] = {du: MARGIN + i.x * s - (cx + (i.lo[0] - cx) * s), dv: MARGIN + i.y * s - (cy + (i.lo[1] - cy) * s), su: s, sv: s};
  }
  return sanitize({...m, parts: m.parts.map(p => (p.id === partId ? {...p, faceUv} : p))});
}

/** The project with the faces faceIds of a part given material materialId (null: the part's colour). */
export function setFacesMaterial(model, partId, faceIds, materialId) {
  const m = sanitize(model), part = m.parts.find(p => p.id === partId);
  if (!part) return m;
  const has = new Set(partFaces(part).map(f => f.id)), faces = {...part.faces};
  for (const f of faceIds) { if (!has.has(f)) continue; if (materialId === null) delete faces[f]; else faces[f] = materialId; }
  return sanitize({...m, parts: m.parts.map(p => (p.id === partId ? {...p, faces} : p))});
}

/**
 * The faces faceIds of a part (those with a texture of repeats; others are left alone) moved by (du, dv), scaled by s and turned by rot degrees (anticlockwise) as one body, about `centre` ([u, v], the middle
 * of the group): every corner of every face goes where that transform puts it, however the face was edited before. Each face's own edit stays of the same kind: its scales are multiplied by s, its turn
 * grows by rot, its middle is carried round the centre (moved and scaled), its corner offsets are scaled and turned.
 */
export function groupUvTransform(model, partId, faceIds, {du = 0, dv = 0, s = 1, rot = 0, centre = [0, 0]} = {}) {
  const m = sanitize(model), part = m.parts.find(p => p.id === partId);
  if (!part || (!du && !dv && s === 1 && !rot)) return m;
  const a = rot * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), faceUv = {...part.faceUv};
  let any = false;
  for (const f of new Set(faceIds)) {
    const row = faceMaterial(m, part, f);
    if (!row || !row.texture || row.texture.fit || !partFaces(part).some(x => x.id === f)) continue;
    const {base} = faceUvIsland(m, part, f);
    if (!base.length) continue;
    any = true;
    const lo = [0, 1].map(k => Math.min(...base.map(q => q[k]))), hi = [0, 1].map(k => Math.max(...base.map(q => q[k]))), c0 = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2];
    const t = {du: 0, dv: 0, su: 1, sv: 1, rot: 0, ...(part.faceUv[f] || {})};
    const q = [c0[0] + t.du - centre[0], c0[1] + t.dv - centre[1]];   // (where the face's middle is now, from the centre of the group)
    const next = {du: centre[0] + s * (q[0] * cs - q[1] * sn) + du - c0[0], dv: centre[1] + s * (q[0] * sn + q[1] * cs) + dv - c0[1], su: t.su * s, sv: t.sv * s, rot: t.rot + rot};
    if (t.c) next.c = Object.fromEntries(Object.entries(t.c).map(([k, o]) => [k, [s * (o[0] * cs - o[1] * sn), s * (o[0] * sn + o[1] * cs)]]));
    faceUv[f] = next;
  }
  return any ? sanitize({...m, parts: m.parts.map(p => (p.id === partId ? {...p, faceUv} : p))}) : m;
}

/** The box round the faces' corners as the window draws them (each face's own edit and corner offsets): {lo: [u, v], hi: [u, v]}, null for no face with a texture of repeats. */
export function groupUvBox(model, partId, faceIds) {
  const m = sanitize(model), part = m.parts.find(p => p.id === partId), all = [];
  if (!part) return null;
  for (const f of new Set(faceIds)) {
    const row = faceMaterial(m, part, f);
    if (!row || !row.texture || row.texture.fit || !partFaces(part).some(x => x.id === f)) continue;
    all.push(...faceUvPoints(faceUvIsland(m, part, f).base, part.faceUv[f] || {}));
  }
  if (!all.length) return null;
  return {lo: [0, 1].map(k => Math.min(...all.map(q => q[k]))), hi: [0, 1].map(k => Math.max(...all.map(q => q[k])))};
}

/** The face's place on the texture without the user's edits: {base: [[u, v], ...] one for each vertex of the face, tris: [[i, j, k], ...] indices into base}. What the UV window frames and edits. */
export function faceUvIsland(model, part, faceId) {
  const g = partMesh(part), uv = partUv(model, part, {plain: true}), names = faceOfTriangle(part), at = new Map(), base = [], tris = [];
  names.forEach((f, t) => {
    if (f !== faceId) return;
    tris.push([0, 1, 2].map(k => { const v = g.i[t * 3 + k]; if (!at.has(v)) { at.set(v, base.length); base.push([uv[v * 2], uv[v * 2 + 1]]); } return at.get(v); }));
  });
  return {base, tris};
}

/** The project with the uv edit of face faceId of part partId changed by patch ({du, dv, su, sv, rot}, merged into what it has; a value that is the default is dropped). */
export function setFaceUv(model, partId, faceId, patch) {
  const m = sanitize(model);
  return sanitize({...m, parts: m.parts.map(p => p.id !== partId ? p : {...p, faceUv: {...p.faceUv, [faceId]: {...p.faceUv[faceId], ...patch}}})});
}

/**
 * The uvs of a part's mesh (partMesh order, in its own frame: turning does not change them). A face drawn in a textured material gets uvs in
 * repeats, from its real size in metres: u along the face as seen from outside (left to right), v up (the wall's y; on a cap, away from you),
 * starting at 0 in the face's corner; a face too big for the limit is scaled down to fit. Other faces keep the mesh's own uvs.
 */
export function partUv(model, part, {plain = false} = {}) {   // (plain: without the faces' uv edits, part.faceUv)
  const g = partMesh(part), uv = [...g.uv], face = faceOfTriangle(part), seen = new Map();
  face.forEach((f, t) => { for (let k = 0; k < 3; k++) { const v = g.i[t * 3 + k]; if (!seen.has(f)) seen.set(f, new Set()); seen.get(f).add(v); } });
  for (const [f, verts] of seen) {
    const row = faceMaterial(model, part, f);
    if (!row || !row.texture) continue;
    const ids = [...verts], x = v => g.p[v * 3], y = v => g.p[v * 3 + 1], z = v => g.p[v * 3 + 2], per = part.shape === "mesh" ? v => planarUv([x(v), y(v), z(v)], [g.n[v * 3], g.n[v * 3 + 1], g.n[v * 3 + 2]]) : {
      nx: v => [z(v), y(v)], px: v => [-z(v), y(v)], nz: v => [-x(v), y(v)], pz: v => [x(v), y(v)], py: v => [x(v), -z(v)], ny: v => [x(v), z(v)],
      top: v => [x(v), -z(v)], bottom: v => [x(v), z(v)],
      side: v => [-Math.round((v >> 1)) / part.seg * 2 * Math.PI * part.r, y(v)],
      outer: v => part.shape === "bend" ? [-(v % (part.seg + 1)) / part.seg * 2 * Math.PI * part.r, Math.floor(v / (part.seg + 1)) / bendSteps(part.seg, part.bendA) * part.bendR * part.bendA * Math.PI / 180]
        : [-Math.round((v >> 1)) / part.seg * 2 * Math.PI * part.r, y(v)],
      inner: v => part.shape === "bend" ? [(v % (part.seg + 1)) / part.seg * 2 * Math.PI * (part.r - part.t), Math.floor(v / (part.seg + 1)) / bendSteps(part.seg, part.bendA) * part.bendR * part.bendA * Math.PI / 180]
        : [Math.round((v >> 1)) / part.seg * 2 * Math.PI * (part.r - part.t), y(v)],
      start: v => [x(v), z(v)],
      end: v => { const a = part.bendA * Math.PI / 180; return [(x(v) - part.bendR * (1 - Math.cos(a))) * -Math.cos(a) + (y(v) - part.bendR * Math.sin(a)) * Math.sin(a), z(v)]; },
      surface: v => [-(v % (part.seg + 1)) / part.seg * 2 * Math.PI * part.r, y(v)],
    }[f];
    const rot = part.faceRot[f] || 0;   // (a quarter turn of the texture on the face: u and v swap, one of them runs the other way)
    const fit = row.texture.fit;
    const raw = ids.map(v => per(v)).map(([a, b]) => rot === 90 ? [b, -a] : rot === 180 ? [-a, -b] : rot === 270 ? [-b, a] : [a, b]), lo = [0, 1].map(k => Math.min(...raw.map(r => r[k])));
    let pts;
    if (fit) {   // the picture once over the face: 0 to 1 each way (turned first, so a turned picture still fills it)
      const hi = [0, 1].map(k => Math.max(...raw.map(r => r[k])));
      pts = raw.map(r => [hi[0] > lo[0] ? (r[0] - lo[0]) / (hi[0] - lo[0]) : 0, hi[1] > lo[1] ? (r[1] - lo[1]) / (hi[1] - lo[1]) : 0]);
    } else {
      let scale = 1 / row.texture.meters;
      const extent = Math.max(...raw.map(r => Math.max(r[0] - lo[0], r[1] - lo[1])));
      if (extent * scale > MAX_UV) scale = MAX_UV / extent;
      pts = raw.map(r => [(r[0] - lo[0]) * scale, (r[1] - lo[1]) * scale]);
    }
    if (!plain && part.faceUv && part.faceUv[f]) {   // the user's move, scale and turn; the texture repeats, so whole repeats are taken off to start inside the first one (the atlas row wants v from 0 up)
      pts = faceUvPoints(pts, part.faceUv[f]);
      const du = -Math.floor(Math.min(...pts.map(q => q[0]))), dv = -Math.floor(Math.min(...pts.map(q => q[1])));
      pts = pts.map(q => [q[0] + du, q[1] + dv]);
      const top = Math.max(...pts.map(q => Math.max(q[0], q[1])));
      if (top > MAX_UV) pts = pts.map(q => [q[0] * MAX_UV / top, q[1] * MAX_UV / top]);
    }
    ids.forEach((v, k) => { uv[v * 2] = pts[k][0]; uv[v * 2 + 1] = pts[k][1]; });
  }
  return uv;
}

/** The mesh made of some of g's triangles only (their vertices, renumbered). */
function subsetMesh(g, tris) {
  const g2 = {p: [], n: [], uv: [], i: []}, at = new Map();
  for (const t of tris) for (let k = 0; k < 3; k++) {
    const v = g.i[t * 3 + k];
    if (!at.has(v)) { at.set(v, g2.p.length / 3); g2.p.push(g.p[v * 3], g.p[v * 3 + 1], g.p[v * 3 + 2]); g2.n.push(g.n[v * 3], g.n[v * 3 + 1], g.n[v * 3 + 2]); g2.uv.push(g.uv[v * 2], g.uv[v * 2 + 1]); }
    g2.i.push(at.get(v));
  }
  return g2;
}

/** Closed cylinder mesh on its base: radius r, height h, seg sides; the side has smooth normals, the ends flat ones. */
function cylinderMesh(r, h, seg) {
  const g = {p: [], n: [], uv: [], i: []};
  const at = k => [Math.cos(k % seg / seg * 2 * Math.PI), Math.sin(k % seg / seg * 2 * Math.PI)];   // (k % seg: the last column is exactly the first)
  // the side has seg + 1 columns: the last is the first again, so a texture can run all the way round without a jump
  for (let k = 0; k <= seg; k++) {
    const [c, s] = at(k);
    g.p.push(r * c, 0, r * s, r * c, h, r * s); g.n.push(c, 0, s, c, 0, s); g.uv.push(k / seg, 0, k / seg, 1);
  }
  for (let k = 0; k < seg; k++) {
    const loK = k * 2, hiK = k * 2 + 1, loJ = (k + 1) * 2, hiJ = (k + 1) * 2 + 1;
    g.i.push(loK, hiJ, loJ, loK, hiK, hiJ);
  }
  for (const [y, up] of [[0, false], [h, true]]) {
    const centre = g.p.length / 3, ring = centre + 1;
    g.p.push(0, y, 0); g.n.push(0, up ? 1 : -1, 0); g.uv.push(0.5, 0.5);
    for (let k = 0; k < seg; k++) { const [c, s] = at(k); g.p.push(r * c, y, r * s); g.n.push(0, up ? 1 : -1, 0); g.uv.push(0.5 + c / 2, 0.5 + s / 2); }
    for (let k = 0; k < seg; k++) { const a = ring + k, b = ring + (k + 1) % seg; g.i.push(...(up ? [centre, b, a] : [centre, a, b])); }
  }
  return g;
}

/** Closed cone mesh on its base: radius r, height h, seg sides; the side has a vertex pair per column (base, point) like the cylinder's, the base is flat. */
function coneMesh(r, h, seg) {
  const g = {p: [], n: [], uv: [], i: []}, len = Math.hypot(h, r);
  const at = k => [Math.cos(k % seg / seg * 2 * Math.PI), Math.sin(k % seg / seg * 2 * Math.PI)];
  for (let k = 0; k <= seg; k++) {
    const [c, s] = at(k), n = [h * c / len, r / len, h * s / len];
    g.p.push(r * c, 0, r * s, 0, h, 0); g.n.push(...n, ...n); g.uv.push(k / seg, 0, (k + 0.5) / seg, 1);
  }
  for (let k = 0; k < seg; k++) g.i.push(k * 2, k * 2 + 1, (k + 1) * 2);
  const centre = g.p.length / 3, ring = centre + 1;
  g.p.push(0, 0, 0); g.n.push(0, -1, 0); g.uv.push(0.5, 0.5);
  for (let k = 0; k < seg; k++) { const [c, s] = at(k); g.p.push(r * c, 0, r * s); g.n.push(0, -1, 0); g.uv.push(0.5 + c / 2, 0.5 + s / 2); }
  for (let k = 0; k < seg; k++) g.i.push(centre, ring + k, ring + (k + 1) % seg);
  return g;
}

/** Closed pipe mesh on its base: outer radius r, wall t, height h, seg sides. Two walls (a vertex pair per column like the cylinder's) and a flat ring at each end. */
function pipeMesh(r, t, h, seg) {
  const g = {p: [], n: [], uv: [], i: []}, ri = r - t;
  const at = k => [Math.cos(k % seg / seg * 2 * Math.PI), Math.sin(k % seg / seg * 2 * Math.PI)];
  for (const [rad, sign] of [[r, 1], [ri, -1]]) {   // the outside, then the inside (its normals point at the axis, its triangles the other way)
    const base = g.p.length / 3;
    for (let k = 0; k <= seg; k++) {
      const [c, s] = at(k);
      g.p.push(rad * c, 0, rad * s, rad * c, h, rad * s); g.n.push(sign * c, 0, sign * s, sign * c, 0, sign * s); g.uv.push(k / seg, 0, k / seg, 1);
    }
    for (let k = 0; k < seg; k++) {
      const loK = base + k * 2, hiK = loK + 1, loJ = loK + 2, hiJ = loK + 3;
      g.i.push(...(sign > 0 ? [loK, hiJ, loJ, loK, hiK, hiJ] : [loK, loJ, hiJ, loK, hiJ, hiK]));
    }
  }
  for (const [y, up] of [[h, true], [0, false]]) {   // the ends: a ring of two vertices (outer, inner) per column
    const base = g.p.length / 3;
    for (let k = 0; k <= seg; k++) {
      const [c, s] = at(k);
      g.p.push(r * c, y, r * s, ri * c, y, ri * s); g.n.push(0, up ? 1 : -1, 0, 0, up ? 1 : -1, 0); g.uv.push(0.5 + c / 2, 0.5 + s / 2, 0.5 + ri / r * c / 2, 0.5 + ri / r * s / 2);
    }
    for (let k = 0; k < seg; k++) {
      const oK = base + k * 2, iK = oK + 1, oJ = oK + 2, iJ = oK + 3;
      g.i.push(...(up ? [iK, iJ, oK, iJ, oJ, oK] : [iK, oK, iJ, iJ, oK, oJ]));
    }
  }
  return g;
}

/** The steps along a bend of angle deg (a full circle of seg sides would be seg steps; at least 2). */
const bendSteps = (seg, deg) => Math.max(2, Math.round(seg * deg / 360));

/**
 * A bent pipe: the pipe's middle line is an arc of radius br (bendR) and angle a degrees round the point (br, 0, 0), in the x-y plane,
 * starting at the origin going up (the start ring lies on y = 0) and curving towards +x. Outer radius r, wall t, seg sides.
 */
function bendMesh(r, t, br, deg, seg) {
  const g = {p: [], n: [], uv: [], i: []}, steps = bendSteps(seg, deg), a = deg * Math.PI / 180, ri = r - t;
  const frame = i => { const f = a * i / steps; return {c: [br - br * Math.cos(f), br * Math.sin(f), 0], rho: [-Math.cos(f), Math.sin(f), 0], tan: [Math.sin(f), Math.cos(f), 0]}; };
  const dir = (fr, k) => { const th = k % seg / seg * 2 * Math.PI, c = Math.cos(th), s = Math.sin(th); return [fr.rho[0] * c, fr.rho[1] * c, s, c, s]; };
  for (const [rad, sign] of [[r, 1], [ri, -1]]) {
    const base = g.p.length / 3;
    for (let i = 0; i <= steps; i++) {
      const fr = frame(i);
      for (let k = 0; k <= seg; k++) {
        const d = dir(fr, k);
        g.p.push(fr.c[0] + rad * d[0], fr.c[1] + rad * d[1], fr.c[2] + rad * d[2]); g.n.push(sign * d[0], sign * d[1], sign * d[2]); g.uv.push(k / seg, i / steps);
      }
    }
    for (let i = 0; i < steps; i++) for (let k = 0; k < seg; k++) {
      const p0 = base + i * (seg + 1) + k, p1 = p0 + 1, q0 = p0 + seg + 1, q1 = q0 + 1;
      g.i.push(...(sign > 0 ? [p0, p1, q1, p0, q1, q0] : [p0, q1, p1, p0, q0, q1]));
    }
  }
  for (const [i, sign] of [[0, -1], [steps, 1]]) {   // the two ends: a ring (outer, inner per column) facing along the pipe's direction
    const fr = frame(i), base = g.p.length / 3, n = fr.tan.map(x => x * sign);
    for (let k = 0; k <= seg; k++) {
      const d = dir(fr, k);
      g.p.push(fr.c[0] + r * d[0], fr.c[1] + r * d[1], fr.c[2] + r * d[2], fr.c[0] + ri * d[0], fr.c[1] + ri * d[1], fr.c[2] + ri * d[2]);
      g.n.push(...n, ...n); g.uv.push(0.5 + d[3] / 2, 0.5 + d[4] / 2, 0.5 + ri / r * d[3] / 2, 0.5 + ri / r * d[4] / 2);
    }
    for (let k = 0; k < seg; k++) {
      const oK = base + k * 2, iK = oK + 1, oJ = oK + 2, iJ = oK + 3;
      g.i.push(...(sign > 0 ? [iK, oK, iJ, iJ, oK, oJ] : [iK, iJ, oK, iJ, oJ, oK]));
    }
  }
  return g;
}

/** The rings of a ball with seg sides (half as many, at least 3). */
const sphereRings = seg => Math.max(3, Math.round(seg / 2));

/** Ball mesh standing on y = 0: radius r, seg columns, sphereRings(seg) rings; smooth normals. The poles' triangles that would have no area are left out. */
function sphereMesh(r, seg) {
  const g = {p: [], n: [], uv: [], i: []}, rings = sphereRings(seg);
  for (let j = 0; j <= rings; j++) {
    const a = j / rings * Math.PI, sa = Math.sin(a), ca = Math.cos(a);   // (a = 0 at the bottom)
    for (let k = 0; k <= seg; k++) {
      const f = k % seg / seg * 2 * Math.PI, c = Math.cos(f), s = Math.sin(f);
      g.p.push(r * sa * c, r * (1 - ca), r * sa * s); g.n.push(sa * c, -ca, sa * s); g.uv.push(k / seg, j / rings);
    }
  }
  for (let j = 0; j < rings; j++) for (let k = 0; k < seg; k++) {
    const a = j * (seg + 1) + k, b = a + 1, c = a + seg + 1, d = c + 1;
    if (j > 0) g.i.push(a, d, b);
    if (j < rings - 1) g.i.push(a, c, d);
  }
  return g;
}

/** A part's mesh in its own frame: standing on y = 0, centred on x = z = 0 (the node places and turns it). */
export function partMesh(part) {
  if (part.shape === "cylinder") return cylinderMesh(part.r, part.h, part.seg);
  if (part.shape === "cone") return coneMesh(part.r, part.h, part.seg);
  if (part.shape === "sphere") return sphereMesh(part.r, part.seg);
  if (part.shape === "pipe") return pipeMesh(part.r, part.t, part.h, part.seg);
  if (part.shape === "bend") return bendMesh(part.r, part.t, part.bendR, part.bendA, part.seg);
  if (part.shape === "mesh") return meshGeometry(part.mesh);
  const g = boxMesh([part.w, part.h, part.d]);
  for (let k = 1; k < g.p.length; k += 3) g.p[k] += part.h / 2;
  return g;
}

/** The turn of a part as a 3x3 matrix (rows), R = Ry * Rx * Rz, right-handed like three.js: a point is turned about z first, then x, then y. */
export function turnMatrix(part) {
  const [a, b, c] = [part.rotX, part.rotY, part.rotZ].map(d => d * Math.PI / 180), [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  const mul = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  return mul(mul([[cb, 0, sb], [0, 1, 0], [-sb, 0, cb]], [[1, 0, 0], [0, ca, -sa], [0, sa, ca]]), [[cc, -sc, 0], [sc, cc, 0], [0, 0, 1]]);
}

/** A part's mesh as it is placed: turned about its middle (0, h/2, 0), positions and normals; the node's translation then puts it at x, y, z. */
export function placedMesh(part) {
  const g = partMesh(part);
  if (!part.rotX && !part.rotY && !part.rotZ) return g;
  const R = turnMatrix(part), cy = part.h / 2, at = v => [0, 1, 2].map(i => R[i][0] * v[0] + R[i][1] * v[1] + R[i][2] * v[2]);
  const p = [], n = [];
  for (let k = 0; k < g.p.length; k += 3) {
    const q = at([g.p[k], g.p[k + 1] - cy, g.p[k + 2]]); p.push(q[0], q[1] + cy, q[2]);
    n.push(...at([g.n[k], g.n[k + 1], g.n[k + 2]]));
  }
  return {...g, p, n};
}

/** The files of a texture in the export (the three maps the browser made, see photoTexture.mjs). */
export const textureFiles = id => ({diffuse: `textures/${id}_diffuse.dds`, normal: `textures/${id}_normal.dds`, specular: `textures/${id}_specular.dds`});

/**
 * The i3d: a group named name with a shape per part (at its place; the turn is in the mesh) and one material per colour or texture. A part whose
 * faces are not all alike is a shape for each colour or material row (name, name_2 ...); a face in a textured row has uvs in repeats (partUv).
 * withTextures (default true): false draws textured rows in their colour. -> {i3d, doc, textures}: the meshes for the .shapes file, and the ids
 * of the textures used (their files are textures/<id>_diffuse.dds, _normal.dds, _specular.dds: textureFiles).
 */
export function exportI3d(model, {name = "prop", withTextures = true} = {}) {
  const m = sanitize(model), doc = new I3dDoc(), mats = new Map(), used = [];
  const matOf = hex => {
    if (!mats.has(hex)) mats.set(hex, doc.material(`color_${hex.slice(1)}`, {diffuseColor: `${v3([1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255))} 1`}));
    return mats.get(hex);
  };
  const texOf = id => {
    const key = "t:" + id;
    if (!mats.has(key)) {
      const f = textureFiles(id); used.push(id);
      mats.set(key, doc.material(`tex_${id}`, {}, [["Texture", f.diffuse], ["Normalmap", f.normal], ["Glossmap", f.specular]]));
    }
    return mats.get(key);
  };
  const entries = [];
  for (const p of m.parts) {
    const mesh = {...placedMesh(p), uv: withTextures ? partUv(m, p) : partMesh(p).uv}, face = faceOfTriangle(p), groups = new Map();
    face.forEach((f, t) => {
      const row = faceMaterial(m, p, f), tex = withTextures && row && row.texture;
      const key = tex ? `t:${row.id}` : `c:${faceColor(m, p, f)}`;
      if (!groups.has(key)) groups.set(key, {tris: [], color: faceColor(m, p, f), tex: tex ? tex.id : null});
      groups.get(key).tris.push(t);
    });
    [...groups.values()].forEach((gr, k) => {
      const shapeName = k === 0 ? p.name : `${p.name}_${k + 1}`;
      entries.push({part: p, node: shape(shapeName, {
        translation: [p.x, p.y, p.z], shapeId: doc.shape(shapeName, groups.size === 1 ? mesh : subsetMesh(mesh, gr.tris)),
        castsShadows: true, receiveShadows: true, materialIds: gr.tex ? texOf(gr.tex) : matOf(gr.color)})});
    });
  }
  return {i3d: doc.write(tg(name, [0, 0, 0], inGroups(m, entries)), {name}), doc, textures: used};
}

/* ---------- Operations: each gives a new project and leaves the one it is given alone ---------- */
/** The project with a part added last (extra: any of its settings). Nothing is added past MAX_PARTS. */
export function addPart(model, extra = {}) {
  const m = sanitize(model);
  if (m.parts.length >= MAX_PARTS) return m;
  const named = typeof extra.name === "string" && extra.name.trim() ? extra : {...extra, name: nextName(m.parts, SHAPES.includes(extra.shape) ? extra.shape : "box")};
  return sanitize({...m, parts: [...m.parts, named]});
}
/** The project with a plane added last: a mesh part of one quad (w by d metres, 1 by 1 by default; extra: any other setting of the part) named plane01, plane02 ... Pull its face out in mesh editing to make an object. */
export function addPlane(model, {w = 1, d = 1, ...extra} = {}) {
  const m = sanitize(model);
  return addPart(m, {x: m.parts.length * 0.6, ...extra, shape: "mesh", mesh: planeMesh([w, d]), name: nextName(m.parts, "plane")});
}
/** A curved tower hood as a mesh part (hood01 ...): radius at the eaves, height and sides round, its foot on the ground like every mesh part. */
export function addHood(model, {radius = 3, height = 4, sides = 8, ...extra} = {}) {
  const m = sanitize(model);
  return addPart(m, {x: m.parts.length * 0.6, ...extra, shape: "mesh", mesh: hoodMesh({radius, height, sides}), name: nextName(m.parts, "hood")});
}
/** What a new part of a shape is called: cube01, cube02 ... (the lowest number no part has) */
const BASE_NAME = {plane: "plane", hood: "hood", mesh: "mesh", box: "cube", cylinder: "cylinder", cone: "cone", sphere: "sphere", pipe: "tube", bend: "bend"};
export function nextName(parts, shape) {
  const base = BASE_NAME[shape] || shape, used = new Set(parts.map(p => p.name));
  let n = 1; while (used.has(base + String(n).padStart(2, "0"))) n++;
  return base + String(n).padStart(2, "0");
}
/** The name of a copy: cube01 -> the next free cube, a name of the user's own -> "name copy" (also "name mirrored", "name 2"... via the suffix). */
export function copyName(parts, name, suffix = "copy") {
  const used = new Set(parts.map(p => p.name)), m = /^(.*?)(\d+)$/.exec(name);
  if (!m) return `${name} ${suffix}`;
  let n = 1; while (used.has(m[1] + String(n).padStart(m[2].length, "0"))) n++;
  return m[1] + String(n).padStart(m[2].length, "0");
}
/** The project without part id; the others keep their order and are numbered 1.. again. */
export const removePart = (model, id) => { const m = sanitize(model); return sanitize({...m, parts: m.parts.filter(p => p.id !== id)}); };
/** The project with part id changed by patch (cleaned like any part; its id stays). */
const SIZE_KEYS = ["w", "h", "d", "r", "t", "bendR", "bendA", "seg"];
/** Where the anchored side of a part is: the middle of that side, in the prop. */
function anchorPoint(p) {
  const R = turnMatrix(p), local = [0, 0, 0]; local[p.anchor.axis] = p.anchor.side * [p.w, p.h, p.d][p.anchor.axis] / 2;
  const c = centreOf(p);
  return [0, 1, 2].map(i => c[i] + R[i][0] * local[0] + R[i][1] * local[1] + R[i][2] * local[2]);
}
/**
 * The project with part id changed by patch. A part with an anchor (it was put on a face) that gets a new size without a new place keeps its anchored side where it was: it grows or shrinks away from the face it
 * stands on, whichever way it is turned.
 */
export const updatePart = (model, id, patch) => {
  const m = sanitize(model), old = m.parts.find(p => p.id === id);
  let next = sanitize({...m, parts: m.parts.map(p => p.id === id ? {...p, ...patch, id: p.id} : p)});
  if (old && old.anchor && SIZE_KEYS.some(k => k in patch) && !("x" in patch || "y" in patch || "z" in patch)) {
    const cur = next.parts.find(p => p.id === id), a = anchorPoint(old), b = anchorPoint(cur);
    if (cur.anchor && [0, 1, 2].some(i => Math.abs(a[i] - b[i]) > 1e-9)) next = sanitize({...next, parts: next.parts.map(p => p.id === id ? {...p, x: cur.x + a[0] - b[0], y: cur.y + a[1] - b[1], z: cur.z + a[2] - b[2]} : p)});
  }
  return next;
};
/** A copy of part id put last, 0.5 m to the side so it can be seen. */
export function duplicatePart(model, id) {
  const m = sanitize(model), p = m.parts.find(q => q.id === id);
  return p ? addPart(m, {...p, name: copyName(m.parts, p.name), x: p.x + 0.5}) : m;
}
/** The part with its lowest point on y = 0 (a part that lies down is not left under the ground or in the air). */
export function groundPart(model, id) {
  const m = sanitize(model), p = m.parts.find(q => q.id === id);
  if (!p) return m;
  const g = placedMesh(p);
  let lo = Infinity; for (let k = 1; k < g.p.length; k += 3) lo = Math.min(lo, g.p[k]);
  return updatePart(m, id, {y: 0 - lo});   // (0 - lo, so a part already on the ground gets 0 and not -0)
}

/* ---------- Editable meshes ---------- */
/** The part id as a mesh part: the same look (a box becomes 6 quads, any other shape its triangles), the materials of its faces kept. A part that already is one is not changed. */
export function toMeshPart(model, id) {
  const m = sanitize(model), p = m.parts.find(q => q.id === id);
  if (!p || p.shape === "mesh") return m;
  const g = partMesh(p), names = faceOfTriangle(p), {mesh, names: faceNames} = meshFromGeometry(g, names, 0);
  const faces = {}, faceRot = {}, faceUv = {};
  mesh.f.forEach((f, k) => { const n = faceNames[k]; if (p.faces[n]) faces[`f${f.id}`] = p.faces[n]; });
  const from = {shape: p.shape, w: p.w, h: p.h, d: p.d, r: p.r, seg: p.seg, faces: p.faces, faceRot: p.faceRot, faceUv: p.faceUv};
  for (const k of ["t", "bendR", "bendA"]) if (p[k] !== undefined) from[k] = p[k];
  return updatePart(m, id, {shape: "mesh", mesh, faces, faceRot, faceUv, from});
}
/** A mesh part that was made from another shape (toMeshPart) as that shape again, with its size and the materials of its faces; the mesh edits are dropped. Any other part is not changed. */
export function shapeBack(model, id) {
  const m = sanitize(model), p = m.parts.find(q => q.id === id);
  if (!p || p.shape !== "mesh" || !p.from) return m;
  const {shape, faces, faceRot, faceUv, ...size} = p.from;
  return updatePart(m, id, {shape, ...size, faces, faceRot, faceUv, mesh: undefined, from: undefined});
}
/**
 * The mesh of part id changed by op(mesh) -> mesh | {mesh, made}; the mesh is then put back on y = 0 and centred on x and z, and the part moved so that nothing seems to move (also
 * turned: the part turns about its middle, which changes with its size). Faces in made ({newId: fromId}) get the material and texture turn of the face they come from.
 */
export function editMesh(model, id, op) {
  const m = sanitize(model), p = m.parts.find(q => q.id === id);
  if (!p || p.shape !== "mesh") return m;
  const r = op(p.mesh), mesh = r && r.mesh ? r.mesh : r, made = (r && r.made) || {};
  const b = meshBounds(mesh), s = [(b.min[0] + b.max[0]) / 2, b.min[1], (b.min[2] + b.max[2]) / 2];
  const v = mesh.v.map((x, k) => x - s[k % 3]), h = Math.max(0.01, b.max[1] - b.min[1]);
  const R = turnMatrix(p), d = [s[0], s[1] + h / 2 - p.h / 2, s[2]], shift = [0, 1, 2].map(i => R[i][0] * d[0] + R[i][1] * d[1] + R[i][2] * d[2]);
  const c = [p.x + shift[0], p.y + p.h / 2 + shift[1], p.z + shift[2]];
  const faces = {...p.faces}, faceRot = {...p.faceRot}, faceUv = {...p.faceUv};
  for (const [to, from] of Object.entries(made)) { if (p.faces[`f${from}`]) faces[`f${to}`] = p.faces[`f${from}`]; if (p.faceRot[`f${from}`]) faceRot[`f${to}`] = p.faceRot[`f${from}`]; if (p.faceUv[`f${from}`]) { const {c: _c, ...own} = p.faceUv[`f${from}`]; if (Object.keys(own).length) faceUv[`f${to}`] = own; } }
  // the offsets of single corners belong to the corners a face had: a face that now has another number of them loses them
  const before = new Map(p.mesh.f.map(f => [f.id, f.v.length])), now = new Map(mesh.f.map(f => [f.id, f.v.length]));
  for (const [k, e] of Object.entries(faceUv)) if (e.c && before.get(Number(k.slice(1))) !== now.get(Number(k.slice(1)))) { const {c: _c, ...own} = e; if (Object.keys(own).length) faceUv[k] = own; else delete faceUv[k]; }
  return updatePart(m, id, {mesh: {...mesh, v}, x: c[0], y: c[1] - h / 2, z: c[2], faces, faceRot, faceUv});
}

/* ---------- Groups of parts (folders with a name) ---------- */
/** The scene nodes of the parts ([{part, node}]) with each group's parts in a TransformGroup of its name (at the origin: a folder), the groups first, then the parts that are in none. */
export function inGroups(model, entries) {
  return [...model.groups.flatMap(g => { const mine = entries.filter(e => e.part.group === g.id); return mine.length ? [tg(g.name, [0, 0, 0], mine.map(e => e.node))] : []; }),
    ...entries.filter(e => !model.groups.some(g => g.id === e.part.group)).map(e => e.node)];
}
/** The project with a group added last (name: group01, group02 ... when none is given) -> {model, id}. Nothing is added past MAX_GROUPS. */
export function addGroup(model, name) {
  const m = sanitize(model);
  if (m.groups.length >= MAX_GROUPS) return {model: m, id: null};
  const id = Math.max(0, ...m.groups.map(g => g.id)) + 1, used = new Set(m.groups.map(g => g.name));
  let n = 1; while (used.has("group" + String(n).padStart(2, "0"))) n++;
  const label = typeof name === "string" && name.trim() ? name : "group" + String(n).padStart(2, "0");
  return {model: sanitize({...m, groups: [...m.groups, {id, name: label}]}), id};
}
export const renameGroup = (model, id, name) => { const m = sanitize(model); return sanitize({...m, groups: m.groups.map(g => g.id === id ? {...g, name} : g)}); };
/** The project without group id: its parts stay, out of any group (withParts: they are removed too). */
export function removeGroup(model, id, {withParts = false} = {}) {
  const m = sanitize(model);
  return sanitize({...m, groups: m.groups.filter(g => g.id !== id), parts: withParts ? m.parts.filter(p => p.group !== id) : m.parts.map(p => p.group === id ? {...p, group: undefined} : p)});
}
/** Is the part not drawn: hidden itself, or in a hidden group? (Only the view: the export has every part.) */
export const isHidden = (model, part) => part.hidden === true || !!model.groups.find(g => g.id === part.group)?.hidden;
/** The parts in ids hidden (hidden = true) or shown again. */
export const setHidden = (model, ids, hidden) => { const m = sanitize(model), set = new Set(ids); return sanitize({...m, parts: m.parts.map(p => set.has(p.id) ? {...p, hidden: hidden || undefined} : p)}); };
/** Group id hidden or shown again (its parts keep their own flag). */
export const setGroupHidden = (model, id, hidden) => { const m = sanitize(model); return sanitize({...m, groups: m.groups.map(g => g.id === id ? {...g, hidden: hidden || undefined} : g)}); };
/** The parts in ids put in group groupId (null: in none). */
export function setGroupOf(model, ids, groupId) {
  const m = sanitize(model), set = new Set(ids);
  return sanitize({...m, parts: m.parts.map(p => set.has(p.id) ? {...p, group: groupId ?? undefined} : p)});
}

/* ---------- A group of chosen parts (ids: the chosen parts' ids) ---------- */
/** The project with the same patch on every part in ids. */
export const updateParts = (model, ids, patch) => { const m = sanitize(model), set = new Set(ids); return sanitize({...m, parts: m.parts.map(p => set.has(p.id) ? {...p, ...patch, id: p.id} : p)}); };
/** The project with every part in ids moved by [dx, dy, dz], each from where it is (so the distances between them stay). */
export function moveParts(model, ids, [dx, dy, dz]) {
  const m = sanitize(model), set = new Set(ids);
  return sanitize({...m, parts: m.parts.map(p => set.has(p.id) ? {...p, x: p.x + dx, y: p.y + dy, z: p.z + dz} : p)});
}
/** The project without the parts in ids; the others are numbered 1.. again. */
export const removeParts = (model, ids) => { const m = sanitize(model), set = new Set(ids); return sanitize({...m, parts: m.parts.filter(p => !set.has(p.id))}); };
/** A copy of each part in ids put last (0.5 m to the side) and their ids {model, ids}. Nothing is added past MAX_PARTS. */
export function duplicateParts(model, ids) {
  let m = sanitize(model);
  const before = m.parts.length, chosen = m.parts.filter(p => ids.includes(p.id));
  for (const p of chosen) m = addPart(m, {...p, name: copyName(m.parts, p.name), x: p.x + 0.5});
  return {model: m, ids: m.parts.slice(before).map(p => p.id)};
}
/** Each part in ids with its lowest point on the ground (groundPart for each). */
export const groundParts = (model, ids) => ids.reduce((m, id) => groundPart(m, id), sanitize(model));

/* ---------- Turning a group about an axis, mirroring, revolving copies ---------- */
const AXIS = {x: 0, y: 1, z: 2};
const mulM = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
/** The matrix (rows) of a turn of `deg` degrees about the world axis "x", "y" or "z" (right-handed: positive is anticlockwise seen from the axis's +end). */
function axisMatrix(axis, deg) {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return axis === "x" ? [[1, 0, 0], [0, c, -s], [0, s, c]] : axis === "y" ? [[c, 0, s], [0, 1, 0], [-s, 0, c]] : [[c, -s, 0], [s, c, 0], [0, 0, 1]];
}
/** The angles {rotX, rotY, rotZ} (degrees) of a turn matrix R = Ry * Rx * Rz (the inverse of turnMatrix). */
export function eulerOf(R) {
  const d = r => r * 180 / Math.PI, x = Math.asin(Math.max(-1, Math.min(1, -R[1][2])));
  return Math.abs(R[1][2]) < 0.9999999 ? {rotX: d(x), rotY: d(Math.atan2(R[0][2], R[2][2])), rotZ: d(Math.atan2(R[1][0], R[1][1]))}
    : {rotX: d(x), rotY: d(Math.atan2(-R[2][0], R[0][0])), rotZ: 0};   // (straight up or down: the turns about y and z are the same, all put in y)
}
/** The middle of a part (the point it turns about): its place x, y, z is the foot of it, h/2 below. */
export const centreOf = part => [part.x, part.y + part.h / 2, part.z];
/** The pivot a turn is about: "centre" = the middle of the box round the chosen parts, "origin" = 0, 0, 0, "part:<id>" = the middle of that part (a pipe or tube to turn round). */
export function pivotOf(model, ids, kind) {
  const m = sanitize(model);
  if (kind === "origin") return [0, 0, 0];
  const one = typeof kind === "string" && kind.startsWith("part:") ? m.parts.find(p => p.id === Number(kind.slice(5))) : null;
  if (one) return centreOf(one);
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const p of m.parts.filter(q => ids.includes(q.id))) {
    const g = placedMesh(p);
    for (let k = 0; k < g.p.length; k += 3) for (let i = 0; i < 3; i++) { const v = g.p[k + i] + (i === 0 ? p.x : i === 1 ? p.y : p.z); lo[i] = Math.min(lo[i], v); hi[i] = Math.max(hi[i], v); }
  }
  return lo[0] === Infinity ? [0, 0, 0] : lo.map((v, i) => round((v + hi[i]) / 2));
}
/**
 * The parts in ids scaled by k: along a world axis ("x", "y", "z") or every way ("all"), about the pivot. Their places scale (along that axis only) and so do their sizes: a box's w, h or d (the one of
 * its own axes that lies nearest the world axis), a cylinder's, cone's or pipe's height (up); a mesh part's vertices are stretched along the axis exactly, and so are a round part's when it is stretched sideways
 * (a ball or a bent pipe in any one direction): it is made a mesh first, as one radius cannot be wider in x than in z. With axis all a part just grows (radius, height). Nothing for k = 1, k <= 0 or no such part.
 */
export function scaleParts(model, ids, {axis = "all", k = 1, pivot = [0, 0, 0]} = {}) {
  let m = sanitize(model);
  if (!(k > 0) || k === 1 || (axis !== "all" && !(axis in AXIS))) return m;
  for (const id of ids) {
    const p = m.parts.find(q => q.id === id);
    if (!p) continue;
    const c = centreOf(p), ci = axis === "all" ? -1 : AXIS[axis], c1 = c.map((v, i) => pivot[i] + (v - pivot[i]) * (ci < 0 || i === ci ? k : 1));
    const R = turnMatrix(p), w = [0, 0, 0]; if (ci >= 0) w[ci] = 1;
    const local = ci < 0 ? null : [0, 1, 2].map(i => R[0][i] * w[0] + R[1][i] * w[1] + R[2][i] * w[2]), li = local ? local.reduce((b, v, i) => (Math.abs(v) > Math.abs(local[b]) ? i : b), 0) : -1;
    // a round part (cylinder, cone, pipe, ball, bend) has one radius, so a stretch along one sideways axis would widen it the other way too: it becomes a mesh and is stretched exactly
    // (the height of a cylinder, cone or pipe, the sizes of a box and an all-ways scale stay as they were)
    if (ci >= 0 && p.shape !== "mesh" && p.shape !== "box" && !(["cylinder", "cone", "pipe"].includes(p.shape) && li === 1)) m = toMeshPart(m, id);
    if (m.parts.find(q => q.id === id).shape === "mesh") {
      const all = Array.from({length: m.parts.find(q => q.id === id).mesh.v.length / 3}, (_, i) => i);
      m = editMesh(m, id, mesh => (local ? scaleAlong(mesh, all, local, k) : scaleVertices(mesh, all, k)));
    } else {
      const fields = {box: ["w", "h", "d"], cylinder: ["r", "h"], cone: ["r", "h"], pipe: ["r", "t", "h"], sphere: ["r"], bend: ["r", "t", "bendR"]}[p.shape] || [];
      let use = fields;
      if (li >= 0 && p.shape === "box") use = [["w", "h", "d"][li]];
      else if (li >= 0 && ["cylinder", "cone", "pipe"].includes(p.shape)) use = li === 1 ? ["h"] : fields.filter(f => f !== "h");
      m = updatePart(m, id, Object.fromEntries(use.map(f => [f, p[f] * k])));
    }
    const q = m.parts.find(x => x.id === id), c2 = centreOf(q);
    m = moveParts(m, [id], c1.map((v, i) => v - c2[i]));
  }
  return m;
}
/** A part with its middle put at c and its turn matrix R. */
const placeAt = (p, c, R) => ({...p, x: c[0], y: c[1] - p.h / 2, z: c[2], ...eulerOf(R)});
/** The part turned `angle` degrees about the world axis through `pivot` ([x, y, z]). */
function turnedPart(p, axis, angle, pivot) {
  const Q = axisMatrix(axis, angle), c = centreOf(p), d = c.map((v, i) => v - pivot[i]);
  return placeAt(p, [0, 1, 2].map(i => pivot[i] + Q[i][0] * d[0] + Q[i][1] * d[1] + Q[i][2] * d[2]), mulM(Q, turnMatrix(p)));
}
/** The project with every part in ids turned `angle` degrees about the axis ("x", "y", "z" of the world) through `pivot`, as one body (the distances between the parts stay). */
export function rotateParts(model, ids, {axis = "y", angle = 0, pivot = [0, 0, 0]} = {}) {
  const m = sanitize(model), set = new Set(ids);
  return sanitize({...m, parts: m.parts.map(p => set.has(p.id) ? turnedPart(p, axis, angle, pivot) : p)});
}
/**
 * The parts in ids mirrored in the plane across `axis` ("x": the plane x = at): their places and their turns (M R M, so a part that is the same mirrored, a box or a cylinder, ends up as its mirror image;
 * a bent pipe is moved but not flipped). copy: keep the originals and add the mirrored ones last. -> {model, ids} (ids: the parts that are mirrored: the new ones, or the same).
 */
export function mirrorParts(model, ids, {axis = "x", at = 0, copy = false} = {}) {
  let m = sanitize(model);
  const k = AXIS[axis], sgn = i => (i === k ? -1 : 1), flip = p => {
    const c = centreOf(p), R = turnMatrix(p);
    c[k] = 2 * at - c[k];
    return placeAt(p, c, R.map((row, i) => row.map((v, j) => v * sgn(i) * sgn(j))));
  };
  if (!copy) { const set = new Set(ids); return {model: sanitize({...m, parts: m.parts.map(p => set.has(p.id) ? flip(p) : p)}), ids: [...ids]}; }
  const before = m.parts.length;
  for (const p of m.parts.filter(q => ids.includes(q.id))) m = addPart(m, {...flip(p), name: copyName(m.parts, p.name, "mirrored")});
  return {model: m, ids: m.parts.slice(before).map(p => p.id)};
}
/**
 * Copies of the parts in ids round an axis through a pivot, `count` in all (the originals are the first): over a full turn (sweep 360) they are evenly spread round it, over a smaller sweep the last one
 * is at its end. Each copy is a copy of the original turned (not of the one before, so nothing adds up). -> {model, ids: the new parts}. Nothing is added past MAX_PARTS.
 */
export function revolveParts(model, ids, {axis = "y", pivot = [0, 0, 0], count = 2, sweep = 360} = {}) {
  let m = sanitize(model);
  const n = Math.max(2, Math.min(MAX_PARTS, Math.round(count))), step = Math.abs(sweep) >= 360 ? sweep / n : sweep / (n - 1), before = m.parts.length;
  const originals = m.parts.filter(p => ids.includes(p.id));
  for (let k = 1; k < n; k++) for (const p of originals) m = addPart(m, {...turnedPart(p, axis, step * k, pivot), name: copyName(m.parts, p.name, String(k + 1))});
  return {model: m, ids: m.parts.slice(before).map(p => p.id)};
}

/* ---------- Material rows and the face of a part that uses one ---------- */
/** The project with a material row added last (extra: name, color); its id is the next free. Nothing is added past MAX_MATERIALS. */
export function addMaterial(model, extra = {}) {
  const m = sanitize(model);
  return m.materials.length >= MAX_MATERIALS ? m : sanitize({...m, materials: [...m.materials, {...extra, id: undefined}]});
}
/** The project with material id changed by patch (its id stays). */
export const updateMaterial = (model, id, patch) => { const m = sanitize(model); return sanitize({...m, materials: m.materials.map(x => x.id === id ? {...x, ...patch, id: x.id} : x)}); };
/** The project without material id: the faces that used it are the part's own colour again. */
export const removeMaterial = (model, id) => { const m = sanitize(model); return sanitize({...m, materials: m.materials.filter(x => x.id !== id)}); };
/** The project with face faceId of part partId drawn in material materialId (null: the part's own colour again). */
export function setFaceMaterial(model, partId, faceId, materialId) {
  const m = sanitize(model);
  return sanitize({...m, parts: m.parts.map(p => {
    if (p.id !== partId) return p;
    const faces = {...p.faces};
    if (materialId === null) delete faces[faceId]; else faces[faceId] = materialId;
    return {...p, faces};
  })});
}

/** The project with the texture on face faceId of part partId turned deg (0, 90, 180 or 270) on the face; anything else changes nothing. */
export function setFaceRotation(model, partId, faceId, deg) {
  const m = sanitize(model);
  return sanitize({...m, parts: m.parts.map(p => {
    if (p.id !== partId) return p;
    const faceRot = {...p.faceRot};
    if (deg === 0) delete faceRot[faceId]; else faceRot[faceId] = deg;
    return {...p, faceRot};
  })});
}
