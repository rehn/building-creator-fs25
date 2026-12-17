"use client";
// A ball in the material card that shows the chosen material as it will look (colour or texture, bumps, shine, metal, tint): drag it to turn it.
import { useEffect, useRef, useState } from "react";
import { createMaterialPreview, type MaterialPreview as Preview } from "./materialPreview.mjs";
import type { Material } from "./model.mjs";
import { loadDiffuse, loadMaps } from "@/lib/textureMaps";
import { parseCgTextureId } from "./cgMaterials.mjs";
import { t } from "@/i18n/index.mjs";

export function MaterialPreview({ row }: { row: Material }) {
  const canvas = useRef<HTMLCanvasElement>(null), preview = useRef<Preview | null>(null), asked = useRef(new Set<string>());
  const [loaded, setLoaded] = useState(0);
  useEffect(() => {
    if (!canvas.current) return;
    try { preview.current = createMaterialPreview(canvas.current); } catch (e) { console.error("material preview", e); return; }   // (no WebGL: no preview)
    return () => { preview.current?.dispose(); preview.current = null; asked.current.clear(); };
  }, []);
  const id = row.texture?.id ?? null;
  useEffect(() => {
    const p = preview.current;
    if (!p || !id || p.hasTexture(id) || asked.current.has(id)) return;
    asked.current.add(id);
    (parseCgTextureId(id) ? loadMaps(id).then(m => ({ width: m.size, height: m.size, rgba: m.diffuse, normal: m.normal, rough: m.rough, metal: m.metal, ao: m.ao })) : loadDiffuse(id))
      .then(d => { preview.current?.setTexture(id, d); setLoaded(n => n + 1); }).catch(e => { console.error("texture", id, e); asked.current.delete(id); });
  }, [id]);
  useEffect(() => { preview.current?.show(row); }, [row, loaded]);
  return <canvas ref={canvas} className="builder-material-preview" aria-label={t("Preview of the material (drag to turn it)")} />;
}
