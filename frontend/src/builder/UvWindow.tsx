"use client";
// The UV window: the picture of the face's material repeated over a square of the texture plane, with the face drawn on it. Drag the face to move it, a corner to scale it
// (Shift: each way on its own), the knob above it to turn it (Shift: in steps of 15 degrees). Below: the same as numbers, mirror and reset (docs/DESIGN.md "Editor pages").
import { useEffect, useMemo, useRef, useState } from "react";
import { faceUvIsland, setFaceUv, setFaceUvCorner, faceUvPoints, groupUvTransform, groupUvBox, type BuilderProject, type FaceUv, type Part } from "./model.mjs";
import { windowOf, toScreen, toUv, moveBy, scaleBy, turnBy, cornerBy } from "./uvWindow.mjs";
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

type Mode = "move" | "scale" | "free" | "turn" | "corner";
export function UvWindow({ model, part, face, textureId, onChange }: { model: BuilderProject; part: Part; face: string; textureId: string; onChange: (m: BuilderProject) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), [pic, setPic] = useState<HTMLCanvasElement | null>(null), [live, setLive] = useState<FaceUv | null>(null);
  const drag = useRef<{ mode: Mode; from: number[]; t: FaceUv; centre: number[]; corner?: number } | null>(null), [corners, setCorners] = useState(false);
  const saved: FaceUv = part.faceUv?.[face] ?? {}, cur = live ?? saved;
  const island = useMemo(() => faceUvIsland(model, part, face), [model, part, face]);
  const win = useMemo(() => windowOf(island.base, saved), [island, saved.du, saved.dv, saved.su, saved.sv, saved.rot, JSON.stringify(saved.c)]);   // (not while dragging: the window stays still under the pointer)
  const pts = useMemo(() => faceUvPoints(island.base, cur).map(p => toScreen(win, SIZE, p as [number, number])), [island, win, cur.du, cur.dv, cur.su, cur.sv, cur.rot, JSON.stringify(cur.c)]);
  const box = useMemo(() => {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }, [pts]);
  const centre = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2], knob = [centre[0], box.y0 - KNOB];
  const boxCorners = [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]];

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
    if (corners) {   // a round handle on every corner of the face, the ones that have been moved filled
      g.strokeStyle = "#e87722"; g.lineWidth = 1.5;
      pts.forEach(([x, y], k) => { g.fillStyle = cur.c && cur.c[k] ? "#e87722" : "#fff"; g.beginPath(); g.arc(x, y, HANDLE, 0, Math.PI * 2); g.fill(); g.stroke(); });
      return;
    }
    g.strokeStyle = "#fff"; g.lineWidth = 1; g.strokeRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
    g.beginPath(); g.moveTo(centre[0], box.y0); g.lineTo(knob[0], knob[1]); g.stroke();
    g.fillStyle = "#fff"; g.strokeStyle = "#e87722";
    for (const [x, y] of [...boxCorners, knob]) { g.beginPath(); g.rect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2); g.fill(); g.stroke(); }
  });

  const at = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * SIZE, (e.clientY - r.top) / r.height * SIZE]; };
  const near = (p: number[], q: number[]) => Math.abs(p[0] - q[0]) <= HANDLE + 3 && Math.abs(p[1] - q[1]) <= HANDLE + 3;
  const down = (e: React.PointerEvent) => {
    const p = at(e);
    if (corners) {   // the nearest corner handle (the last one drawn wins a tie, as it is on top)
      let best = -1, bd = Infinity;
      pts.forEach((q, k) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d <= HANDLE + 4 && d <= bd) { best = k; bd = d; } });
      if (best >= 0) { drag.current = { mode: "corner", from: p, t: { ...saved }, centre, corner: best }; canvas.current!.setPointerCapture(e.pointerId); }
      return;
    }
    const mode: Mode | null = near(p, knob) ? "turn" : boxCorners.some(c => near(p, c)) ? (e.shiftKey ? "free" : "scale") : p[0] >= box.x0 && p[0] <= box.x1 && p[1] >= box.y0 && p[1] <= box.y1 ? "move" : null;
    if (!mode) return;
    drag.current = { mode, from: p, t: { ...saved }, centre }; canvas.current!.setPointerCapture(e.pointerId);
  };
  const patchOf = (e: React.PointerEvent): FaceUv | null => {
    const d = drag.current; if (!d) return null;
    const p = at(e);
    if (d.mode === "corner") return { c: { ...(d.t.c ?? {}), [d.corner!]: cornerBy(d.t.c?.[d.corner!], win, SIZE, d.from, p) as [number, number] } };
    if (d.mode === "move") return moveBy(d.t, win, SIZE, d.from, p);
    if (d.mode === "turn") return turnBy(d.t, d.centre, d.from, p, e.shiftKey ? 15 : 0);
    return scaleBy(d.t, win, SIZE, d.centre, d.from, p, d.mode === "free" || e.shiftKey);
  };
  const move = (e: React.PointerEvent) => { const d = drag.current, patch = patchOf(e); if (d && patch) setLive({ ...d.t, ...patch }); };
  const up = (e: React.PointerEvent) => {
    const d = drag.current, patch = patchOf(e); drag.current = null;
    if (patch && d?.mode === "corner") onChange(setFaceUvCorner(model, part.id, face, d.corner!, patch.c![d.corner!]));
    else if (patch) onChange(setFaceUv(model, part.id, face, patch));
    setLive(null);
  };
  const edit = (patch: FaceUv) => onChange(setFaceUv(model, part.id, face, patch));
  const su = cur.su ?? 1, sv = cur.sv ?? 1, k = `${part.id}-${face}-${cur.du}-${cur.dv}-${su}-${sv}-${cur.rot}`;

  return (
    <div className="uv-window">
      <div className="seg" role="group" aria-label={t("What a drag in the UV window moves")}>
        <button type="button" aria-pressed={!corners} onClick={() => setCorners(false)}>{t("Face")}</button>
        <button type="button" aria-pressed={corners} title={t("Move single corners of the face on the texture")} onClick={() => setCorners(true)}>{t("Corners")}</button>
      </div>
      <canvas ref={canvas} style={{ width: SIZE, height: SIZE }} aria-label={t("UV window: the face on the texture")} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setLive(null); }} />
      <p className="hint">{corners ? t("Drag a corner to move it on the texture. Filled corners have been moved.") : t("Drag the face to move it, a corner to scale it (Shift: each way on its own), the knob to turn it (Shift: in steps).")}</p>
      <RangeField key={k + "du"} label="Move across (repeats)" unit="" step={0.05} min={-2} max={2} hardMin={-30} hardMax={30} value={cur.du ?? 0} onCommit={v => edit({ du: v })} />
      <RangeField key={k + "dv"} label="Move up (repeats)" unit="" step={0.05} min={-2} max={2} hardMin={-30} hardMax={30} value={cur.dv ?? 0} onCommit={v => edit({ dv: v })} />
      <RangeField key={k + "su"} label="Scale across" unit="" step={0.05} min={0.1} max={4} hardMin={0.05} hardMax={20} value={Math.abs(su)} onCommit={v => edit({ su: Math.sign(su) * v })} />
      <RangeField key={k + "sv"} label="Scale up" unit="" step={0.05} min={0.1} max={4} hardMin={0.05} hardMax={20} value={Math.abs(sv)} onCommit={v => edit({ sv: Math.sign(sv) * v })} />
      <RangeField key={k + "rot"} label="Turn (degrees)" unit="°" step={5} min={0} max={360} hardMin={0} hardMax={360} value={cur.rot ?? 0} onCommit={v => edit({ rot: v })} />
      <div className="seg wrap">
        <button type="button" onClick={() => edit({ su: -su })}>{t("Mirror across")}</button>
        <button type="button" onClick={() => edit({ sv: -sv })}>{t("Mirror up")}</button>
        <button type="button" disabled={!saved.c || !Object.keys(saved.c).length} onClick={() => edit({ c: {} })}>{t("Reset corners")}</button>
        <button type="button" disabled={!Object.keys(saved).length} onClick={() => edit({ du: 0, dv: 0, su: 1, sv: 1, rot: 0, c: {} })}>{t("Reset")}</button>
      </div>
    </div>
  );
}

/**
 * The same window for several faces at once (the chosen faces of a part that have a texture of repeats): the picture of the first of them, and every chosen face with that picture drawn on it as the game gets
 * it (each face's own uv edit and corner offsets). Drag them as one: inside the box to move them, a corner to scale them, the knob to turn them (Shift: in steps of 15 degrees), about the middle of the group.
 */
export function UvPreview({ model, part, faces, onChange }: { model: BuilderProject; part: Part; faces: string[]; onChange: (m: BuilderProject) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), [pic, setPic] = useState<HTMLCanvasElement | null>(null), [live, setLive] = useState<{ du: number; dv: number; s: number; rot: number } | null>(null);
  const drag = useRef<{ mode: "move" | "scale" | "turn"; from: number[]; centre: number[]; centreUv: number[] } | null>(null);
  const rowOf = (f: string) => model.materials.find(m => m.id === part.faces[f]);
  const first = faces.map(f => rowOf(f)).find(r => r?.texture && !r.texture.fit), textureId = first?.texture?.id ?? null;
  const shown = useMemo(() => faces.filter(f => { const r = rowOf(f); return r?.texture && !r.texture.fit && r.texture.id === textureId; }), [faces, model, part, textureId]);
  const box0 = useMemo(() => groupUvBox(model, part.id, shown), [model, part.id, shown]);
  const win = useMemo(() => windowOf(box0 ? [box0.lo, box0.hi, [box0.lo[0], box0.hi[1]], [box0.hi[0], box0.lo[1]]] : [[0, 0], [1, 1]]), [box0]);   // (not while dragging: the window stays still under the pointer)
  const centreUv = box0 ? [(box0.lo[0] + box0.hi[0]) / 2, (box0.lo[1] + box0.hi[1]) / 2] : [0.5, 0.5];
  const shownModel = useMemo(() => (live ? groupUvTransform(model, part.id, shown, { ...live, centre: centreUv }) : model), [model, part.id, shown, live]);
  const islands = useMemo(() => {
    const p2 = shownModel.parts.find(q => q.id === part.id) ?? part;
    return shown.map(f => { const { base, tris } = faceUvIsland(shownModel, p2, f); return { f, tris, pts: faceUvPoints(base, p2.faceUv?.[f] ?? {}).map(p => toScreen(win, SIZE, p as [number, number])) }; });
  }, [shownModel, part.id, shown, win]);
  const box = useMemo(() => {
    const xs = islands.flatMap(i => i.pts.map(p => p[0])), ys = islands.flatMap(i => i.pts.map(p => p[1]));
    return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  }, [islands]);
  const centre = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2], knob = [centre[0], box.y0 - KNOB], boxCorners = [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]];
  useEffect(() => { let on = true; setPic(null); if (textureId) picture(textureId).then(c => { if (on) setPic(c); }).catch(() => {}); return () => { on = false; }; }, [textureId]);
  useEffect(() => { setLive(null); }, [part.id, shown.join(",")]);
  useEffect(() => {
    const cv = canvas.current; if (!cv || !islands.length) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2); cv.width = SIZE * dpr; cv.height = SIZE * dpr;
    const g = cv.getContext("2d")!; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#c9ccc4"; g.fillRect(0, 0, SIZE, SIZE);
    if (pic) {
      const pat = g.createPattern(pic, "repeat");
      if (pat) {
        const a = SIZE / (win.span * pic.width), d = SIZE / (win.span * pic.height), e = -win.u0 / win.span * SIZE, f = SIZE - (1 - win.v0) * SIZE / win.span;
        g.save(); g.setTransform(dpr * a, 0, 0, dpr * d, dpr * e, dpr * f); g.fillStyle = pat;
        g.fillRect(-e / a, -f / d, SIZE / a, SIZE / d); g.restore();
      }
    }
    g.lineWidth = 1; g.strokeStyle = "rgba(0,0,0,0.35)";
    for (let k = Math.ceil(win.u0); k <= win.u0 + win.span; k++) { const x = toScreen(win, SIZE, [k, 0])[0]; g.beginPath(); g.moveTo(x, 0); g.lineTo(x, SIZE); g.stroke(); }
    for (let k = Math.ceil(win.v0); k <= win.v0 + win.span; k++) { const y = toScreen(win, SIZE, [0, k])[1]; g.beginPath(); g.moveTo(0, y); g.lineTo(SIZE, y); g.stroke(); }
    g.fillStyle = "rgba(232,119,34,0.28)"; g.strokeStyle = "#e87722"; g.lineWidth = 1.5;
    for (const { tris, pts } of islands) for (const tri of tris) { g.beginPath(); tri.forEach((i, k) => (k ? g.lineTo(pts[i][0], pts[i][1]) : g.moveTo(pts[i][0], pts[i][1]))); g.closePath(); g.fill(); g.stroke(); }
    g.strokeStyle = "#fff"; g.lineWidth = 1; g.strokeRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0);
    g.beginPath(); g.moveTo(centre[0], box.y0); g.lineTo(knob[0], knob[1]); g.stroke();
    g.fillStyle = "#fff"; g.strokeStyle = "#e87722";
    for (const [x, y] of [...boxCorners, knob]) { g.beginPath(); g.rect(x - HANDLE, y - HANDLE, HANDLE * 2, HANDLE * 2); g.fill(); g.stroke(); }
  });
  const at = (e: React.PointerEvent) => { const r = canvas.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * SIZE, (e.clientY - r.top) / r.height * SIZE]; };
  const near = (p: number[], q: number[]) => Math.abs(p[0] - q[0]) <= HANDLE + 3 && Math.abs(p[1] - q[1]) <= HANDLE + 3;
  const down = (e: React.PointerEvent) => {
    if (!islands.length) return;
    const p = at(e), mode = near(p, knob) ? "turn" : boxCorners.some(c => near(p, c)) ? "scale" : p[0] >= box.x0 && p[0] <= box.x1 && p[1] >= box.y0 && p[1] <= box.y1 ? "move" : null;
    if (!mode) return;
    drag.current = { mode, from: p, centre, centreUv }; canvas.current!.setPointerCapture(e.pointerId);
  };
  const paramsOf = (e: React.PointerEvent) => {
    const d = drag.current; if (!d) return null;
    const p = at(e);
    if (d.mode === "move") { const a = toUv(win, SIZE, d.from as [number, number]), b = toUv(win, SIZE, p as [number, number]); return { du: b[0] - a[0], dv: b[1] - a[1], s: 1, rot: 0 }; }
    if (d.mode === "scale") { const da = Math.hypot(d.from[0] - d.centre[0], d.from[1] - d.centre[1]), db = Math.hypot(p[0] - d.centre[0], p[1] - d.centre[1]); return { du: 0, dv: 0, s: da > 1e-9 ? Math.min(20, Math.max(0.05, db / da)) : 1, rot: 0 }; }
    const ang = (q: number[]) => Math.atan2(-(q[1] - d.centre[1]), q[0] - d.centre[0]) * 180 / Math.PI;
    let rot = ang(p) - ang(d.from); if (e.shiftKey) rot = Math.round(rot / 15) * 15;
    return { du: 0, dv: 0, s: 1, rot };
  };
  const move = (e: React.PointerEvent) => { const q = paramsOf(e); if (q) setLive(q); };
  const up = (e: React.PointerEvent) => {
    const q = paramsOf(e), c = drag.current?.centreUv ?? centreUv; drag.current = null;
    if (q) onChange(groupUvTransform(model, part.id, shown, { ...q, centre: c }));
    setLive(null);
  };
  if (!islands.length) return null;
  return (
    <div className="uv-window">
      <canvas ref={canvas} style={{ width: SIZE, height: SIZE }} aria-label={t("The chosen faces on the texture")} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setLive(null); }} />
      <p className="hint">{t("Drag the faces to move them together, a corner to scale them, the knob to turn them (Shift: in steps). Choose one face to edit it alone.")}</p>
      {shown.length < faces.length && <p className="hint">{t("Of the {all} chosen faces, {n} have this texture and are drawn.", { n: shown.length, all: faces.length })}</p>}
    </div>
  );
}
