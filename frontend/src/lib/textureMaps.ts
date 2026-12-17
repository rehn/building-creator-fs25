// The maps of a texture a prop's material uses: one of the building surfaces (made here, builder/surfaceTextures.mjs) or one of the user's textures (read from the server).
import { api } from "@/lib/api";
import { decodeDds } from "@/editor/dds.mjs";
import { surfaceTextureMaps } from "@/builder/surfaceTextures.mjs";
import { parseCgTextureId, cgMapUrls } from "@/builder/cgMaterials.mjs";

/** A built-in realistic material's picture (public/materials) as RGBA, top row first, without a colour conversion (a normal or roughness map is data). */
async function readPicture(url: string): Promise<{ width: number; height: number; rgba: Uint8ClampedArray }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url);
  const bitmap = await createImageBitmap(await res.blob(), { colorSpaceConversion: "none" });
  const canvas = document.createElement("canvas"); canvas.width = bitmap.width; canvas.height = bitmap.height;
  const g = canvas.getContext("2d")!; g.drawImage(bitmap, 0, 0); bitmap.close();
  return { width: canvas.width, height: canvas.height, rgba: g.getImageData(0, 0, canvas.width, canvas.height).data };
}

/** The diffuse map as RGBA, top row first. */
export async function loadDiffuse(id: string): Promise<{ width: number; height: number; rgba: Uint8ClampedArray }> {
  const s = surfaceTextureMaps(id), cg = parseCgTextureId(id);
  if (s) return { width: s.size, height: s.size, rgba: s.diffuse };
  if (cg) return readPicture(cgMapUrls(cg.asset).color);
  const d = decodeDds(new Uint8Array(await api.textureFile(id, "diffuse")));
  return { width: d.width, height: d.height, rgba: new Uint8ClampedArray(d.data) };
}

/** The diffuse and normal maps (square RGBA); a built-in realistic material also has its roughness map (grey, in every channel) and, where it has them, metalness and occlusion maps; quality "2k": its 2048 pixel maps (the export). */
export async function loadMaps(id: string, quality: "1k" | "2k" = "1k"): Promise<{ size: number; diffuse: Uint8ClampedArray; normal: Uint8ClampedArray; rough?: Uint8ClampedArray; metal?: Uint8ClampedArray; ao?: Uint8ClampedArray }> {
  const s = surfaceTextureMaps(id), cg = parseCgTextureId(id);
  if (s) return s;
  if (cg) {
    const u = cgMapUrls(cg.asset, quality), [d, n, r, m, a] = await Promise.all([readPicture(u.color), readPicture(u.normal), readPicture(u.rough), cg.metalMap ? readPicture(u.metal) : null, cg.aoMap ? readPicture(u.ao) : null]);
    return { size: d.width, diffuse: d.rgba, normal: n.rgba, rough: r.rgba, ...(m ? { metal: m.rgba } : {}), ...(a ? { ao: a.rgba } : {}) };
  }
  const [d, n] = await Promise.all((["diffuse", "normal"] as const).map(async k => decodeDds(new Uint8Array(await api.textureFile(id, k)))));
  return { size: d.width, diffuse: new Uint8ClampedArray(d.data), normal: new Uint8ClampedArray(n.data) };
}
