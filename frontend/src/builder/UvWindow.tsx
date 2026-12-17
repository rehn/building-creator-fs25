"use client";
// The UV window: the picture of the face's material repeated over a square of the texture plane, with the face drawn on it. Drag the face to move it, a corner to scale it
// (Shift: each way on its own), the knob above it to turn it (Shift: in steps of 15 degrees). Below: the same as numbers, mirror and reset (docs/DESIGN.md "Editor pages").
import { useEffect, useMemo, useRef, useState } from "react";
import { faceUvIsland, setFaceUv, transformUv, type BuilderProject, type FaceUv, type Part } from "./model.mjs";
import { windowOf, toScreen, moveBy, scaleBy, turnBy } from "./uvWindow.mjs";
import { loadDiffuse, loadMaps } from "@/lib/textureMaps";
import { parseCgTextureId } from "./cgMaterials.mjs";
import { RangeField } from "@/components/RangeField";
import { t } from "@/i18n/index.mjs";

const SIZE = 240, HANDLE = 6, KNOB = 24;
const pictures = new Map<string, Promise<HTMLCanvasElement>>();   // (a material's picture as a canvas, once for the page)
function picture(id: string): Promise<HTMLCanvasElement> {
  if (!pictures.has(id)) {
    const load = parseCgTextureId(id) ? loadMaps(id).then(m => ({ width: m.size, height: m.size, rgba: m.diffuse })) : loadDiffuse(id);
    pictures.set(id, load.then(d => {
      const c = document.createElement("canvas"); c.width = d.width; c.height = d.height;
      c.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(d.rgba), d.width, d.height), 0, 0);
      return c;
    }).catch(e => { pictures.delete(id); throw e; }));
  }
  return pictures.get(id)!;
}

type Mode = "move" | "scale" | "free" | "turn";
export function UvWindow({ model, part, face, textureId, onChange }: { model: BuilderProject; part: Part; face: string; textureId: string; onChange: (m: BuilderProject) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), [pic, setPic] = useState<HTMLCanvasElement | null>(null), [live, setLive] = useState<FaceUv | null>(null);
  const drag = useRef<{ mode: Mode; from: number[]; t: FaceUv; centre: number[] } | null>(null);
  const saved: FaceUv = part.faceUv?.[face] ?? {}, cur = live ?? saved;
  const island = useMemo(() => faceUvIsland(model, part, face), [model, part, face]);
  const win = useMemo(() => windowOf(island.base, saved), [island, saved.du, saved.dv, saved.su, saved.sv, saved.rot]);   // (not while dragging: the window stays still under the pointer)
  const pts = useMemo(() => transformUv(island.base, cur).map(p => toScreen(win, SIZE, p as [number, number])), [island, win, cur.du, cur.dv, cur.su, cur.sv, cur.rot]);
  const box = useMemo(() => {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }, [pts]);
  const centre = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2], knob = [centre[0], box.y0 - KNOB];
  const corners = [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]];

  useEffect(() => { let on = true; setPic(null); picture(textureId).then(c => { if (on) setPic(c); }).catch(() => {}); return () => { on = false; }; }, [textureId]);
  useEffect(() => { setLive(null); }, [face, part.id]);

  useEffect(() => {
    const cv = canvas.current; if (!cv) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2); cv.width = SIZE * dpr; cv.height = SIZE * dpr;
    const g = cv.getContext("2d")!; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#c9ccc4"; g.fillRect(0, 0, SIZE, SIZE);
    if (pic) {   // the picture once for every repeat (u = 0..1 across, v up): pixel (px, py) is at u = px / w, v = 1 - py / h
      const pat = g.createPattern(pic, "repeat");
      if (pat) {
        const a = SIZE / (win.span * pic.width), d = SIZE / (win.span * pic.height), e = -win.u0 / win.span * SIZE, f = SIZE - (1 - win.v0) * SIZE / win.span;
        g.save(); g.setTransform(dpr * a, 0, 0, dpr * d, dpr * e, dpr * f); g.fillStyle = pat;
        g.fillRect(-e / a, -f / d, SIZE / a, SIZE / d); g.restore();
      }
    }
    g.lineWidth = 1; g.strokeStyle = "rgba(0,0,0,0.35)";   // the edges of the repeats
    for (let k = Math.ceil(win.u0); k <= win.u0 + win.span; k++) { const x = toScreen(win, SIZE, [k, 0])[0]; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, SIZE); g.stroke(); }
    for (let k = Math.ceil(win.v0); k <= win.v0 + win.span; k++) { const y = toScreen(win, SIZE, [0, k])[1]; g.beginPath(); g.moveTo(0, y); g.lineTo(SIZE, y); g.stroke(); }
    g.fillStyle = "rgba(232,119,34,0.28)"; g.strokeStyle = "#e87722"; g.lineWidth = 1.5;
    for (const tri of island.tris) { g.beginPath(); tri.forEach((i, k) => (k ? g.lineTo(pts[i][0], pts[i][1]) : g.moveTo(pts[i][0], pts[i][1]))); g.closePath(); g.fill(); g.stroke(); }
    g.strokeStyle = "#fff"; g.lineWidth = 1; g.strokeRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
    g.beginPath(); g.moveTo(centre[0], box.y0); g.lineTo(knob[0], knob[1]); g.stroke();
    g.fillStyle = "#fff"; g.strokeStyle = "#e87722";
    for (const [x, y] of [...corners, knob]) { g.beginPath(); g.rect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2); g.fill(); g.stroke(); }
  });

  const at = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * SIZE, (e.clientY - r.top) / r.height * SIZE]; };
  const near = (p: number[], q: number[]) => Math.abs(p[0] - q[0]) <= HANDLE + 3 && Math.abs(p[1] - q[1]) <= HANDLE + 3;
  const down = (e: React.PointerEvent) => {
    const p = at(e);
    const mode: Mode | null = near(p, knob) ? "turn" : corners.some(c => near(p, c)) ? (e.shiftKey ? "free" : "scale") : p[0] >= box.x0 && p[0] <= box.x1 && p[1] >= box.y0 && p[1] <= box.y1 ? "move" : null;
    if (!mode) return;
    drag.current = { mode, from: p, t: { ...saved }, centre }; canvas.current!.setPointerCapture(e.pointerId);
  };
  const patchOf = (e: React.PointerEvent): FaceUv | null => {
    const d = drag.current; if (!d) return null;
    const p = at(e);
    if (d.mode === "move") return moveBy(d.t, win, SIZE, d.from, p);
    if (d.mode === "turn") return turnBy(d.t, d.centre, d.from, p, e.shiftKey ? 15 : 0);
    return scaleBy(d.t, win, SIZE, d.centre, d.from, p, d.mode === "free" || e.shiftKey);
  };
  const move = (e: React.PointerEvent) => { const d = drag.current, patch = patchOf(e); if (d && patch) setLive({ ...d.t, ...patch }); };
  const up = (e: React.PointerEvent) => {
    const patch = patchOf(e); drag.current = null;
    if (patch) onChange(setFaceUv(model, part.id, face, patch));
    setLive(null);
  };
  const edit = (patch: FaceUv) => onChange(setFaceUv(model, part.id, face, patch));
  const su = cur.su ?? 1, sv = cur.sv ?? 1, k = `${part.id}-${face}-${cur.du}-${cur.dv}-${su}-${sv}-${cur.rot}`;

  return (
    <div className="uv-window">
      <canvas ref={canvas} style={{ width: SIZE, height: SIZE }} aria-label={t("UV window: the face on the texture")} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setLive(null); }} />
      <p className="hint">{t("Drag the face to move it, a corner to scale it (Shift: each way on its own), the knob to turn it (Shift: in steps).")}</p>
      <RangeField key={k + "du"} label="Move across (repeats)" unit="" step={0.05} min={-2} max={2} hardMin={-30} hardMax={30} value={cur.du ?? 0} onCommit={v => edit({ du: v })} />
      <RangeField key={k + "dv"} label="Move up (repeats)" unit="" step={0.05} min={-2} max={2} hardMin={-30} hardMax={30} value={cur.dv ?? 0} onCommit={v => edit({ dv: v })} />
      <RangeField key={k + "su"} label="Scale across" unit="" step={0.05} min={0.1} max={4} hardMin={0.05} hardMax={20} value={Math.abs(su)} onCommit={v => edit({ su: Math.sign(su) * v })} />
      <RangeField key={k + "sv"} label="Scale up" unit="" step={0.05} min={0.1} max={4} hardMin={0.05} hardMax={20} value={Math.abs(sv)} onCommit={v => edit({ sv: Math.sign(sv) * v })} />
      <RangeField key={k + "rot"} label="Turn (degrees)" unit="°" step={5} min={0} max={360} hardMin={0} hardMax={360} value={cur.rot ?? 0} onCommit={v => edit({ rot: v })} />
      <div className="seg wrap">
        <button type="button" onClick={() => edit({ su: -su })}>{t("Mirror across")}</button>
        <button type="button" onClick={() => edit({ sv: -sv })}>{t("Mirror up")}</button>
        <button type="button" disabled={!Object.keys(saved).length} onClick={() => edit({ du: 0, dv: 0, su: 1, sv: 1, rot: 0 })}>{t("Reset")}</button>
      </div>
    </div>
  );
}
