// A part on a face (Lars, 2026-12-19: put the next pipe on the end of a pipe): a new part stands on a flat face of another part, its base in the middle of the face and pointing straight out of it. Pure, no DOM.
import { sanitize, addPart, updatePart, partMesh, placedMesh, faceOfTriangle, turnMatrix } from "./model.mjs";

const norm = v => { const l = Math.hypot(...v); return l > 1e-12 ? v.map(x => x / l) : [0, 1, 0]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The turns {rotX, rotY, rotZ: 0} (degrees) that make a part's own up point along `n` (a unit vector): a turn about x tips it, a turn about y swings it, as the model turns a part (R = Ry * Rx * Rz). */
export function eulerForUp([x, y, z]) {
  const a = Math.acos(Math.max(-1, Math.min(1, y))), b = Math.sin(a) > 1e-6 ? Math.atan2(x, z) : 0;
  return {rotX: a * 180 / Math.PI, rotY: b * 180 / Math.PI, rotZ: 0};
}

/** A flat face of a part as it stands in the prop: {centre: [x, y, z] the middle of its area, normal: the unit vector out of the part}, or null for a face that is curved or does not exist. */
export function faceFrame(part, faceId) {
  const g = placedMesh(part), names = faceOfTriangle(part), at = v => [g.p[v * 3] + part.x, g.p[v * 3 + 1] + part.y, g.p[v * 3 + 2] + part.z], tris = [], sum = [0, 0, 0], centre = [0, 0, 0];
  let weight = 0;   // (the middle of a face is the middle of its area, so a ring that has a vertex more on one side is still centred)
  names.forEach((f, t) => {
    if (f !== faceId) return;
    const [a, b, c] = [0, 1, 2].map(k => g.i[t * 3 + k]), p = at(a), q = at(b), r = at(c), u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], w = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];   // (twice the area along the normal)
    tris.push(n); for (let k = 0; k < 3; k++) sum[k] += n[k];
    const area = Math.hypot(...n) / 2; weight += area; for (let k = 0; k < 3; k++) centre[k] += area * (p[k] + q[k] + r[k]) / 3;
  });
  if (!tris.length || Math.hypot(...sum) < 1e-9) return null;
  const normal = norm(sum);
  if (tris.some(n => Math.hypot(...n) > 1e-12 && dot(norm(n), normal) < 0.99)) return null;   // (not flat)
  return {centre: centre.map(v => v / weight), normal};
}

/** The size of a face of a box part: [its two sides]. */
const boxSides = (part, f) => (f === "nx" || f === "px" ? [part.d, part.h] : f === "ny" || f === "py" ? [part.w, part.d] : [part.w, part.h]);

/**
 * The project with a part of `shape` ("pipe", "bend", "cylinder", "cone", "sphere", "box") standing on the flat face `faceId` of part `partId`: its base in the middle of the face, its up out of the face, as wide as the
 * pipe or cylinder it grows from (a box face: half the shorter side), the wall, height and number of sides of a pipe copied, and the group and colour of the part. -> {model, id: the new part, or null when
 * nothing was done (no such part, face that is not flat, or shape)}.
 */
export function addPartOnFace(model, partId, faceId, shape) {
  const m = sanitize(model), src = m.parts.find(p => p.id === partId);
  if (!src || !["pipe", "bend", "cylinder", "cone", "sphere", "box"].includes(shape)) return {model: m, id: null};
  const frame = faceFrame(src, faceId);
  if (!frame) return {model: m, id: null};
  const round = ["pipe", "bend", "cylinder", "cone"].includes(src.shape), r = round ? src.r : Math.max(0.01, Math.min(...boxSides(src, faceId)) / 2);
  const wall = src.t !== undefined ? src.t : Math.max(0.005, Math.round(r * 0.15 * 1000) / 1000), h = round && src.shape !== "bend" ? src.h : 1;
  const fields = shape === "box" ? {w: 2 * r, h: 1, d: 2 * r}
    : shape === "bend" ? {r, t: wall, seg: src.seg, bendR: src.bendR ?? Math.max(1, r * 3), bendA: src.bendA ?? 90}
    : shape === "pipe" ? {r, t: wall, h, seg: src.seg} : shape === "sphere" ? {r, seg: src.seg} : {r, h, seg: src.seg};
  const turn = eulerForUp(frame.normal), before = m.parts.length;
  let next = addPart(m, {shape, color: src.color, ...(src.group !== undefined ? {group: src.group} : {}), ...fields, ...turn});
  if (next.parts.length === before) return {model: m, id: null};
  const q = next.parts[next.parts.length - 1], R = turnMatrix(q), up = [R[0][1], R[1][1], R[2][1]];   // (the turn is about the middle, h / 2 up the part's own axis: the middle is half a height out from the face)
  next = updatePart(next, q.id, {x: frame.centre[0] + up[0] * q.h / 2, y: frame.centre[1] + up[1] * q.h / 2 - q.h / 2, z: frame.centre[2] + up[2] * q.h / 2});
  return {model: next, id: q.id};
}
