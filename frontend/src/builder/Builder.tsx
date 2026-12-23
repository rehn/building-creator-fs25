"use client";
// The modeller's editor, laid out as the building's and the mod's (docs/DESIGN.md "Editor pages"): the tree of the prop in the left panel, the settings of what is chosen as cards
// in the details panel, the 3D view filling the rest (docs/PLAN_BUILDER.md).
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { MAX_VERTICES as MAX_MESH_VERTICES, MAX_FACES as MAX_MESH_FACES } from "./mesh.mjs";
import { addPartOnFace, faceFrame } from "./attach.mjs";
import { addHood, addPlane, setFacesMaterial, layoutFaceUvs, setFaceUv, toMeshPart, shapeBack, scaleParts, editMesh, turnMatrix, addGroup, addMaterial, addPart, duplicateParts, duplicatePart, groundPart, groundParts, mirrorParts, moveParts, pivotOf, revolveParts, rotateParts, partFaces, removeGroup, removeMaterial, removeParts, removePart, renameGroup, setGroupOf, setHidden, setGroupHidden, isHidden, sanitize, setFaceMaterial, setFaceRotation, updateMaterial, updatePart, updateParts, withItemOf, MAX_MATERIALS, type BuilderProject, type Part } from "./model.mjs";
import { createBuilderView, type BuilderView } from "./view.mjs";
import { rangeIds, toggleId } from "./drag.mjs";
import { edgeEnds, meshEdges } from "./mesh.mjs";
import { meshFromObj } from "./objMesh.mjs";
import { weatherProfiles } from "./weatherMask.mjs";
import { cutWithPlane, simplifyMesh, softMove, softScale, softRotate, softScaleAlong, softSelection, bridgeFaces, dissolveEdges, mergeFaces, recalcNormals, facesDirection, scaleAlong, scaleVertices, rotateVertices, fillHoles, mirrorMesh, faceFromVertices, slideDirection, bevelVertices, slideEdges, loopCut, bevelEdges, moveVertices, extrudeFaces, insetFaces, deleteFaces, subdivideFaces, flipFaces, mergeVertices } from "./meshEdit.mjs";
import { api, type Texture } from "@/lib/api";
import { History } from "@/editor/layout.mjs";
import { loadDiffuse, loadMaps } from "@/lib/textureMaps";
import { CG_MATERIALS, cgTextureId, parseCgTextureId } from "./cgMaterials.mjs";
import { addWeatheringOverlay } from "./weatherPart.mjs";
import { SURFACE_TEXTURES, CUTOUT_TEXTURES, WEATHER_TEXTURES, parseSurfaceTextureId, surfaceTextureId, surfaceTextureMeters } from "./surfaceTextures.mjs";
import { MaterialPreview } from "./MaterialPreview";
import { UvWindow, UvPreview } from "./UvWindow";
import { RangeField } from "@/components/RangeField";
import { TreeRow } from "@/components/TreeRow";
import { usePanelSizes } from "@/components/usePanelSizes";
import { t } from "@/i18n/index.mjs";

export type BuilderModel = BuilderProject;
export interface BuilderHandle { snapshot: () => string | null; picture: (size: number) => Promise<{ width: number; height: number; rgba: Uint8ClampedArray } | null>; setItemId: (id: string) => void; undo: () => void; redo: () => void; replaceModel: (m: BuilderModel) => void }
export interface BuilderHistory { canUndo: boolean; canRedo: boolean }

type Num = "x" | "y" | "z" | "rotX" | "rotY" | "rotZ" | "w" | "d" | "h" | "r" | "seg" | "t" | "bendR" | "bendA";
// label, step, the slider's ends, the ends of what may be typed (what the model allows), unit
const NUM: Record<Num, [string, number, number, number, number, number, string]> = {
  x: ["x", 0.05, -10, 10, -200, 200, "m"], y: ["y", 0.05, 0, 10, -10, 100, "m"], z: ["z", 0.05, -10, 10, -200, 200, "m"],
  rotX: ["Tilt forward, around x (degrees)", 5, -180, 180, -180, 180, "°"], rotY: ["Turn, around y (degrees)", 5, -180, 180, -180, 180, "°"], rotZ: ["Tilt sideways, around z (degrees)", 5, -180, 180, -180, 180, "°"],
  seg: ["Sides (more is rounder)", 1, 6, 64, 6, 64, ""], w: ["Width", 0.05, 0.05, 10, 0.01, 50, "m"], d: ["Depth", 0.05, 0.05, 10, 0.01, 50, "m"], h: ["Height", 0.05, 0.05, 10, 0.01, 50, "m"], r: ["Radius", 0.05, 0.05, 5, 0.01, 25, "m"],
  t: ["Wall thickness", 0.01, 0.01, 0.5, 0.005, 25, "m"], bendR: ["Bend radius (to the middle of the pipe)", 0.05, 0.1, 5, 0.01, 50, "m"], bendA: ["Bend angle (degrees)", 5, 5, 180, 5, 180, "°"],
};

/** What the tree has chosen when no part is: the prop itself (its game mod settings) or the materials. */
type Node = "root" | "materials";

export default function Builder({ initial, onChange, onReady, onHistory }: { initial: Record<string, unknown>; onChange: (m: BuilderModel) => void; onReady?: (h: BuilderHandle) => void; onHistory?: (h: BuilderHistory) => void }) {
  const [model, setModel] = useState<BuilderModel>(() => sanitize(initial));
  const modelRef = useRef(model);
  modelRef.current = model;
  // Undo and redo: a step is one change (a typed number, a drag that is let go, a click); the link to the saved item is not one (withItemOf).
  const hist = useRef<History | null>(null);
  if (!hist.current) hist.current = new History(model);
  const syncHistory = () => onHistory?.({ canUndo: !!hist.current?.canUndo, canRedo: !!hist.current?.canRedo });
  const commit = (next: BuilderModel) => { hist.current?.push(next); setModel(next); onChange(next); syncHistory(); };
  // the chosen parts (their ids): one chooses it for the cards below, several get the group card (shift or ctrl in the view and the tree adds, a rectangle dragged with shift or ctrl takes in the parts it covers)
  const [selection, setSelection] = useState<number[]>([]);
  const chosen = selection.length === 1 ? selection[0] : null;
  const setChosen = (id: number | null) => setSelection(id === null ? [] : [id]);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  // a group chosen in the tree (its parts are the choice, its card is shown); null: none
  const [groupNode, setGroupNode] = useState<number | null>(null);
  const [folded, setFolded] = useState<number[]>([]);
  const dragged = useRef<number[]>([]);   // (the parts being dragged in the tree)
  const anchor = useRef<number | null>(null);   // (where a range in the tree starts)
  const [node, setNode] = useState<Node>("root");
  // the left panel's tab: the parts (a tree) or the materials (a list; the chosen one has its card on the right)
  const [side, setSide] = useState<"parts" | "materials">("parts");
  const [materialId, setMaterialId] = useState<number | null>(null);
  const [closed, setClosed] = useState(false);
  const bench = useRef<HTMLDivElement>(null);
  const panels = usePanelSizes(bench);
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<BuilderView | null>(null);
  // the faces chosen for a material (the Faces card, a click in the Material view, shift or ctrl adds): one is the face the card edits, several are given a material and a uv layout together
  const [faceSel, setFaceSel] = useState<string[]>([]), [weatherKind, setWeatherKind] = useState(WEATHER_TEXTURES[0].kind);
  const face = faceSel.length === 1 ? faceSel[0] : null;
  const setFace = (f: string | null) => setFaceSel(f === null ? [] : [f]);
  // what a click in the view does: "object" chooses a part and a drag moves it, "material" chooses a face of a part
  const [mode, setMode] = useState<"object" | "material">("object");
  const weatherPlan = useMemo(() => weatherProfiles(model)?.plan ?? null, [model]);   // (what is on the game shader's two layers: rust and dirt may share one)
  const modeRef = useRef(mode); modeRef.current = mode;
  const [library, setLibrary] = useState<Texture[]>([]);   // the user's saved textures (My textures)
  const [loaded, setLoaded] = useState(0);                // how many texture pictures the view has got (a change redraws)
  const asked = useRef(new Set<string>());
  const pick = useRef<(id: number | null, face: string | null, how?: { add: boolean }) => void>(() => {});
  pick.current = (id, f, how) => {
    setGroupNode(null);
    if (how?.add && f && id !== null && modeRef.current === "material" && id === pickedRef.current) { setFaceSel(s => (s.includes(f) ? s.filter(x => x !== f) : [...s, f])); return; }
    if (how?.add && id !== null) { setSelection(s => toggleId(s, id)); setFace(null); anchor.current = id; return; }
    setChosen(id); setFace(id === null ? null : f); anchor.current = id;
  };
  const taken = useRef<(ids: number[], add: boolean) => void>(() => {});
  taken.current = (ids, add) => { setGroupNode(null); setSelection(s => add ? [...new Set([...s, ...ids])] : ids); setFace(null); };
  const moved = useRef<(id: number, at: { x: number; y: number; z: number }) => void>(() => {});
  moved.current = (id, at) => {
    const m = modelRef.current, p = m.parts.find(q => q.id === id), group = selectionRef.current;
    if (p && group.length > 1 && group.includes(id)) commit(moveParts(m, group, [at.x - p.x, at.y - p.y, at.z - p.z]));   // (a group moves as one)
    else commit(updatePart(m, id, at));
  };

  const slid = useRef<(ids: number[], by: number[]) => void>(() => {});
  slid.current = (ids, by) => commit(moveParts(modelRef.current, ids, by as [number, number, number]));
  const turned = useRef<(ids: number[], axis: "x" | "y" | "z", deg: number, pivot: number[]) => void>(() => {});
  turned.current = (ids, axis, deg, pivot) => commit(rotateParts(modelRef.current, ids, { axis, angle: deg, pivot }));

  const scaled = useRef<(ids: number[], axis: "x" | "y" | "z" | "all", k: number, pivot: number[]) => void>(() => {});
  scaled.current = (ids, axis, k, pivot) => commit(scaleParts(modelRef.current, ids, { axis, k, pivot }));

  useEffect(() => {
    if (!canvas.current) return;
    const v = createBuilderView(canvas.current, { onPick: (id, f, how) => pick.current(id, f, how), onSelect: (ids, add) => taken.current(ids, add), onMoveEnd: (id, at) => moved.current(id, at), onSlide: (ids, by) => slid.current(ids, by), onTurn: (ids, axis, deg, pivot) => turned.current(ids, axis, deg, pivot), onEditPick: (ids, add) => editPick.current(ids, add), onEditSlide: by => editSlide.current(by), onEditSlideLoop: by => editSlideLoop.current(by), onEditExtrude: by => editExtrude.current(by), onScale: (ids, axis, k, pivot) => scaled.current(ids, axis, k, pivot), onEditTurn: (axis, deg) => editTurn.current(axis, deg), onEditScale: (axis, k) => editScale.current(axis, k) });
    view.current = v;
    v.show(model, selection, faceSel.length > 1 ? faceSel : face); v.frame(model);
    onReady?.({ snapshot: v.snapshot, picture: v.picture, setItemId: id => { const next = sanitize({ ...modelRef.current, item: { id } }); setModel(next); onChange(next); }, undo: () => stepRef.current("undo"), redo: () => stepRef.current("redo"), replaceModel: m => replaceRef.current(m) });
    syncHistory();
    return () => { v.dispose(); view.current = null; };
    // (mounted once; later changes are drawn by the effect below)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { view.current?.setMode(mode); }, [mode]);
  // mesh editing (a mesh part chosen alone): vertices or faces to choose and change, see the mesh card
  const [edit, setEdit] = useState<{ kind: "vertex" | "edge" | "face" } | null>(null);
  const [meshSel, setMeshSel] = useState<number[]>([]);
  const [edgeHandle, setEdgeHandle] = useState<"slide" | "axes">("slide"), [bevelBy, setBevelBy] = useState(0.1), [bevelSeg, setBevelSeg] = useState(1), [slideBy, setSlideBy] = useState(0.1), [cutCount, setCutCount] = useState(1), [extrudeBy, setExtrudeBy] = useState(0.25), [insetBy, setInsetBy] = useState(0.1), [mergeBy, setMergeBy] = useState(0.01), [bridgeSeg, setBridgeSeg] = useState(1), [simplifyKeep, setSimplifyKeep] = useState(50), [cutAxis, setCutAxis] = useState<0 | 1 | 2>(1), [cutAt, setCutAt] = useState(0.5), [softOn, setSoftOn] = useState(false), [softRadius, setSoftRadius] = useState(0.5), [scaleBy, setScaleBy] = useState(1.5), [scaleAxes, setScaleAxes] = useState<"all" | "x" | "y" | "z">("all"), [vertTurn, setVertTurn] = useState(15), [turnAxis, setTurnAxis] = useState<0 | 1 | 2>(1), [mirrorAxis, setMirrorAxis] = useState<0 | 1 | 2>(0), [mirrorSide, setMirrorSide] = useState<1 | -1>(1);
  const editPart = edit && chosen !== null ? model.parts.find(q => q.id === chosen && q.shape === "mesh") ?? null : null;
  // chosen edges that can slide (a loop) get one arrow along the way they slide, in the world, instead of the axis arrows
  const slideDirWorld = (() => {
    if (!editPart || !edit || edit.kind !== "edge" || edgeHandle !== "slide" || !meshSel.length) return undefined;
    const d = slideDirection(editPart.mesh!, meshSel);
    if (!d) return undefined;
    const R = turnMatrix(editPart);
    return [0, 1, 2].map(i => R[i][0] * d[0] + R[i][1] * d[1] + R[i][2] * d[2]);
  })();
  // chosen faces get an arrow along the way they face (turned into the world): drag it to extrude them
  // the vertices the soft selection reaches, as a weight for each (the view shades them), only when it is on and something is chosen
  const softShade = (() => {
    if (!editPart || !edit || !softOn || softRadius <= 0 || !meshSel.length) return undefined;
    const ids = edit.kind === "vertex" ? meshSel : edit.kind === "edge" ? [...new Set(meshSel.flatMap(edgeEnds))] : [...new Set(editPart.mesh!.f.filter(f => meshSel.includes(f.id)).flatMap(f => f.v))], w = softSelection(editPart.mesh!, ids, softRadius).weights, out = new Array(editPart.mesh!.v.length / 3).fill(0);
    for (const [i, v] of w) out[i] = v;
    return out;
  })();
  const extrudeDirWorld = (() => {
    if (!editPart || !edit || edit.kind !== "face" || !meshSel.length) return undefined;
    const d = facesDirection(editPart.mesh!, meshSel);
    if (!d) return undefined;
    const R = turnMatrix(editPart);
    return [0, 1, 2].map(i => R[i][0] * d[0] + R[i][1] * d[1] + R[i][2] * d[2]);
  })();
  useEffect(() => { view.current?.show(model, selection, mode === "material" ? (faceSel.length > 1 ? faceSel : face) : null, editPart && edit ? { kind: edit.kind, sel: meshSel, ...(slideDirWorld ? { slideDir: slideDirWorld } : {}), ...(extrudeDirWorld ? { extrudeDir: extrudeDirWorld } : {}), ...(softShade ? { soft: softShade } : {}) } : null); }, [model, selection, face, faceSel, mode, softOn, softRadius, loaded, editPart, edit, meshSel, edgeHandle]);  // eslint-disable-line react-hooks/exhaustive-deps
  // the toolbar over the view: the steps of a move and a turn, wires, looking from the front, side or top
  const [tool, setTool] = useState<"move" | "rotate" | "scale" | "none">("move");
  useEffect(() => { view.current?.setTool(tool); }, [tool]);
  const [snapMove, setSnapMove] = useState(0.05), [snapAngle, setSnapAngle] = useState(5), [wire, setWire] = useState(false);
  useEffect(() => { view.current?.setSnap(snapMove, snapAngle); }, [snapMove, snapAngle]);
  useEffect(() => { view.current?.setWireframe(wire); }, [wire]);
  // the tabs of the details panel for one chosen part
  const [partTab, setPartTab] = useState<"part" | "shape" | "position" | "faces">("part");
  useEffect(() => { setEdit(null); setMeshSel([]); }, [chosen]);   // (choosing another part ends the editing)
  useEffect(() => { api.textures().then(setLibrary).catch(() => setLibrary([])); }, []);
  // the pictures of the textures the materials use, fetched once each and handed to the view
  useEffect(() => {
    for (const m of model.materials) {
      const id = m.texture?.id;
      if (!id || asked.current.has(id)) continue;
      asked.current.add(id);
      (parseCgTextureId(id) ? loadMaps(id).then(m => ({ width: m.size, height: m.size, rgba: m.diffuse, normal: m.normal, rough: m.rough, metal: m.metal, ao: m.ao })) : loadDiffuse(id)).then(d => { view.current?.setTexture(id, d); setLoaded(n => n + 1); }).catch(e => { console.error("texture", id, e); asked.current.delete(id); });
    }
  }, [model.materials]);

  const change = commit;
  function step(dir: "undo" | "redo") {
    const h = hist.current;
    if (!h || !(dir === "undo" ? h.canUndo : h.canRedo)) return;
    const next = sanitize(withItemOf(dir === "undo" ? h.undo() : h.redo(), modelRef.current));
    setModel(next); onChange(next); syncHistory();
    setSelection(s => s.filter(id => next.parts.some(p => p.id === id)));
    if (!next.parts.some(p => p.id === pickedRef.current)) setFace(null);
  }
  const stepRef = useRef(step);
  stepRef.current = step;
  // a project file read in (projectFile.mjs): it takes the place of the parts, materials and groups as one step (undo brings the old ones back); the link to the saved item stays
  const replaceRef = useRef((_m: BuilderModel) => {});
  replaceRef.current = (m: BuilderModel) => {
    const next = sanitize(withItemOf(m, modelRef.current));
    commit(next); setSelection([]); setGroupNode(null); setFace(null); setNode("root"); view.current?.frame(next);
  };
  const pickedRef = useRef(chosen);
  pickedRef.current = chosen;
  // Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z, except in a text field (it has the browser's own undo)
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k !== "z" && k !== "y") return;
      const el = e.target as HTMLElement | null, typing = !!el && (el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable || (el.tagName === "INPUT" && !["range", "checkbox", "radio", "color", "button", "submit"].includes((el as HTMLInputElement).type)));
      if (typing) return;
      e.preventDefault();
      stepRef.current(k === "y" || e.shiftKey ? "redo" : "undo");
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);
  const part = model.parts.find(p => p.id === chosen) ?? null;
  // mesh editing
  const startEdit = () => { if (!part) return; if (part.shape !== "mesh") change(toMeshPart(model, part.id)); setEdit({ kind: "face" }); setMeshSel([]); setPartTab("shape"); };
  const stopEdit = () => { setEdit(null); setMeshSel([]); };
  const vertsOfChoice = (p: Part, kind: "vertex" | "edge" | "face", ids: number[]) => kind === "vertex" ? ids : kind === "edge" ? [...new Set(ids.flatMap(edgeEnds))] : [...new Set(p.mesh!.f.filter(f => ids.includes(f.id)).flatMap(f => f.v))];
  const chosenVerts = editPart && edit ? vertsOfChoice(editPart, edit.kind, meshSel) : [];
  const meshOp = (op: Parameters<typeof editMesh>[2], keep = true) => { if (!editPart) return; change(editMesh(model, editPart.id, op)); if (!keep) setMeshSel([]); };
  const setKind = (kind: "vertex" | "edge" | "face") => { setEdit({ kind }); setMeshSel([]); };
  // a loop cut leaves its new edges chosen, so they can be slid at once
  // a bridge between two chosen faces leaves the new faces of the tunnel chosen
  const doBridge = () => {
    if (!editPart) return;
    let made: number[] = [];
    change(editMesh(model, editPart.id, m => { const r = bridgeFaces(m, meshSel, { segments: bridgeSeg }); made = Object.keys(r.made).map(Number); return r; }));
    setMeshSel(made);
  };
  // a cut with a plane across the part's own axis: the faces it goes through are split (the chosen faces only, in the face mode with some chosen), and the new vertices on the cut are chosen
  const doCut = () => {
    if (!editPart) return;
    let verts: number[] = [];
    change(editMesh(model, editPart.id, m => { const r = cutWithPlane(m, cutAxis, cutAt, { faces: edit && edit.kind === "face" && meshSel.length ? meshSel : null }); verts = r.verts; return r; }));
    setEdit({ kind: "vertex" }); setMeshSel(verts);
  };
  /** where the plane goes through the middle: of the chosen vertices on the axis, else of the mesh */
  const cutMiddle = () => {
    if (!editPart) return;
    const v = editPart.mesh!.v, pick = chosenVerts.length ? chosenVerts : Array.from({ length: v.length / 3 }, (_, i) => i);
    const lo = Math.min(...pick.map(i => v[i * 3 + cutAxis])), hi = Math.max(...pick.map(i => v[i * 3 + cutAxis]));
    setCutAt(Math.round((lo + hi) / 2 * 1000) / 1000);
  };
  const doLoopCut = () => {
    if (!editPart) return;
    const loop: number[] = [];
    change(editMesh(model, editPart.id, m => meshSel.reduce((acc, id) => { const r = loopCut(acc.mesh, id, cutCount); loop.push(...r.loop); return { mesh: r.mesh, made: { ...acc.made, ...r.made } }; }, { mesh: m, made: {} as Record<number, number> })));
    setMeshSel(loop);
  };
  const meshAll = () => editPart && edit && setMeshSel(edit.kind === "vertex" ? Array.from({ length: editPart.mesh!.v.length / 3 }, (_, i) => i) : edit.kind === "edge" ? meshEdges(editPart.mesh!).map(e => e.id) : editPart.mesh!.f.map(f => f.id));
  const meshDelete = () => { if (!editPart || !edit || !meshSel.length || edit.kind === "edge") return; const ids = edit.kind === "face" ? meshSel : editPart.mesh!.f.filter(f => f.v.some(v => meshSel.includes(v))).map(f => f.id); meshOp(m => deleteFaces(m, ids), false); };
  const editPick = useRef<(ids: number[], add: boolean) => void>(() => {});
  editPick.current = (ids, add) => setMeshSel(sel => add ? ids.reduce((acc, id) => toggleId(acc, id), sel) : ids);
  const softRef = useRef(0);   // (the radius of the soft selection while it is on, else 0: what the arrows, rings and cubes of the view use)
  softRef.current = softOn ? softRadius : 0;
  const editSlide = useRef<(by: number[]) => void>(() => {});
  editSlide.current = by => {
    const m = modelRef.current, p = m.parts.find(q => q.id === pickedRef.current);
    if (!p || p.shape !== "mesh" || !editRef.current) return;
    const R = turnMatrix(p), local = [0, 1, 2].map(i => R[0][i] * by[0] + R[1][i] * by[1] + R[2][i] * by[2]);   // (the world step turned back into the part's own axes: R transposed)
    const vids = vertsOfChoice(p, editRef.current.kind, meshSelRef.current);
    if (vids.length) commit(editMesh(m, p.id, mesh => softMove(mesh, vids, local, softRef.current)));
  };
  const editSlideLoop = useRef<(by: number) => void>(() => {});
  editSlideLoop.current = by => {
    const m = modelRef.current, p = m.parts.find(q => q.id === pickedRef.current);
    if (p && p.shape === "mesh" && by) commit(editMesh(m, p.id, mesh => slideEdges(mesh, meshSelRef.current, by)));
  };
  // the rings and the cubes of mesh editing work in the world; the mesh is in the frame of the part, so the axis is turned back into it (R transposed)
  const localAxis = (p: Part, world: number[]) => { const R = turnMatrix(p); return [0, 1, 2].map(i => R[0][i] * world[0] + R[1][i] * world[1] + R[2][i] * world[2]); };
  const editTurn = useRef<(axis: "x" | "y" | "z", deg: number) => void>(() => {});
  editTurn.current = (axis, deg) => {
    const m = modelRef.current, p = m.parts.find(q => q.id === pickedRef.current);
    if (!p || p.shape !== "mesh" || !editRef.current || !deg) return;
    const vids = vertsOfChoice(p, editRef.current.kind, meshSelRef.current), w = axis === "x" ? [1, 0, 0] : axis === "y" ? [0, 1, 0] : [0, 0, 1];
    if (vids.length) commit(editMesh(m, p.id, mesh => softRotate(mesh, vids, localAxis(p, w), deg, softRef.current)));
  };
  const editScale = useRef<(axis: "x" | "y" | "z" | "all", k: number) => void>(() => {});
  editScale.current = (axis, k) => {
    const m = modelRef.current, p = m.parts.find(q => q.id === pickedRef.current);
    if (!p || p.shape !== "mesh" || !editRef.current || k === 1) return;
    const vids = vertsOfChoice(p, editRef.current.kind, meshSelRef.current);
    if (!vids.length) return;
    commit(editMesh(m, p.id, mesh => axis === "all" ? softScale(mesh, vids, k, softRef.current) : softScaleAlong(mesh, vids, localAxis(p, axis === "x" ? [1, 0, 0] : axis === "y" ? [0, 1, 0] : [0, 0, 1]), k, softRef.current)));
  };
  const editExtrude = useRef<(by: number) => void>(() => {});
  editExtrude.current = by => {
    const m = modelRef.current, p = m.parts.find(q => q.id === pickedRef.current);
    if (!p || p.shape !== "mesh" || !by || !meshSelRef.current.length) return;
    commit(editMesh(m, p.id, mesh => extrudeFaces(mesh, meshSelRef.current, by)));
  };
  const editRef = useRef(edit); editRef.current = edit;
  const meshSelRef = useRef(meshSel); meshSelRef.current = meshSel;
  // import an .obj as a mesh part (objMesh.mjs): the file's units, a message when it cannot be one
  const objInput = useRef<HTMLInputElement>(null);
  const [objUnits, setObjUnits] = useState(1), [objMsg, setObjMsg] = useState<string | null>(null);
  const importObj = async (file: File) => {
    const r = meshFromObj(await file.text(), { scale: objUnits });
    if ("error" in r && r.error) {
      setObjMsg(r.error === "empty" ? t("The file has no faces (f lines), so there is nothing to import.")
        : r.error === "toomany" ? t("The mesh has {v} vertices and {f} faces, and a mesh part may have at most {mv} vertices and {mf} faces. Simplify it in a modelling program first.", { v: r.vertices, f: r.faces, mv: MAX_MESH_VERTICES, mf: MAX_MESH_FACES })
        : t("The mesh is {size} m across and the most is {max} m. Choose the units of the file (centimetres, millimetres) or scale it down first.", { size: Math.round(r.size), max: 400 }));
      return;
    }
    const next = addPart(model, { shape: "mesh", mesh: r.mesh, name: file.name.replace(/\.obj$/i, ""), x: model.parts.length * 0.6 });
    if (next.parts.length === model.parts.length) { setObjMsg(t("The prop has as many parts as it can hold.")); return; }
    setObjMsg(null); change(next); setChosen(next.parts[next.parts.length - 1]?.id ?? null); setFace(null);
  };
  // a plane: a mesh part of one quad, with mesh editing on and its face chosen (Extrude pulls it into an object)
  const addPlaneAndEdit = () => {
    const next = addPlane(model);
    if (next.parts.length === model.parts.length) return;
    change(next); setChosen(next.parts[next.parts.length - 1].id); setFace(null);
    setEdit({ kind: "face" }); setMeshSel([1]); setPartTab("shape");
  };
  // a curved tower hood: a mesh part (8 sides, 3 m radius, 4 m high) to scale and edit like any mesh
  const addHoodPart = () => {
    const next = addHood(model);
    if (next.parts.length === model.parts.length) return;
    change(next); setChosen(next.parts[next.parts.length - 1].id); setFace(null);
  };
  const add = (shape: Part["shape"]) => {
    if (part && face && faceFrame(part, face)) {   // (a flat face is chosen in the Faces card: the new part stands on it, as the next pipe on the end of a pipe)
      const r = addPartOnFace(model, part.id, face, shape);
      if (r.id !== null) { change(r.model); setChosen(r.id); setFace(null); return; }
    }
    const next = addPart(model, { shape, x: model.parts.length * 0.6 });
    change(next); setChosen(next.parts[next.parts.length - 1]?.id ?? null); setFace(null);
  };
  // a group: what the card for several chosen parts and the keys do
  const many = selection.length > 1;
  const removeChosen = () => { if (!selection.length) return; change(removeParts(model, selection)); setSelection([]); setFace(null); };
  const duplicateGroup = () => { if (!selection.length) return; const r = duplicateParts(model, selection); change(r.model); setSelection(r.ids); setFace(null); };
  const selectAll = () => { setSelection(model.parts.map(p => p.id)); setFace(null); };
  const keysRef = useRef({ rename: () => {}, removeChosen, duplicateGroup, selectAll, editing: false, meshDelete, meshAll, stopEdit, toggleEdit: () => {}, setKind });
  keysRef.current = { rename: () => { if (chosen !== null) setRenaming({ kind: "part", id: chosen }); }, removeChosen, duplicateGroup, selectAll, editing: !!editPart, meshDelete, meshAll, stopEdit, toggleEdit: () => (editPart ? stopEdit() : startEdit()), setKind };
  // Delete, Ctrl+A (all parts), Ctrl+D (duplicate) and Escape (choose none), except in a field
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null, typing = !!el && (el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable || (el.tagName === "INPUT" && !["range", "checkbox", "radio", "color", "button", "submit"].includes((el as HTMLInputElement).type)));
      if (typing) return;
      const k = e.key.toLowerCase(), ctrl = e.ctrlKey || e.metaKey;
      if (k === "f2" && pickedRef.current !== null) { e.preventDefault(); keysRef.current.rename(); return; }
      if (k === "tab" && (keysRef.current.editing || pickedRef.current !== null)) { e.preventDefault(); keysRef.current.toggleEdit(); return; }
      if (keysRef.current.editing) {   // (mesh editing has its own keys: Delete removes the faces, Ctrl+A chooses all, 1 and 2 switch between vertices and faces, Escape ends it)
        if (k === "delete" || k === "backspace") { e.preventDefault(); keysRef.current.meshDelete(); }
        else if (ctrl && k === "a") { e.preventDefault(); keysRef.current.meshAll(); }
        else if (k === "1") keysRef.current.setKind("vertex");
        else if (k === "2") keysRef.current.setKind("edge");
        else if (k === "3") keysRef.current.setKind("face");
        else if (k === "escape") keysRef.current.stopEdit();
        return;
      }
      if (k === "delete" || k === "backspace") { e.preventDefault(); keysRef.current.removeChosen(); }
      else if (ctrl && k === "a") { e.preventDefault(); keysRef.current.selectAll(); }
      else if (ctrl && k === "d") { e.preventDefault(); keysRef.current.duplicateGroup(); }
      else if (k === "escape") setSelection([]);
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);
  // Turn and copy: an axis of the world, a pivot (the middle of the choice, the origin, or the middle of another part: a pipe or tube to go round), the amount to turn, mirror, and copies round the axis
  const [axis, setAxis] = useState<"x" | "y" | "z">("y");
  const [pivotKind, setPivotKind] = useState("centre");
  const [turnBy, setTurnBy] = useState(15);
  const [copies, setCopies] = useState(8);
  const [sweep, setSweep] = useState(360);
  const pivotNow = () => pivotOf(model, selection, pivotKind) as number[];
  const turnGroup = (angle: number) => change(rotateParts(model, selection, { axis, angle, pivot: pivotNow() }));
  const mirrorGroup = (copy: boolean) => { const r = mirrorParts(model, selection, { axis, at: pivotNow()[{ x: 0, y: 1, z: 2 }[axis]], copy }); change(r.model); if (copy) setSelection(r.ids); };
  const revolveGroup = () => { const r = revolveParts(model, selection, { axis, pivot: pivotNow(), count: copies, sweep }); change(r.model); setSelection([...selection, ...r.ids]); };
  const toolsCard = selection.length > 0 && (
    <section className="hx-card" aria-label="Turn and copy">
      <h3 className="hx-card-h">{t("Turn and copy")}</h3>
      <label className="field">{t("Axis")}
        <select value={axis} onChange={e => setAxis(e.target.value as "x" | "y" | "z")}>
          <option value="x">{t("x (red)")}</option><option value="y">{t("y (green, up)")}</option><option value="z">{t("z (blue)")}</option>
        </select>
      </label>
      <label className="field">{t("Around")}
        <select value={pivotKind} onChange={e => setPivotKind(e.target.value)}>
          <option value="centre">{t("The middle of the choice")}</option>
          <option value="origin">{t("The origin (0, 0, 0)")}</option>
          {model.parts.filter(p => !selection.includes(p.id)).map(p => <option key={p.id} value={`part:${p.id}`} translate="no">{p.name}</option>)}
        </select>
      </label>
      <label className="field">{t("Turn by (degrees)")} <input type="number" step={5} min={-360} max={360} value={turnBy} onChange={e => setTurnBy(Number(e.target.value) || 0)} /></label>
      <div className="row">
        <button type="button" onClick={() => turnGroup(-turnBy)}>{t("Turn back")}</button>
        <button type="button" onClick={() => turnGroup(turnBy)}>{t("Turn")}</button>
        <button type="button" onClick={() => turnGroup(90)}>90°</button>
        <button type="button" onClick={() => turnGroup(180)}>180°</button>
      </div>
      <div className="row">
        <button type="button" onClick={() => mirrorGroup(false)} title={t("Flip the choice in the plane across the axis, through the pivot")}>{t("Mirror")}</button>
        <button type="button" onClick={() => mirrorGroup(true)} title={t("A mirrored copy, the originals stay")}>{t("Mirror copy")}</button>
      </div>
      <label className="field">{t("Copies in all (the originals are one)")} <input type="number" step={1} min={2} max={64} value={copies} onChange={e => setCopies(Math.max(2, Math.min(64, Math.round(Number(e.target.value) || 2))))} /></label>
      <label className="field">{t("Over (degrees, 360 is all the way round)")} <input type="number" step={15} min={-360} max={360} value={sweep} onChange={e => setSweep(Math.max(-360, Math.min(360, Number(e.target.value) || 360)))} /></label>
      <div className="row"><button type="button" onClick={revolveGroup}>{t("Revolve copies")}</button></div>
      <p className="hint">{t("Revolve puts copies of the choice round the axis through the pivot (fence posts round a tank, bolts round a pipe). Choose the pipe or tube under Around to go round it. Positive turns are anticlockwise seen from the end of the axis.")}</p>
    </section>
  );
  const set = (patch: Partial<Part>) => part && change(updatePart(model, part.id, patch));
  /** While a slider is dragged the view follows, and nothing is saved until it is let go. */
  const live = (patch: Partial<Part>) => part && setModel(updatePart(modelRef.current, part.id, patch));
  const field = (k: Num) => {
    const [label, step, min, max, hardMin, hardMax, unit] = NUM[k];
    return <RangeField key={`${part?.id}-${k}`} label={label} step={step} min={min} max={max} hardMin={hardMin} hardMax={hardMax} unit={unit}
      value={part?.[k] ?? 0} onLive={v => live({ [k]: v })} onCommit={v => set({ [k]: v })} />;
  };
  // a click in the tree chooses the part; shift adds the range from the last one clicked, ctrl adds or takes out one
  const choosePart = (id: number, e?: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) => {
    setGroupNode(null);
    if (e?.shiftKey && anchor.current !== null) setSelection(rangeIds(anchor.current, id));
    else if (e?.ctrlKey || e?.metaKey) { setSelection(s => toggleId(s, id)); anchor.current = id; }
    else { setChosen(id); anchor.current = id; }
    setFace(null);
  };
  const chooseNode = (n: Node) => { setChosen(null); setFace(null); setNode(n); setGroupNode(null); };
  const chooseGroup = (id: number) => { setGroupNode(id); setSelection(model.parts.filter(p => p.group === id).map(p => p.id)); setFace(null); anchor.current = null; };
  const groupOfNode = groupNode === null ? null : model.groups.find(g => g.id === groupNode) ?? null;
  // "+ Group": a new group, with the chosen parts in it when some are chosen
  const newGroup = () => {
    const r = addGroup(model);
    if (r.id === null) return;
    change(selection.length ? setGroupOf(r.model, selection, r.id) : r.model);
    setGroupNode(r.id); setSelection(selection.length ? selection : []);
  };
  // the right-click menu of a row in the tree (a part or a group): rename, new group, duplicate, delete, hide
  type Menu = { x: number; y: number; part: number } | { x: number; y: number; group: number } | { x: number; y: number; root: true } | { x: number; y: number; material: number };
  const [menu, setMenu] = useState<Menu | null>(null);
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null), key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("pointerdown", close); window.addEventListener("keydown", key); window.addEventListener("blur", close);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("keydown", key); window.removeEventListener("blur", close); };
  }, [menu]);
  const partMenu = (id: number) => (e: React.MouseEvent) => {
    e.preventDefault();
    if (!selection.includes(id)) { setChosen(id); setGroupNode(null); setFace(null); anchor.current = id; }   // (a right click on a part outside the choice chooses it)
    setMenu({ x: e.clientX, y: e.clientY, part: id });
  };
  const groupMenu = (id: number) => (e: React.MouseEvent) => { e.preventDefault(); chooseGroup(id); setMenu({ x: e.clientX, y: e.clientY, group: id }); };
  const rootMenu = (e: React.MouseEvent) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, root: true }); };
  const materialMenu = (id: number) => (e: React.MouseEvent) => { e.preventDefault(); setMaterialId(id); setMenu({ x: e.clientX, y: e.clientY, material: id }); };
  // renaming in place: a double click on a name, F2, or Rename in the menu turns the name in the tree into a text field
  type Renaming = { kind: "part" | "group" | "material"; id: number };
  const [renaming, setRenaming] = useState<Renaming | null>(null);
  const renameOf = (kind: Renaming["kind"], id: number) => ({
    editing: renaming?.kind === kind && renaming.id === id,
    start: () => setRenaming({ kind, id }),
    cancel: () => setRenaming(null),
    commit: (name: string) => {
      setRenaming(null);
      if (!name.trim()) return;
      const m = modelRef.current;
      change(kind === "part" ? updatePart(m, id, { name }) : kind === "group" ? renameGroup(m, id, name) : updateMaterial(m, id, { name }));
    },
  });
  const renameFromMenu = (m: Menu) => { if ("part" in m) setRenaming({ kind: "part", id: m.part }); else if ("group" in m) setRenaming({ kind: "group", id: m.group }); else if ("material" in m) setRenaming({ kind: "material", id: m.material }); };
  const newMaterial = (from?: number) => {
    const src = from === undefined ? undefined : model.materials.find(x => x.id === from), next = addMaterial(model, src ? { ...src, name: `${src.name} copy` } : { name: `Material ${model.materials.length + 1}` });
    if (next.materials.length === model.materials.length) return;
    change(next); setMaterialId(next.materials[next.materials.length - 1].id);
  };
  const duplicateGroupRow = (id: number) => {
    const g = model.groups.find(x => x.id === id), mine = model.parts.filter(p => p.group === id).map(p => p.id);
    if (!g) return;
    const made = addGroup(model, `${g.name} copy`);
    if (made.id === null) return;
    const r = duplicateParts(made.model, mine);
    change(setGroupOf(r.model, r.ids, made.id)); setGroupNode(made.id); setSelection(r.ids);
  };
  const emptyGroup = () => { const r = addGroup(model); if (r.id !== null) { change(r.model); setGroupNode(r.id); setSelection([]); } };
  // the eye: hide or show a part (all the choice when it is in it) or a group
  const partEye = (p: Part) => ({ hidden: isHidden(model, p), onToggle: () => change(setHidden(model, selection.includes(p.id) ? selection : [p.id], !p.hidden)) });
  // dragging parts in the tree: a part that is chosen takes the whole choice with it
  const dragPart = (id: number) => ({
    draggable: true,
    onDragStart: (e: React.DragEvent) => { dragged.current = selection.includes(id) ? selection : [id]; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", dragged.current.join(",")); },
    onDragOver: (e: React.DragEvent) => { if (dragged.current.length) e.preventDefault(); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); dropOn(model.parts.find(p => p.id === id)?.group ?? null); },
  });
  const dropZone = (groupId: number | null) => ({
    onDragOver: (e: React.DragEvent) => { if (dragged.current.length) e.preventDefault(); },
    onDrop: (e: React.DragEvent) => { e.preventDefault(); e.stopPropagation(); dropOn(groupId); },
  });
  const dropOn = (groupId: number | null) => {
    const ids = dragged.current; dragged.current = [];
    if (ids.length) change(setGroupOf(model, ids, groupId));
  };

  const activeMaterial = model.materials.find(m => m.id === materialId) ?? model.materials[0] ?? null;
  const materialsCard = (
      <section className="hx-card" aria-label="Materials">
        <h3 className="hx-card-h" translate="no">{activeMaterial?.name}</h3>
        {model.materials.length === 0 && <p className="hint">A material is a colour you can put on any face. Add one, then choose a face and pick it.</p>}
        <ul className="builder-list">
          {model.materials.filter(m => m.id === activeMaterial?.id).map(m => (
            <li key={m.id} className="builder-material">
              <div className="builder-material-head">
                <input type="color" aria-label="Colour" value={m.color} onChange={e => {
                  // (a building surface is drawn in the row's colour: its texture id says the colour)
                  const s = m.texture && parseSurfaceTextureId(m.texture.id);
                  change(updateMaterial(model, m.id, s ? { color: e.target.value, texture: { ...m.texture!, id: surfaceTextureId(s.kind, e.target.value) } } : { color: e.target.value }));
                }} />
                <input type="text" translate="no" aria-label="Name" maxLength={60} value={m.name} onChange={e => change(updateMaterial(model, m.id, { name: e.target.value }))} />
                <button type="button" className="danger" aria-label="Delete this material" onClick={() => change(removeMaterial(model, m.id))}>×</button>
              </div>
              <MaterialPreview row={m} />
              <label className="field">Texture
                <select value={m.texture ? (parseSurfaceTextureId(m.texture.id) ? "surface:" + parseSurfaceTextureId(m.texture.id)!.kind : m.texture.id) : ""} onChange={e => {
                  const v = e.target.value, fit = m.texture?.fit ?? false, tx = library.find(x => x.id === v), cg = parseCgTextureId(v);
                  if (cg) { change(updateMaterial(model, m.id, { texture: { id: v, meters: cg.meters, fit }, metalness: cg.metalMap ? 1 : cg.metalness })); return; }   // (a realistic material comes with the metal it has; with a metalness map the map says where, so the row starts at full)
                  const wk = v.startsWith("surface:") ? WEATHER_TEXTURES.find(w => w.kind === v.slice(8)) : undefined;
                  if (wk) { change(updateMaterial(model, m.id, { color: wk.color, texture: { id: surfaceTextureId(wk.kind, wk.color), meters: 1, fit: true } })); return; }   // (a weathering has its own colour, and its picture goes once over the face)
                  const texture = v.startsWith("surface:") ? { id: surfaceTextureId(v.slice(8), m.color), meters: surfaceTextureMeters(v.slice(8)), fit } : tx ? { id: tx.id, meters: tx.meters, fit } : null;
                  change(updateMaterial(model, m.id, { texture }));
                }}>
                  <option value="">Colour only</option>
                  {m.texture && !parseSurfaceTextureId(m.texture.id) && !parseCgTextureId(m.texture.id) && !library.some(x => x.id === m.texture!.id) && <option value={m.texture.id}>{"A texture that is gone"}</option>}
                  <optgroup label={t("Realistic materials")}>
                    {CG_MATERIALS.map(c => <option key={c.asset} value={cgTextureId(c.asset)}>{t(c.label)}</option>)}
                  </optgroup>
                  <optgroup label={t("With holes (the game cuts them out)")}>
                    {CUTOUT_TEXTURES.map(c => <option key={c.kind} value={"surface:" + c.kind}>{t(c.label)}</option>)}
                  </optgroup>
                  <optgroup label={t("Weathering (on a thin part in front of a face)")}>
                    {WEATHER_TEXTURES.map(c => <option key={c.kind} value={"surface:" + c.kind}>{t(c.label)}</option>)}
                  </optgroup>
                  <optgroup label={t("Surfaces of the buildings")}>
                    {SURFACE_TEXTURES.map(s => <option key={s.kind} value={"surface:" + s.kind}>{t(s.label)}</option>)}
                  </optgroup>
                  {library.length > 0 && <optgroup label={t("My textures")}>{library.map(tx => <option key={tx.id} value={tx.id}>{tx.name}</option>)}</optgroup>}
                </select>
              </label>
              {m.texture && parseSurfaceTextureId(m.texture.id) && <p className="hint">The colour above is the colour of this surface.</p>}
              {m.texture && parseCgTextureId(m.texture.id) && <p className="hint">{t("A photographed material (ambientCG, CC0): its picture, bumps and shine come from the material's own maps, so the shine above is not used.")}</p>}
              {m.texture && parseCgTextureId(m.texture.id) && <label className="check"><input type="checkbox" checked={m.tint} onChange={e => change(updateMaterial(model, m.id, { tint: e.target.checked }))} /> {t("Tint with the colour above")}</label>}
              {m.texture && parseCgTextureId(m.texture.id) && <RangeField key={`${m.id}-rough`} label="Roughness (1 as the material, 0 smooth, 2 rough)" unit="" step={0.05} min={0} max={2} value={m.roughness} onCommit={v => change(updateMaterial(model, m.id, { roughness: v }))} />}
              {!(m.texture && parseCgTextureId(m.texture.id)) && <RangeField key={`${m.id}-smooth`} label="Shine (0 matt, 1 glossy)" unit="" step={0.05} min={0} max={1} value={m.smoothness} onCommit={v => change(updateMaterial(model, m.id, { smoothness: v }))} />}
              {m.texture && parseCgTextureId(m.texture.id)?.aoMap && <RangeField key={`${m.id}-ao`} label={t("Occlusion (0 none, 1 as the material's map: shade in cracks and joints)")} unit="" step={0.05} min={0} max={1} value={m.occlusion} onCommit={v => change(updateMaterial(model, m.id, { occlusion: v }))} />}
              <RangeField key={`${m.id}-dirt`} label={t("Dirt up to (m, 0 none)")} unit=" m" step={0.1} min={0} max={3} hardMin={0} hardMax={10} value={m.dirt} onCommit={v => change(updateMaterial(model, m.id, { dirt: v }))} />
              <RangeField key={`${m.id}-moss`} label={t("Moss up to (m, 0 none)")} unit=" m" step={0.1} min={0} max={3} hardMin={0} hardMax={10} value={m.moss} onCommit={v => change(updateMaterial(model, m.id, { moss: v }))} />
              <RangeField key={`${m.id}-rust`} label={t("Rust up to (m, 0 none)")} unit=" m" step={0.1} min={0} max={3} hardMin={0} hardMax={10} value={m.rust} onCommit={v => change(updateMaterial(model, m.id, { rust: v }))} />
              {weatherPlan?.shared && m.rust > 0 && <p className="hint" role="alert">{t("Dirt, moss and rust are all on this prop, and the game's shader has two layers for them: the dirt looks like rust here.")}</p>}
              {(m.dirt > 0 || m.moss > 0 || m.rust > 0) && <p className="hint">{t("The game puts its own dirt and moss on the faces of this material, thick at the foot and thinning out upwards. The view shows about how it looks.")}</p>}
              <RangeField key={`${m.id}-metal`} label={m.texture && parseCgTextureId(m.texture.id)?.metalMap ? t("Metal (0 none, 1 as the metal map of the material)") : t("Metal (0 none, 1 bare metal)")} unit="" step={0.05} min={0} max={1} value={m.metalness} onCommit={v => change(updateMaterial(model, m.id, { metalness: v }))} />
              {m.texture && <label className="check"><input type="checkbox" checked={m.texture.fit} onChange={e => change(updateMaterial(model, m.id, { texture: { id: m.texture!.id, meters: m.texture!.meters, fit: e.target.checked } }))} /> Fit to face (the picture once over the whole face)</label>}
              {m.texture && !m.texture.fit && <RangeField key={`${m.id}-meters`} label="Size of one repeat, in metres" step={0.05} min={0.05} max={10} value={m.texture.meters} onCommit={v => change(updateMaterial(model, m.id, { texture: { id: m.texture!.id, meters: v, fit: false } }))} />}
            </li>
          ))}
        </ul>
      </section>
  );
  return (
    <div className="modedit" ref={bench} style={panels.style}>
      <div id="rz1" {...panels.handle("panel", t("Resize the left panel"))} />
      <div id="rz2" {...panels.handle("details", t("Resize the details panel"))} />
      <aside className="hx-panel modedit-tree" aria-label={t("Parts")}>
        <div className="starttabs sub" role="tablist" aria-label={t("Left panel")}>
          <button type="button" role="tab" className={"starttab" + (side === "parts" ? " on" : "")} aria-selected={side === "parts"} onClick={() => setSide("parts")}>{t("Parts")} <small>{model.parts.length}</small></button>
          <button type="button" role="tab" className={"starttab" + (side === "materials" ? " on" : "")} aria-selected={side === "materials"} onClick={() => setSide("materials")}>{t("Materials")} <small>{model.materials.length}</small></button>
        </div>
        {side === "materials" ? (
          <>
            <div className="mtree-menu">
              <button type="button" disabled={model.materials.length >= MAX_MATERIALS} onClick={() => newMaterial()}>+ Material</button>
            </div>
            <ul className="tree" role="tree">
              {model.materials.map(m => (
                <TreeRow key={m.id} depth={0} label={m.name} on={activeMaterial?.id === m.id} onChoose={() => setMaterialId(m.id)} onMenu={materialMenu(m.id)} rename={renameOf("material", m.id)}
                  lead={<span className="swatch" style={{ background: m.color }} aria-hidden="true" />} />
              ))}
            </ul>
          </>
        ) : <>
        <div className="mtree-menu">
          <button type="button" onClick={() => add("box")}>+ Box</button>
          <button type="button" onClick={() => add("cylinder")}>+ Cylinder</button>
          <button type="button" onClick={() => add("cone")}>+ Cone</button>
          <button type="button" onClick={() => add("sphere")}>+ Ball</button>
          <button type="button" onClick={() => add("pipe")}>+ Pipe</button>
          <button type="button" onClick={() => add("bend")}>+ Bent pipe</button>
          <button type="button" title={t("A flat square to pull an object out of: its face is chosen in mesh editing, so Extrude (or the cyan arrow) makes it a box, a roof, a bench")} onClick={addPlaneAndEdit}>+ Plane</button>
          <button type="button" title={t("A curved (ogee) hood for a tower: an eight-sided mesh, 3 m wide at the eaves and 4 m high. Scale it to the tower, or edit it like any mesh")} onClick={addHoodPart}>+ {t("Tower hood")}</button>
          <button type="button" onClick={newGroup} title={t("A group is a folder with a name: chosen parts go into it, and drag parts onto it in the tree")}>{t("+ Group")}</button>
          <button type="button" onClick={() => objInput.current?.click()} title={t("Make a mesh part of an .obj file (vertices and faces, materials, uvs and normals are not read). Then edit it like any mesh")}>{t("Import OBJ")}</button>
          <select aria-label={t("Units of the .obj file")} value={objUnits} onChange={e => setObjUnits(Number(e.target.value))}>
            <option value={1}>{t("Metres")}</option><option value={0.01}>{t("Centimetres")}</option><option value={0.001}>{t("Millimetres")}</option>
          </select>
          <input ref={objInput} type="file" accept=".obj,text/plain" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importObj(f); }} />
        </div>
        {objMsg && <p className="hint" role="alert">{objMsg}</p>}
        <ul className="tree" role="tree">
          <TreeRow depth={0} label={t("The prop")} strong dnd={dropZone(null)} onMenu={rootMenu} on={selection.length === 0 && node === "root" && groupNode === null} onChoose={() => chooseNode("root")} folded={closed} onFold={() => setClosed(c => !c)} />
          {!closed && <>
            {model.groups.map(g => {
              const mine = model.parts.filter(p => p.group === g.id), open = !folded.includes(g.id);
              return (
                <Fragment key={`g${g.id}`}>
                  <TreeRow depth={1} label={g.name} hint={String(mine.length)} strong on={groupNode === g.id} onChoose={() => chooseGroup(g.id)} folded={!open}
                    onFold={() => setFolded(f => open ? [...f, g.id] : f.filter(x => x !== g.id))} dnd={dropZone(g.id)} onMenu={groupMenu(g.id)} rename={renameOf("group", g.id)}
                    eye={{ hidden: !!g.hidden, onToggle: () => change(setGroupHidden(model, g.id, !g.hidden)) }} />
                  {open && mine.map(p => (
                    <TreeRow key={p.id} depth={2} label={p.name} on={selection.includes(p.id)} onChoose={e => choosePart(p.id, e)} dnd={dragPart(p.id)} onMenu={partMenu(p.id)} eye={partEye(p)} rename={renameOf("part", p.id)}
                      lead={<span className="swatch" style={{ background: p.color }} aria-hidden="true" />} />
                  ))}
                </Fragment>
              );
            })}
            {model.parts.filter(p => !model.groups.some(g => g.id === p.group)).map(p => (
              <TreeRow key={p.id} depth={1} label={p.name} on={selection.includes(p.id)} onChoose={e => choosePart(p.id, e)} dnd={dragPart(p.id)} onMenu={partMenu(p.id)} eye={partEye(p)} rename={renameOf("part", p.id)}
                lead={<span className="swatch" style={{ background: p.color }} aria-hidden="true" />} />
            ))}
          </>}
        </ul>
        {menu && (
          <div className="hx-ctx" role="menu" style={{ left: menu.x, top: menu.y }} onPointerDown={e => e.stopPropagation()}>
            {(() => {
              const item = (label: string, run: () => void, danger = false) => <button type="button" role="menuitem" className={danger ? "danger" : undefined} onClick={() => { setMenu(null); run(); }}>{label}</button>;
              if ("root" in menu) {
                const make = (label: string, shape: Part["shape"]) => item(label, () => add(shape));
                return <>
                  {item(t("New group"), emptyGroup)}
                  <hr />
                  {make(t("New box"), "box")}{make(t("New cylinder"), "cylinder")}{make(t("New cone"), "cone")}{make(t("New ball"), "sphere")}{make(t("New pipe"), "pipe")}{make(t("New bent pipe"), "bend")}
                </>;
              }
              if ("material" in menu) {
                const id = menu.material;
                return <>
                  {item(t("Rename"), () => renameFromMenu(menu))}
                  {item(t("Duplicate"), () => newMaterial(id))}
                  <hr />
                  {item(t("Delete"), () => change(removeMaterial(model, id)), true)}
                </>;
              }
              if ("part" in menu) {
                const p = model.parts.find(q => q.id === menu.part), hide = !!p && !isHidden(model, p);
                return <>
                  {item(t("Rename"), () => renameFromMenu(menu))}
                  {item(selection.length > 1 ? t("New group from the choice") : t("New group"), newGroup)}
                  {item(t("Duplicate"), duplicateGroup)}
                  {item(hide ? t("Hide") : t("Show"), () => change(setHidden(model, selection, hide)))}
                  <hr />
                  {item(t("Delete"), removeChosen, true)}
                </>;
              }
              const g = model.groups.find(x => x.id === menu.group);
              return <>
                {item(t("Rename"), () => renameFromMenu(menu))}
                {item(t("New group"), emptyGroup)}
                {item(t("Duplicate"), () => duplicateGroupRow(menu.group))}
                {item(g?.hidden ? t("Show") : t("Hide"), () => change(setGroupHidden(model, menu.group, !g?.hidden)))}
                {item(t("Ungroup"), () => { change(removeGroup(model, menu.group)); setGroupNode(null); setSelection([]); })}
                <hr />
                {item(t("Delete group and parts"), () => { change(removeGroup(model, menu.group, { withParts: true })); setGroupNode(null); setSelection([]); }, true)}
              </>;
            })()}
          </div>
        )}
        {model.parts.length === 0 && <p className="hint">Add a box or a cylinder to start. Drag in the view to turn (the right mouse button turns it anywhere, the middle button slides it), scroll to zoom, click a part to choose it and drag it to move it (shift: up and down). Shift or ctrl adds parts to the choice, and a rectangle dragged over empty space with shift or ctrl held takes in the parts it covers.</p>}
        <p className="hint axes"><b style={{ color: "#d33" }}>x</b> red, <b style={{ color: "#2a2" }}>y</b> green (up), <b style={{ color: "#33d" }}>z</b> blue.</p>
        </>}
      </aside>

      <aside className="hx-details modedit-props" aria-label={t("Properties")}>
        {side === "materials" ? (activeMaterial ? materialsCard : <p className="hint">A material is a colour you can put on any face. Add one, then choose a face and pick it.</p>) : groupOfNode ? (
          <>
            <section className="hx-card" aria-label="Group">
              <h3 className="hx-card-h" translate="no">{groupOfNode.name}</h3>
              <label className="field">{t("Name")} <input type="text" translate="no" maxLength={60} value={groupOfNode.name} onChange={e => change(renameGroup(model, groupOfNode.id, e.target.value))} /></label>
              <p className="hint">{t("The parts of a group are one folder in the exported file, named like the group. Drag parts onto it in the tree, or choose a group for a part in its card. Turning and copying below work on all its parts.")}</p>
              <div className="row">
                <button type="button" onClick={() => { change(removeGroup(model, groupOfNode.id)); setGroupNode(null); setSelection([]); }}>{t("Ungroup")}</button>
                <button type="button" className="danger" onClick={() => { change(removeGroup(model, groupOfNode.id, { withParts: true })); setGroupNode(null); setSelection([]); }}>{t("Delete group and parts")}</button>
              </div>
            </section>
            {toolsCard}
          </>
        ) : many ? (
          <>
          <section className="hx-card" aria-label="Chosen parts">
            <h3 className="hx-card-h">{t("Chosen parts: {n}", { n: selection.length })}</h3>
            <label className="field">Colour <input type="color" value={model.parts.find(p => p.id === selection[0])?.color ?? "#999999"} onChange={e => change(updateParts(model, selection, { color: e.target.value }))} /></label>
            {model.groups.length > 0 && (
              <label className="field">{t("Group")}
                <select value={selection.every(id => model.parts.find(p => p.id === id)?.group === model.parts.find(q => q.id === selection[0])?.group) ? (model.parts.find(q => q.id === selection[0])?.group ?? "") : ""} onChange={e => change(setGroupOf(model, selection, e.target.value === "" ? null : Number(e.target.value)))}>
                  <option value="">{t("None")}</option>
                  {model.groups.map(g => <option key={g.id} value={g.id} translate="no">{g.name}</option>)}
                </select>
              </label>
            )}
            <label className="check"><input type="checkbox" checked={selection.every(id => model.parts.find(p => p.id === id)?.collision)} onChange={e => change(updateParts(model, selection, { collision: e.target.checked }))} /> Solid (players and vehicles cannot pass through)</label>
            <p className="hint">{t("Drag one of them in the view to move them all together. Ctrl+A chooses all, Ctrl+D duplicates, Delete removes, Escape chooses none.")}</p>
            <div className="row">
              <button type="button" onClick={() => change(groundParts(model, selection))} title="Move each part up or down so its lowest point is on the ground">Put on the ground</button>
              <button type="button" onClick={duplicateGroup}>Duplicate</button>
              <button type="button" className="danger" onClick={removeChosen}>Delete</button>
            </div>
          </section>
          {toolsCard}
          </>
        ) : part ? (
          <>
            <div className="starttabs sub" role="tablist" aria-label={t("Part settings")}>
              {([["part", t("Part")], ["shape", t("Shape")], ["position", t("Position")], ["faces", `${t("Faces")}`]] as const).map(([k, label]) => (
                <button type="button" role="tab" key={k} className={"starttab" + (partTab === k ? " on" : "")} aria-selected={partTab === k} onClick={() => setPartTab(k)}>{label}{k === "faces" && <small> {partFaces(part).length}</small>}</button>
              ))}
            </div>
            {partTab === "part" && <>
            <section className="hx-card" aria-label="Chosen part">
              <h3 className="hx-card-h" translate="no">{part.name}</h3>
              <label className="field">Name <input type="text" translate="no" maxLength={60} value={part.name} onChange={e => set({ name: e.target.value })} /></label>
              {model.groups.length > 0 && (
                <label className="field">{t("Group")}
                  <select value={part.group ?? ""} onChange={e => change(setGroupOf(model, selection, e.target.value === "" ? null : Number(e.target.value)))}>
                    <option value="">{t("None")}</option>
                    {model.groups.map(g => <option key={g.id} value={g.id} translate="no">{g.name}</option>)}
                  </select>
                </label>
              )}
              <label className="field">Colour <input type="color" value={part.color} onChange={e => set({ color: e.target.value })} /></label>
              <label className="check"><input type="checkbox" checked={part.collision} onChange={e => set({ collision: e.target.checked })} /> Solid (players and vehicles cannot pass through)</label>
              <div className="row">
                <button type="button" aria-pressed={!!editPart} title={t("Change the part's own vertices and faces: extrude, inset, subdivide, move. A part that is not a mesh is made one (undo brings it back). Tab")} onClick={() => (editPart ? stopEdit() : startEdit())}>{editPart ? t("Done editing") : t("Edit mesh")}</button>
                <button type="button" onClick={() => { const n = duplicatePart(model, part.id); change(n); setChosen(n.parts[n.parts.length - 1].id); setFace(null); }}>Duplicate</button>
                <button type="button" className="danger" onClick={() => { change(removePart(model, part.id)); setChosen(null); setFace(null); }}>Delete</button>
              </div>
            </section>
            </>}
            {partTab === "shape" && <>
            {editPart && edit && (
              <section className="hx-card" aria-label="Mesh">
                <h3 className="hx-card-h">{t("Edit mesh")}</h3>
                <div className="seg" role="group" aria-label={t("What a click chooses")}>
                  <button type="button" aria-pressed={edit.kind === "vertex"} onClick={() => setKind("vertex")}>{t("Vertices")}</button>
                  <button type="button" aria-pressed={edit.kind === "edge"} onClick={() => setKind("edge")}>{t("Edges")}</button>
                  <button type="button" aria-pressed={edit.kind === "face"} onClick={() => setKind("face")}>{t("Faces")}</button>
                </div>
                <details className="mgroup" open>
                <summary>{t("Selection")}</summary>
                <p className="hint">{t("Chosen: {n}. Click to choose, shift or ctrl adds, shift or ctrl and a rectangle takes several, drag an arrow to move the choice.", { n: meshSel.length })}</p>
                <div className="row">
                  <button type="button" onClick={meshAll}>{t("Choose all")}</button>
                  <button type="button" disabled={!meshSel.length} onClick={() => setMeshSel([])}>{t("Choose none")}</button>
                </div>
                <div className="meshop">
                  <label className="check" title={t("Move, turn and scale take the vertices near the chosen ones along, less and less the farther away they are. The vertices it reaches are shaded")}><input type="checkbox" checked={softOn} onChange={e => setSoftOn(e.target.checked)} /> {t("Soft selection")}</label>
                  <label className="field">{t("Radius (m)")} <input type="number" step={0.1} min={0.05} max={20} value={softRadius} disabled={!softOn} onChange={e => setSoftRadius(Math.max(0.05, Math.min(20, Number(e.target.value) || 0.5)))} /></label>
                </div>
                </details>
                <details className="mgroup" open>
                <summary>{edit.kind === "edge" ? t("Edge tools") : edit.kind === "face" ? t("Face tools") : t("Vertex tools")}</summary>
                {edit.kind === "edge" ? (
                  <>
                    <div className="seg" role="group" aria-label={t("Handle for chosen edges")}>
                      <button type="button" aria-pressed={edgeHandle === "slide"} title={t("One arrow that slides a loop of edges (after a loop cut) along the faces")} onClick={() => setEdgeHandle("slide")}>{t("Slide a loop")}</button>
                      <button type="button" aria-pressed={edgeHandle === "axes"} title={t("The three arrows of the axes")} onClick={() => setEdgeHandle("axes")}>{t("Move on axes")}</button>
                    </div>
                    <div className="row"><button type="button" disabled={!meshSel.length} title={t("Take the chosen edges away: the two faces on each side of one become a face. A point left on a straight edge goes too")} onClick={() => meshOp(m => dissolveEdges(m, meshSel), false)}>{t("Dissolve edges")}</button></div>
                    <div className="meshop">
                    <label className="field">{t("Bevel width (m)")} <input type="number" step={0.01} min={0} value={bevelBy} onChange={e => setBevelBy(Math.max(0, Number(e.target.value) || 0))} /></label>
                    <label className="field" title={t("One segment is flat, more are round")}>{t("Segments")} <input type="number" step={1} min={1} max={16} value={bevelSeg} onChange={e => setBevelSeg(Math.max(1, Math.min(16, Math.round(Number(e.target.value) || 1))))} /></label>
                    <button type="button" disabled={!meshSel.length} onClick={() => meshOp(m => bevelEdges(m, meshSel, bevelBy, bevelSeg), false)}>{t("Bevel")}</button>
                    </div>
                    <div className="meshop"><label className="field">{t("Loop cuts")} <input type="number" step={1} min={1} max={16} value={cutCount} onChange={e => setCutCount(Math.max(1, Math.min(16, Math.round(Number(e.target.value) || 1))))} /></label><button type="button" disabled={!meshSel.length} onClick={doLoopCut}>{t("Loop cut")}</button></div>
                    <div className="meshop">
                    <label className="field">{t("Slide by (m)")} <input type="number" step={0.01} min={0} value={slideBy} onChange={e => setSlideBy(Math.max(0, Number(e.target.value) || 0))} /></label>
                      <button type="button" disabled={!meshSel.length} title={t("Slide the chosen edges along the edges across them. A loop cut leaves its new edges chosen")} onClick={() => meshOp(m => slideEdges(m, meshSel, -slideBy))}>{t("Slide back")}</button>
                      <button type="button" disabled={!meshSel.length} title={t("Slide the chosen edges along the edges across them. A loop cut leaves its new edges chosen")} onClick={() => meshOp(m => slideEdges(m, meshSel, slideBy))}>{t("Slide on")}</button>
                    </div>
                  </>
                ) : edit.kind === "face" ? (
                  <>
                    <div className="meshop"><label className="field">{t("Extrude by (m)")} <input type="number" step={0.05} value={extrudeBy} onChange={e => setExtrudeBy(Number(e.target.value) || 0)} /></label><button type="button" disabled={!meshSel.length} onClick={() => meshOp(m => extrudeFaces(m, meshSel, extrudeBy))}>{t("Extrude")}</button></div>
                    <p className="hint">{t("With faces chosen, the cyan arrow pulls them out: drag it (the move step snaps it).")}</p>
                    <div className="meshop"><label className="field">{t("Inset by (m)")} <input type="number" step={0.05} min={0} value={insetBy} onChange={e => setInsetBy(Math.max(0, Number(e.target.value) || 0))} /></label><button type="button" disabled={!meshSel.length} onClick={() => meshOp(m => insetFaces(m, meshSel, insetBy))}>{t("Inset")}</button></div>
                    <div className="row">
                      <button type="button" disabled={!meshSel.length} onClick={() => meshOp(m => subdivideFaces(m, meshSel))}>{t("Subdivide")}</button>
                      <button type="button" disabled={!meshSel.length} onClick={() => meshOp(m => flipFaces(m, meshSel))}>{t("Flip")}</button>
                      <button type="button" disabled={meshSel.length < 2} title={t("Make the chosen faces that touch one face each, by taking away the edges between them")} onClick={() => meshOp(m => mergeFaces(m, meshSel), false)}>{t("Merge faces")}</button>
                    </div>
                    <div className="meshop">
                      <label className="field" title={t("How many steps the tunnel has between the two faces")}>{t("Segments")} <input type="number" step={1} min={1} max={16} value={bridgeSeg} onChange={e => setBridgeSeg(Math.max(1, Math.min(16, Math.round(Number(e.target.value) || 1))))} /></label>
                      <button type="button" disabled={meshSel.length !== 2} title={t("Take away the two chosen faces and join where they were with a tunnel: two faces with the same number of corners")} onClick={doBridge}>{t("Bridge")}</button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="row"><button type="button" disabled={meshSel.length < 3} title={t("A face with the chosen vertices as its corners (3 or more)")} onClick={() => meshOp(m => faceFromVertices(m, meshSel))}>{t("Make face")}</button></div>
                    <div className="meshop"><label className="field">{t("Weld closer than (m)")} <input type="number" step={0.005} min={0} value={mergeBy} onChange={e => setMergeBy(Math.max(0, Number(e.target.value) || 0))} /></label><button type="button" onClick={() => meshOp(m => mergeVertices(m, mergeBy), false)}>{t("Weld vertices")}</button></div>
                    <div className="meshop"><label className="field">{t("Bevel width (m)")} <input type="number" step={0.01} min={0} value={bevelBy} onChange={e => setBevelBy(Math.max(0, Number(e.target.value) || 0))} /></label><button type="button" disabled={!meshSel.length} onClick={() => meshOp(m => bevelVertices(m, meshSel, bevelBy), false)}>{t("Bevel vertices")}</button></div>
                  </>
                )}
                </details>
                <details className="mgroup" open>
                <summary>{t("Transform")}</summary>
                <div className="meshop">
                  <label className="field">{t("Scale by")} <input type="number" step={0.1} min={0.01} value={scaleBy} onChange={e => setScaleBy(Math.max(0.01, Number(e.target.value) || 1))} /></label>
                  <select aria-label={t("Axes to scale")} value={scaleAxes} onChange={e => setScaleAxes(e.target.value as "all" | "x" | "y" | "z")}>
                    <option value="all">{t("All axes")}</option><option value="x">x</option><option value="y">y</option><option value="z">z</option>
                  </select>
                  <button type="button" disabled={!chosenVerts.length} title={t("Scale what is chosen about its own middle")} onClick={() => meshOp(m => softScale(m, chosenVerts, scaleAxes === "all" ? scaleBy : [scaleAxes === "x" ? scaleBy : 1, scaleAxes === "y" ? scaleBy : 1, scaleAxes === "z" ? scaleBy : 1], softRef.current))}>{t("Scale")}</button>
                </div>
                <div className="meshop">
                  <label className="field">{t("Turn by (degrees)")} <input type="number" step={5} value={vertTurn} onChange={e => setVertTurn(Number(e.target.value) || 0)} /></label>
                  <select aria-label={t("Axis to turn about")} value={turnAxis} onChange={e => setTurnAxis(Number(e.target.value) as 0 | 1 | 2)}>
                    <option value={0}>x</option><option value={1}>y</option><option value={2}>z</option>
                  </select>
                  <button type="button" disabled={!chosenVerts.length} title={t("Turn what is chosen about its own middle, on one of the axes of the part")} onClick={() => meshOp(m => softRotate(m, chosenVerts, turnAxis, vertTurn, softRef.current))}>{t("Turn")}</button>
                </div>
                <div className="meshop">
                  <select aria-label={t("Mirror across")} value={`${mirrorAxis}${mirrorSide}`} onChange={e => { setMirrorAxis(Number(e.target.value[0]) as 0 | 1 | 2); setMirrorSide(e.target.value.slice(1) === "-1" ? -1 : 1); }}>
                    {([0, 1, 2] as const).flatMap(a => ([1, -1] as const).map(sd => <option key={`${a}${sd}`} value={`${a}${sd}`}>{(sd === 1 ? "+" : "-") + "xyz"[a]}</option>))}
                  </select>
                  <button type="button" title={t("Copy the mesh mirrored across its outermost side on that axis, joined to it (a wall on that side is dropped). Model one half, then mirror it")} onClick={() => meshOp(m => mirrorMesh(m, mirrorAxis, mirrorSide), false)}>{t("Mirror")}</button>
                </div>
                </details>
                <details className="mgroup" open>
                <summary>{t("Whole mesh")}</summary>
                <div className="row">
                  <button type="button" title={t("Close an open hole with a face (only the holes the chosen vertices are on, or all of them when nothing is chosen)")} onClick={() => meshOp(m => fillHoles(m, chosenVerts.length ? chosenVerts : null))}>{t("Fill hole")}</button>
                  <button type="button" title={t("Make the faces agree and face out, each separate piece for itself: in the face mode the pieces the chosen faces are in, else the whole mesh. Use it when a face looks dark or inside out, after an import or a mirror")} onClick={() => meshOp(m => recalcNormals(m, edit.kind === "face" && meshSel.length ? meshSel : null))}>{t("Recalculate normals")}</button>
                </div>
                <div className="meshop">
                  <select aria-label={t("Axis to cut across")} value={cutAxis} onChange={e => setCutAxis(Number(e.target.value) as 0 | 1 | 2)}>
                    <option value={0}>x</option><option value={1}>y</option><option value={2}>z</option>
                  </select>
                  <label className="field">{t("At (m)")} <input type="number" step={0.05} value={cutAt} onChange={e => setCutAt(Number(e.target.value) || 0)} /></label>
                  <button type="button" title={t("Put the plane through the middle of the chosen vertices (or of the mesh) on that axis")} onClick={cutMiddle}>{t("Middle")}</button>
                  <button type="button" title={t("Cut the faces the plane goes through in two along it, like a knife (the chosen faces only in the face mode, else all). The new vertices on the cut are chosen")} onClick={doCut}>{t("Cut with a plane")}</button>
                </div>
                <div className="meshop">
                  <label className="field" title={t("How many of the faces are kept")}>{t("Keep (%)")} <input type="number" step={5} min={5} max={95} value={simplifyKeep} onChange={e => setSimplifyKeep(Math.max(5, Math.min(95, Math.round(Number(e.target.value) || 50))))} /></label>
                  <button type="button" title={t("Fewer faces with as little change of shape as can be: every face becomes a triangle and the edges that change the shape least are collapsed. A border stays where it is. For a heavy mesh, or for the game")} onClick={() => meshOp(m => simplifyMesh(m, { ratio: simplifyKeep / 100 }), false)}>{t("Simplify")}</button>
                </div>
                </details>
                {edit.kind !== "edge" && <div className="row"><button type="button" className="danger" disabled={!meshSel.length} onClick={meshDelete}>{edit.kind === "face" ? t("Delete faces") : t("Delete the faces of the vertices")}</button></div>}
                <details className="mgroup"><summary>{t("Keys")}</summary>
                <p className="hint">{t("Keys: Tab ends editing, 1 vertices, 2 edges, 3 faces, Ctrl+A chooses all, Delete removes the faces, Escape ends editing. The mesh changes when you let go of the arrow.")}</p></details>
              </section>
            )}
            {part.shape === "mesh" && !editPart && (
              <section className="hx-card" aria-label="Mesh">
                <h3 className="hx-card-h">{t("Mesh")}</h3>
                <p className="hint">{t("Vertices: {v}, faces: {f}", { v: part.mesh!.v.length / 3, f: part.mesh!.f.length })}</p>
                <div className="row"><button type="button" onClick={startEdit}>{t("Edit mesh")}</button>
                  {part.from && <button type="button" title={t("Drops the mesh edits")} onClick={() => change(shapeBack(model, part.id))}>{t("Back to {shape}", { shape: t(part.from.shape) })}</button>}</div>
              </section>
            )}
            {part.shape !== "mesh" && <section className="hx-card" aria-label="Size">
              <h3 className="hx-card-h">{t("Size")}</h3>
              {(part.shape === "sphere" ? (["r", "seg"] as const) : part.shape === "pipe" ? (["r", "t", "h", "seg"] as const) : part.shape === "bend" ? (["r", "t", "bendR", "bendA", "seg"] as const)
                : part.shape === "cylinder" || part.shape === "cone" ? (["r", "h", "seg"] as const) : (["w", "h", "d"] as const)).map(field)}
            </section>}
            </>}
            {partTab === "position" && <>
            <section className="hx-card" aria-label="Position">
              <h3 className="hx-card-h">{t("Position")}</h3>
              {(["x", "y", "z", "rotX", "rotY", "rotZ"] as const).map(field)}
              <div className="row">
                <button type="button" onClick={() => change(groundPart(model, part.id))} title="Move the part up or down so its lowest point is on the ground">Put on the ground</button>
              </div>
            </section>
            {toolsCard}
            </>}
            {partTab === "faces" && <>
            <section className="hx-card" aria-label="Faces">
              <h3 className="hx-card-h">{t("Faces")}</h3>
              <p className="hint">Switch the view to Material, then click a face in it, or pick it here, to give it a material.</p>
              <div className="seg wrap">
                {partFaces(part).map(f => (
                  <button type="button" key={f.id} aria-pressed={faceSel.includes(f.id)} onClick={e => { setMode("material"); const add = e.shiftKey || e.ctrlKey || e.metaKey; setFaceSel(s => add ? (s.includes(f.id) ? s.filter(x => x !== f.id) : [...s, f.id]) : (s.length === 1 && s[0] === f.id ? [] : [f.id])); }}>{f.label}</button>
                ))}
                <button type="button" aria-pressed={faceSel.length === partFaces(part).length} title={t("Choose every face of the part")} onClick={() => { setMode("material"); setFaceSel(faceSel.length === partFaces(part).length ? [] : partFaces(part).map(f => f.id)); }}>{t("All faces")}</button>
              </div>
              <p className="hint">{t("Shift or ctrl adds faces to the choice, in the list or in the view (Material).")}</p>
              {face && faceFrame(part, face) && <p className="hint">{t("This face is flat: + Box, + Cylinder, + Pipe and the other new parts are put on it, their base in the middle of the face, pointing straight out.")}</p>}
              {face && part.shape === "box" && (
                <div className="meshop">
                  <select aria-label={t("Weathering")} value={weatherKind} onChange={e => setWeatherKind(e.target.value)}>
                    {WEATHER_TEXTURES.map(c => <option key={c.kind} value={c.kind}>{t(c.label)}</option>)}
                  </select>
                  <button type="button" title={t("Add a thin part with rust, moss or dirt just outside this face: thick at the foot, thinning out upwards. Edit it like any part")} onClick={() => { const r = addWeatheringOverlay(model, part.id, face, weatherKind); if (r.id !== null) { change(r.model); setChosen(r.id); setFace(null); } }}>{t("Add weathering")}</button>
                </div>
              )}
              {faceSel.length > 0 && (() => {
                const mats = faceSel.map(f => part.faces[f] ?? ""), commonMat = mats.every(x => x === mats[0]) ? mats[0] : null;
                const texFaces = faceSel.filter(f => model.materials.find(m => m.id === part.faces[f])?.texture);
                const rots = texFaces.map(f => part.faceRot[f] ?? 0), commonRot = rots.every(r => r === rots[0]) ? rots[0] : null;
                return (
                  <div className="frows">
                    <label className="frow"><span>{t("Material")}</span>
                      <select value={commonMat === null ? "mixed" : commonMat} onChange={e => change(setFacesMaterial(model, part.id, faceSel, e.target.value === "" ? null : Number(e.target.value)))}>
                        {commonMat === null && <option value="mixed" disabled>{t("Different materials")}</option>}
                        <option value="">{t("The part’s colour")}</option>
                        {model.materials.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                      </select>
                    </label>
                    {texFaces.length > 0 && (
                      <label className="frow"><span>{t("Rotation")}</span>
                        <select value={commonRot === null ? "mixed" : commonRot} onChange={e => change(texFaces.reduce((m, f) => setFaceRotation(m, part.id, f, Number(e.target.value)), model))}>
                          {commonRot === null && <option value="mixed" disabled>{t("Different rotations")}</option>}
                          <option value={0}>Not turned</option>
                          <option value={90}>Quarter turn</option>
                          <option value={180}>Half turn</option>
                          <option value={270}>Three quarters</option>
                        </select>
                      </label>
                    )}
                  </div>
                );
              })()}
              {face && model.materials.find(m => m.id === part.faces[face])?.texture && !model.materials.find(m => m.id === part.faces[face])!.texture!.fit && (
                <UvWindow model={model} part={part} face={face} textureId={model.materials.find(m => m.id === part.faces[face])!.texture!.id} onChange={change} />
              )}
              {faceSel.length > 1 && <UvPreview model={model} part={part} faces={faceSel} onChange={change} />}
              {faceSel.some(f => { const r = model.materials.find(m => m.id === part.faces[f]); return r?.texture && !r.texture.fit; }) && (
                <div className="row">
                  <button type="button" title={t("Put the chosen faces that have a texture side by side on the texture, all at the same scale, like unwrapping in Blender. Edit them one by one after that")} onClick={() => change(layoutFaceUvs(model, part.id, faceSel))}>{t("Lay out the UVs side by side")}</button>
                  <button type="button" disabled={!faceSel.some(f => part.faceUv?.[f])} title={t("Take away the uv edits of the chosen faces")} onClick={() => change(faceSel.reduce((m, f) => setFaceUv(m, part.id, f, { du: 0, dv: 0, su: 1, sv: 1, rot: 0, c: {} }), model))}>{t("Reset the UVs")}</button>
                </div>
              )}
            </section>
            </>}
          </>
        ) : (
          <section className="hx-card" aria-label="The prop">
            <h3 className="hx-card-h">{t("The prop")}</h3>
            <p className="hint">{t("A prop has no shop or game settings of its own. Put it in a mod (Mods): the mod is what the game gets, with its price and the rest.")}</p>
          </section>
        )}
      </aside>

      <div className="modedit-stage">
        <canvas ref={canvas} aria-label="3D view of the parts" />
        <div className="modedit-bar" role="toolbar" aria-label={t("View tools")}>
          <div className="seg" role="group" aria-label={t("What a click in the view does")}>
            <button type="button" aria-pressed={mode === "object"} title={t("Click a part to choose it, drag it to move it (shift: up and down). Drag an arrow to slide the choice along an axis and a ring to turn it about one")} onClick={() => setMode("object")}>Object</button>
            <button type="button" aria-pressed={mode === "material"} title={t("Click a face to give it a material")} onClick={() => setMode("material")}>Material</button>
          </div>
          <div className="seg" role="group" aria-label={t("Handles in the view")}>
            <button type="button" aria-pressed={tool === "move"} title={t("Show the arrows: drag one to move the choice along an axis")} onClick={() => setTool(tool === "move" ? "none" : "move")}>{t("Move")}</button>
            <button type="button" aria-pressed={tool === "rotate"} title={t("Show the rings: drag one to turn the choice about an axis")} onClick={() => setTool(tool === "rotate" ? "none" : "rotate")}>{t("Rotate")}</button>
            <button type="button" aria-pressed={tool === "scale"} title={t("Show the cubes: drag one to stretch the choice along an axis (in mesh editing the chosen vertices), the one in the middle scales every way")} onClick={() => setTool(tool === "scale" ? "none" : "scale")}>{t("Scale")}</button>
          </div>
          <button type="button" aria-pressed={!!editPart} disabled={!part} title={t("Change the part's own vertices and faces: extrude, inset, subdivide, move. A part that is not a mesh is made one (undo brings it back). Tab")} onClick={() => (editPart ? stopEdit() : startEdit())}>{t("Edit mesh")}</button>
          <div className="seg" role="group" aria-label={t("Look from")}>
            {([["front", t("Front")], ["side", t("Side")], ["top", t("Top")], ["corner", t("Corner")]] as const).map(([k, label]) => <button type="button" key={k} onClick={() => view.current?.setLook(k)}>{label}</button>)}
            <button type="button" title={t("Look at everything")} onClick={() => view.current?.frame(model)}>{t("Frame all")}</button>
          </div>
          <button type="button" aria-pressed={wire} onClick={() => setWire(w => !w)}>{t("Wires")}</button>
          <label className="bar-field">{t("Move step")}
            <select value={snapMove} onChange={e => setSnapMove(Number(e.target.value))}>
              {([[0, t("Free")], [0.01, "1 cm"], [0.05, "5 cm"], [0.1, "10 cm"], [0.25, "25 cm"], [0.5, "50 cm"], [1, "1 m"]] as const).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label className="bar-field">{t("Turn step")}
            <select value={snapAngle} onChange={e => setSnapAngle(Number(e.target.value))}>
              {([[0, t("Free")], [1, "1°"], [5, "5°"], [15, "15°"], [45, "45°"], [90, "90°"]] as const).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}
