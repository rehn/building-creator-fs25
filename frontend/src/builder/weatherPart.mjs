// A weathering part (Lars, 2026-12-19): a thin box put just outside a face of a box, the size of that face and turned as the box is, with a weathering texture (weathering.mjs) once over its outer face.
// Where the picture has holes the game shows the wall behind. Pure, no DOM.
import { sanitize, addPart, addMaterial, centreOf, turnMatrix, MAX_MATERIALS } from "./model.mjs";
import { WEATHERING } from "./weathering.mjs";
import { surfaceTextureId } from "./surfaceTextures.mjs";

const THICK = 0.01, GAP = 0.002;   // (metres: the thin part's depth and the space between it and the wall, so the two do not fight over the same pixels)
const FACES = {nx: [0, -1], px: [0, 1], ny: [1, -1], py: [1, 1], nz: [2, -1], pz: [2, 1]};   // (face -> [axis of the box, which way it faces])

/**
 * The project with a weathering part in front of face `faceId` ("nx" "px" "ny" "py" "nz" "pz") of box part `partId`, in the weathering `kind` (a key of WEATHERING). It has the box's group and turn, no collision,
 * and a material row for the weathering (one that already has it is used again). -> {model, id: the new part, or null when nothing was done (not a box, no such face or kind)}.
 */
export function addWeatheringOverlay(model, partId, faceId, kind) {
  const m = sanitize(model), box = m.parts.find(p => p.id === partId), w = WEATHERING[kind];
  if (!box || box.shape !== "box" || !FACES[faceId] || !w) return {model: m, id: null};
  const [axis, sign] = FACES[faceId], size = [box.w, box.h, box.d], R = turnMatrix(box), c = centreOf(box);
  const out = size.map((s, i) => (i === axis ? THICK : s)), reach = size[axis] / 2 + THICK / 2 + GAP, local = [0, 0, 0]; local[axis] = sign * reach;
  const centre = [0, 1, 2].map(i => c[i] + R[i][0] * local[0] + R[i][1] * local[1] + R[i][2] * local[2]);
  // the material row of the weathering: the colour is the weathering's, the picture once over the face
  const id = surfaceTextureId(kind, w.color);
  let mm = m, row = mm.materials.find(x => x.texture && x.texture.id === id);
  if (!row) {
    if (mm.materials.length >= MAX_MATERIALS) return {model: m, id: null};
    mm = addMaterial(mm, {name: w.label, color: w.color, texture: {id, meters: 1, fit: true}});
    row = mm.materials[mm.materials.length - 1];
  }
  const before = mm.parts.length;
  mm = addPart(mm, {shape: "box", name: w.label, w: out[0], h: out[1], d: out[2], x: centre[0], y: centre[1] - out[1] / 2, z: centre[2], rotX: box.rotX, rotY: box.rotY, rotZ: box.rotZ, color: w.color,
    collision: false, ...(box.group !== undefined ? {group: box.group} : {}), faces: {[faceId]: row.id}});
  if (mm.parts.length === before) return {model: m, id: null};
  return {model: mm, id: mm.parts[mm.parts.length - 1].id};
}
