// The modeller's project file: the prop as plain JSON (what the project keeps, model.mjs sanitize), to keep, to send, or to read into another project or
// account. Pure, no DOM. The link to the item the prop was saved as (My items) stays out of it: it belongs to this account, the project read into keeps its own.
import { sanitize, FORMAT, VERSION, MAX_PARTS } from "./model.mjs";
import { parseCgTextureId } from "./cgMaterials.mjs";

/** The project as the text of a file. */
export function projectFileText(model) {
  return JSON.stringify({ ...sanitize({ ...model, item: null }), item: undefined });
}

/**
 * What a file holds: {ok: true, model (cleaned, no item), leftOut (parts past the limit), textures (the ids of the user's own textures it uses: they are in this account only
 * if it is the one they were made in; the built-in materials are in every account)} or {ok: false, error: "notjson" | "notproject" | "toonew"}.
 */
export function readProjectFile(text) {
  let raw;
  try { raw = JSON.parse(String(text)); } catch { return { ok: false, error: "notjson" }; }
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || raw.format !== FORMAT || !Array.isArray(raw.parts)) return { ok: false, error: "notproject" };
  if (!(Number(raw.version) <= VERSION)) return { ok: false, error: "toonew" };
  const model = sanitize({ ...raw, item: null });
  const used = raw.parts.filter(p => p && typeof p === "object" && !Array.isArray(p)).length;
  const textures = [...new Set(model.materials.map(m => m.texture && m.texture.id).filter(id => id && !parseCgTextureId(id)))];
  return { ok: true, model, leftOut: Math.max(0, used - MAX_PARTS), textures };
}
