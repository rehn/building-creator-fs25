"use client";
// One mod (docs/PLAN_MOD.md): a full-size page to build it on, laid out as the building editor is (DESIGN 5) and like Giants Editor's scene tree: at the left a tree (the mod, its
// buildings and props, and a "Game objects" node with the mod's game objects), right of it the properties of what is chosen, and the 3D view filling the rest, where things are moved
// by dragging (they snap to the grid and to each other). The whole mod is ONE placeable when it is generated (decided 2026-11-24), so the game objects belong to the mod (one of
// each, in its plan data) and not to a building. Each change is saved at once, with the version, so a change made somewhere else is not overwritten.
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { api, type Mod, type ModObject, type ModPost, type ProjectSummary } from "@/lib/api";
import { useUser } from "@/lib/useUser";
import { EditorShell } from "@/components/EditorShell";
import { usePanelSizes } from "@/components/usePanelSizes";
import { t } from "@/i18n/index.mjs";
import { KINDS, sanitize, modName } from "@/editor/model.mjs";
import { OBJECT_TYPES, OBJECT_LIMITS } from "@/editor/objects.mjs";
import { usableTypes, typeInfo, autoType, objectProblemsOf } from "@/editor/mod/husbandryTypes.mjs";
import { createModView } from "@/editor/modView.mjs";
import { projectGroups, boundsOf, footprint, turnedBy, mapKey, proceduralPicture, feetOf, buildingFeet, stretchCuts } from "@/editor/modPlan.mjs";
import { loadDiffuse, loadMaps } from "@/lib/textureMaps";
import { makeModPackage } from "@/editor/modExport.mjs";
import { confirmDialog } from "@/components/dialog.mjs";
import { RangeField } from "@/components/RangeField";
import { TreeRow } from "@/components/TreeRow";
import { FolderSelect } from "@/components/FolderSelect";
import { useFolders } from "@/lib/useFolders";
import { addPost, removePost, setPostType, placePost, choices, payload, modState, sameModState, isEmpty } from "@/lib/mods.mjs";
import { History } from "@/editor/layout.mjs";
import { PLACEABLE_TYPES, placeableOf, typeChange, groupsByCategory, addGroup, removeGroup, optionalFree, addOptional, removeOne, isOptional, fitPlaneToTank, fitHeapParts, fitStrawPlane, fitWorkshopSpot, setObjectOf, settingsFor, objectsOfData, setPoint, addPoint, removePoint, animalOfData, countOfData, ANIMALS, groupOf, GROUPS, entranceBuilding, fenceProblems, fenceProblemList, insertPoint, fitToPost, MIN_POSTS } from "@/lib/modObjects.mjs";

type Kind = { id: string; name: string };
type Groups = ReturnType<typeof projectGroups>;
type Shape = { groups: Groups; bounds: ReturnType<typeof boundsOf>; foundation: number; feet?: { x0: number; x1: number; z0: number; z1: number }[] };
type View = ReturnType<typeof createModView>;
/** What is chosen in the tree: the mod itself, a building or prop, the "Game objects" node, or one game object. */
type Sel = { kind: "root" } | { kind: "post"; post: string } | { kind: "group" } | { kind: "object"; object: number };
const TYPES = KINDS as Kind[];
/** The slider of a building's or prop's place: a mod can be big, and a number typed over may go further. */
const PLACE = { min: -100, max: 100, step: 0.25, hardMin: -5000, hardMax: 5000 };
const typeName = (type: string) => t((OBJECT_TYPES as Record<string, { name: string }>)[type]?.name ?? type);
const typeHint = (type: string) => t(type === "pasture" ? "The fence round the hens' yard. The green post is where it starts, the red where it stops: put them at a corner of a building or against a wall (they snap there, to any building, and can be on different walls). Drag a post to move it, or drag a pale dot between two posts out to a new post." : (OBJECT_TYPES as Record<string, { hint?: string }>)[type]?.hint ?? "");

export default function ModPage() {
  const { id } = useParams<{ id: string }>();
  const { user, error: userError } = useUser();
  const [mod, setMod] = useState<Mod | null>(null);
  const [draft, setDraft] = useState<ModPost[]>([]);
  const [objects, setObjects] = useState<ModObject[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [shapes, setShapes] = useState<Record<string, Shape | "error">>({});
  const [sel, setSel] = useState<Sel>({ kind: "root" });
  const [category, setCategory] = useState("");   // the category of game objects the mod page shows what to add from (the first with something when none is chosen)
  const [adding, setAdding] = useState<"building" | "prop">("building");   // which list the mod's properties offer to add from
  const [closed, setClosed] = useState<Record<string, boolean>>({});   // the tree nodes folded up
  const [roofOff, setRoofOff] = useState<string[]>([]);   // the buildings whose roof is hidden in the view (a preview, not saved)
  const [menu, setMenu] = useState<{ x: number; y: number; post: string } | null>(null);   // the right-click menu of a building in the tree
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Undo and redo: a step is what the server holds of the mod (its posts and its plan data), added at each save; undo saves the earlier state as a new version.
  const hist = useRef<History | null>(null);
  const [hasHistory, setHasHistory] = useState({ undo: false, redo: false });
  const syncHistory = () => setHasHistory({ undo: !!hist.current?.canUndo, redo: !!hist.current?.canRedo });
  const appFolders = useFolders(!!user, [mod?.folder]);
  const [nameDraft, setNameDraft] = useState<string | null>(null);   // the name as it is typed in the sub-bar, until it is let go
  const canvas = useRef<HTMLCanvasElement>(null);
  const bench = useRef<HTMLElement>(null);
  const panels = usePanelSizes(bench);
  const view = useRef<View | null>(null);
  const [fill, setFill] = useState(0);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const objectsRef = useRef(objects);
  objectsRef.current = objects;
  const modRef = useRef(mod);
  modRef.current = mod;
  // saved changes the server's package (the map app's) does not have yet: sent when the page is left (Lars, 2026-11-30)
  const unsent = useRef(false);
  const seenVersion = useRef<number | null>(null);
  const leaveRef = useRef<() => void>(() => {});
  const asked = useRef(new Set<string>());
  const mapsAsked = useRef(new Set<string>());
  const datas = useRef(new Map<string, Record<string, unknown>>());   // the projects' data as read, for the game mod
  const [made, setMade] = useState<{ name: string; warnings: string[]; kept?: boolean } | null>(null);
  const [postIx, setPostIx] = useState(0);   // the post of a fence the properties show
  const [postOn, setPostOn] = useState(false);   // a post of the fence is chosen (in the tree or the view), not the fence as a whole
  const animal: string = animalOfData(mod?.data), count: number = countOfData(mod?.data);   // the animals of the mod (hens, cows or sheep) and how many of them
  const counts = { hens: countOfData({ ...mod?.data, animal: "hens" }), cows: countOfData({ ...mod?.data, animal: "cows" }), sheep: countOfData({ ...mod?.data, animal: "sheep" }) };
  const insideId: string | null = typeof mod?.data?.inside === "string" ? mod.data.inside : null;   // the building whose floor the hens walk on

  useEffect(() => {
    if (!user) return;
    Promise.all([api.mod(id), api.projects()]).then(([m, list]) => { setMod(m); setProjects(list); hist.current = new History(modState(m)); syncHistory(); }).catch(e => setError(e.message));
  }, [user, id]);
  useEffect(() => {
    if (!mod) return;
    if (seenVersion.current !== null && seenVersion.current !== mod.version) unsent.current = true;   // (a save; the picture of the mod keeps the version)
    seenVersion.current = mod.version;
  }, [mod?.version]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setDraft(mod?.items ?? []); setObjects(objectsOfData(mod?.data)); }, [mod]);   // (what the server has now)

  // what each thing looks like: its project, read once
  useEffect(() => {
    for (const p of mod?.items ?? []) {
      if (p.missing || asked.current.has(p.ref)) continue;
      asked.current.add(p.ref);
      api.project(p.ref).then(pr => {
        datas.current.set(p.ref, pr.data);
        const groups = projectGroups(pr.data);
        setShapes(s => ({ ...s, [p.ref]: { groups, bounds: boundsOf(groups), foundation: pr.data.kind === "prop" ? 0 : sanitize(pr.data).foundation, feet: pr.data.kind === "prop" ? undefined : buildingFeet(pr.data) } }));
      }).catch(() => setShapes(s => ({ ...s, [p.ref]: "error" })));
    }
  }, [mod]);

  /** Saves the buildings and props and/or the game objects (the answer has the ids and the names); a change made somewhere else is not overwritten but read again. */
  async function save(patch: { items?: ModPost[]; objects?: ModObject[]; count?: number; animal?: string; inside?: string | null; husbandryType?: string }) {
    const m = modRef.current;
    if (!m) return;
    setBusy(true); setError("");
    try {
      const made = await api.updateMod(m.id, {
        ...(patch.items ? { items: payload(patch.items) } : {}),
        ...(patch.objects || patch.count || patch.animal || "inside" in patch || "husbandryType" in patch ? { data: { ...(m.data ?? {}), ...(patch.objects ? { objects: patch.objects } : {}), ...(patch.animal ? { animal: patch.animal } : {}), ...(patch.count ? { [patch.animal ?? animalOfData(m.data)]: patch.count } : {}), ...("inside" in patch ? { inside: patch.inside } : {}), ...("husbandryType" in patch ? { husbandryType: patch.husbandryType } : {}) } } : {}),
        version: m.version,
      });
      setMod(made);
      if (hist.current && !sameModState(modState(made), hist.current.now)) { hist.current.push(modState(made)); syncHistory(); }   // (a save is a step)
    } catch (e) { setError((e as Error).message); readAgain(m.id); }
    finally { setBusy(false); }
  }
  /** A change made somewhere else was not overwritten: the mod is read again, and what was undone before is not the history any more. */
  function readAgain(modId: string) { api.mod(modId).then(x => { setMod(x); hist.current = new History(modState(x)); syncHistory(); }).catch(() => {}); }
  /** Undo or redo: the earlier (or later) state is saved as the mod's new state. */
  async function step(dir: "undo" | "redo") {
    const m = modRef.current, h = hist.current;
    if (!m || !h || busy || !(dir === "undo" ? h.canUndo : h.canRedo)) return;
    const target = dir === "undo" ? h.undo() : h.redo();
    setBusy(true); setError("");
    try {
      setMod(await api.updateMod(m.id, { items: target.items, data: target.data, version: m.version }));
      setSel({ kind: "root" });   // (what was chosen may not be there any more)
    } catch (e) { setError((e as Error).message); readAgain(m.id); }
    finally { setBusy(false); syncHistory(); }
  }
  const stepRef = useRef(step);
  stepRef.current = step;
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
  const change = (next: ModPost[]) => { setDraft(next); save({ items: next }); };
  const changeObjects = (next: ModObject[]) => { setObjects(next); save({ objects: next }); };

  // the 3D view
  useEffect(() => {
    if (!canvas.current) return;
    const v = createModView(canvas.current, {
      onSelect: (post: string | null, object: number | null) => setSel(object !== null ? { kind: "object", object } : post !== null ? { kind: "post", post } : { kind: "root" }),
      onMove: (pid: string, at: { x: number; z: number }) => setDraft(placePost(draftRef.current, pid, at)),
      onDrop: (pid: string, at: { x: number; z: number }) => change(placePost(draftRef.current, pid, at)),
      onObjectMove: (oid: number, at: { x: number; z: number }) => setObjects(setObjectOf(objectsRef.current, oid, at)),
      onObjectDrop: (oid: number, at: { x: number; z: number }) => changeObjects(setObjectOf(objectsRef.current, oid, at)),
      onPointMove: (oid: number, i: number, at: { x: number; z: number }) => { setPostIx(i); setObjects(setPoint(objectsRef.current, oid, i, at)); },
      onPointDrop: (oid: number, i: number, at: { x: number; z: number }) => changeObjects(setPoint(objectsRef.current, oid, i, at)),
      onPointSelect: (_oid: number, i: number) => { setPostIx(i); setPostOn(true); },
      onPointInsert: (oid: number, i: number, at: { x: number; z: number }) => setObjects(insertPoint(objectsRef.current, oid, i, at)),
    });
    view.current = v;
    return () => { leaveRef.current(); v.dispose(); view.current = null; };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  // the textures: drawn in their colours first, then each picture as it is made (a surface of a building) or read (one of the user's textures), one at a time
  useEffect(() => {
    const todo: { key: string; map: { spec?: unknown; hex?: string; textureId?: string } }[] = [];
    for (const s of Object.values(shapes)) {
      if (s === "error") continue;
      for (const g of s.groups as { map: { spec?: unknown; hex?: string; textureId?: string } | null }[]) {
        if (!g.map) continue;
        const key = mapKey(g.map);
        if (!mapsAsked.current.has(key)) { mapsAsked.current.add(key); todo.push({ key, map: g.map }); }
      }
    }
    if (!todo.length) return;
    let live = true;
    (async () => {
      for (const { key, map } of todo) {
        if (!live) { mapsAsked.current.delete(key); continue; }
        await new Promise(r => setTimeout(r, 30));   // (let the page draw between two heavy ones)
        try {
          if (map.textureId) view.current?.setMap(key, await loadDiffuse(map.textureId));
          else view.current?.setMap(key, proceduralPicture(map));
        } catch { /* the group stays in its colour */ }
      }
    })();
    return () => { live = false; };
  }, [shapes]);
  useEffect(() => {
    const posts = [];
    for (const p of draft) {
      const s = shapes[p.ref];
      if (s && s !== "error") posts.push({ id: p.id, x: p.x, z: p.z, y: p.y, rot: p.rot, groups: s.groups, bounds: s.bounds, feet: s.feet });
    }
    view.current?.show(posts);
  }, [draft, shapes]);
  useEffect(() => { view.current?.showObjects(objects); }, [objects]);
  useEffect(() => { view.current?.setRoofsHidden(roofOff); }, [roofOff, draft, shapes]);   // (after show(): a building drawn anew keeps its roof hidden)
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null), key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("pointerdown", close); window.addEventListener("keydown", key); window.addEventListener("blur", close);
    return () => { window.removeEventListener("pointerdown", close); window.removeEventListener("keydown", key); window.removeEventListener("blur", close); };
  }, [menu]);
  useEffect(() => { view.current?.setHeapFill(fill / 100); }, [fill, objects]);   // (after the objects are drawn: how full the heap's bunker looks, a preview that is not saved)
  // the post of a fence the properties are about is marked in the view
  useEffect(() => { view.current?.selectPoint(sel.kind === "object" ? postIx : -1); }, [sel, postIx, objects]);
  useEffect(() => {
    view.current?.select(sel.kind === "post" ? sel.post : null, sel.kind === "object" ? sel.object : null);
  }, [sel, draft, objects]);

  /** The name typed in the sub-bar is kept when the field is let go (an empty one is not). */
  async function commitName() {
    const typed = nameDraft?.trim();
    setNameDraft(null);
    if (!mod || !typed || typed === mod.name) return;
    setBusy(true); setError("");
    try { setMod(await api.updateMod(mod.id, { name: typed, version: mod.version })); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  /** The game mod as a zip: the whole mod is one placeable (editor/modExport.mjs), made here in the browser from what the posts are now, and downloaded. */
  async function generate(download = true, leaving?: { mod: Mod; draft: ModPost[]; objects: ModObject[]; pictures: { icon: string; store: string } | null }) {
    // (leaving the page: what the page held then, taken before it went; nothing is shown, the page is gone)
    const m = leaving?.mod ?? mod;
    if (!m) return;
    const items = leaving?.draft ?? draft, objs = leaving?.objects ?? objects;
    const mAnimal: string = animalOfData(m.data), mCounts = { hens: countOfData({ ...m.data, animal: "hens" }), cows: countOfData({ ...m.data, animal: "cows" }), sheep: countOfData({ ...m.data, animal: "sheep" }) };
    const mInside: string | null = typeof m.data?.inside === "string" ? m.data.inside : null;
    if (!leaving) { setBusy(true); setError(""); setMade(null); }
    try {
      const posts = [];
      for (const p of items) {
        if (p.missing) continue;
        let data = datas.current.get(p.ref);
        if (!data) { try { data = (await api.project(p.ref)).data; } catch { data = undefined; } }
        posts.push({ id: p.id, kind: p.kind, name: p.name, x: p.x, z: p.z, y: p.y ?? 0, rot: p.rot, data });
      }
      const pkg = await makeModPackage({
        name: m.name, author: user?.name ?? "", posts, objects: objs, animal: mAnimal, husbandryType: typeof m.data?.husbandryType === "string" ? m.data.husbandryType : "", ...mCounts, inside: mInside,
        // the icon and the shop picture: a snapshot of the 3D view (the game does not load a mod without an icon)
        pictures: leaving ? leaving.pictures : view.current ? { icon: view.current.picture(256), store: view.current.picture(512) } : null,
        // the user's textures a prop is made of: their diffuse and normal maps from the server
        loadTextures: async (ids: string[]) => {
          const maps = new Map<string, { size: number; diffuse: Uint8ClampedArray; normal: Uint8ClampedArray }>();
          for (const id of ids) {
            try { maps.set(id, await loadMaps(id)); } catch { /* grey */ }
          }
          return maps;
        },
      });
      const JSZip = (await import("jszip")).default, zip = new JSZip();
      for (const [path, content] of pkg.files as Map<string, string | Uint8Array>) zip.file(path, content);
      const blob = await zip.generateAsync({ type: "blob", compression: "DEFLATE" }), file = modName(m.name) + ".zip";
      if (download) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = file; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      }
      // the zip is kept on the server too, for the map app (Update mod does only this); if that fails the download is still good, and it says so
      const warnings = [...(pkg.warnings as string[])];
      let sent = true;
      try { await api.putModPackage(m.id, m.version, blob); if (pkg.model) await api.putModPackageModel(m.id, m.version, pkg.model); }
      catch (e) {
        sent = false;
        // (in the status bar and not only on the mod's card: the map app keeps the old zip, and that must be seen wherever the page is)
        if (!leaving) setError(t("The zip was not kept on the server (other programs can't fetch it): {why}", { why: (e as Error).message }));
      }
      if (sent && modRef.current?.version === m.version) unsent.current = false;   // (saved again meanwhile: that change is still not on the server)
      if (!leaving) setMade(!download && !sent ? null : { name: file, warnings, kept: !download && sent });   // (a failed send that downloads nothing has nothing to report on the card: the error is in the status bar)
    } catch (e) { if (!leaving) setError((e as Error).message); } finally { if (!leaving) setBusy(false); }
  }
  /** The mod's folder (the app's own, the same as the buildings'): a move alone does not change the mod, so its version stays. */
  async function moveTo(folder: string) {
    if (!mod) return;
    setBusy(true); setError("");
    try { const made = await api.updateMod(mod.id, { folder, version: mod.version }); setMod(m => m && { ...m, folder: made.folder, version: made.version }); }
    catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function remove() {
    if (!mod) return;
    if (!await confirmDialog(t("Delete the mod “{name}”? The buildings and props in it stay.", { name: mod.name }), { title: t("Delete"), confirm: t("Delete"), danger: true })) return;
    setBusy(true); setError("");
    try { await api.deleteMod(mod.id); window.location.href = "/mods"; }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }

  const post = sel.kind === "post" ? draft.find(p => p.id === sel.post) ?? null : null;
  const object = sel.kind === "object" ? objects.find(o => o.id === sel.object) ?? null : null;
  // a fence with a post inside a building: the game cannot make the animals' area from it, so it is marked (the tree, and its properties)
  const fenceBad = fenceProblems(objects, feetOf(draft.flatMap(p => { const s = shapes[p.ref]; return s && s !== "error" ? [{ x: p.x, z: p.z, rot: p.rot, bounds: s.bounds, feet: s.feet }] : []; }))) as Map<number, { posts: number[]; edges: number[] }>;
  /** The warning for post i of fence id: the problems that are about it (it is inside a building, or a stretch it ends runs through one). */
  // the stretches the game would cut short and leave a hole in (orange in the view): each says how long it is, what the game cuts off and the whole length the mod is made with
  const feet = feetOf(draft.flatMap(p => { const s = shapes[p.ref]; return s && s !== "error" ? [{ x: p.x, z: p.z, rot: p.rot, bounds: s.bounds, feet: s.feet }] : []; }));
  const cutTexts = (id: number, only?: number) => {
    const pts = objects.find(o => o.id === id)?.points;
    if (!pts) return [] as string[];
    return (stretchCuts(pts, feet) as { i: number; length: number; cut: number; to: number }[]).filter(c => only === undefined || c.i === only || c.i + 1 === only)
      .map(c => t("The stretch between posts {a} and {b} is {len} m long: the game cuts {cut} m off it and leaves a hole. The mod is made with the posts moved a little so that it is whole ({to} m), or move a post yourself.", { a: c.i + 1, b: c.i + 2, len: c.length.toFixed(1), cut: c.cut.toFixed(2), to: c.to.toFixed(2) }));
  };
  const postWarning = (id: number, i: number) => {
    const bad = fenceBad.get(id), n = objects.find(o => o.id === id)?.points?.length ?? 0;
    if (!bad) return cutTexts(id, i).join(" ");
    const mine = { posts: bad.posts.filter(k => k === i), edges: bad.edges.filter(k => k === i || (k + 1) % n === i) };
    const found = mine.posts.length || mine.edges.length ? (fenceProblemList(mine, n) as [string, Record<string, string>][]).map(([text, values]) => t(text, values)) : [];
    return [...found, ...cutTexts(id, i)].join(" ");
  };
  const fenceWarning = (id: number) => {
    const bad = fenceBad.get(id), n = objects.find(o => o.id === id)?.points?.length ?? 0;
    const found = bad ? (fenceProblemList(bad, n) as [string, Record<string, string>][]).map(([text, values]) => t(text, values)) : [];
    return [...found, ...cutTexts(id)].join(" ");
  };
  const options: ProjectSummary[] = mod ? choices(projects, draft, adding) : [];
  // the page is left (the view's cleanup calls this before the view is taken down, so the icon can still be drawn)
  leaveRef.current = () => {
    const m = modRef.current;
    if (!unsent.current || !m || isEmpty(draftRef.current, objectsRef.current)) return;
    const pictures = view.current ? { icon: view.current.picture(256), store: view.current.picture(512) } : null;
    generate(false, { mod: m, draft: draftRef.current, objects: objectsRef.current, pictures });
  };
  const loading = draft.some(p => !p.missing && !shapes[p.ref]);
  // The preview of the mod in the list of mods: a picture of the view, made a little after the mod has changed and its buildings are drawn, and saved (it is not a change of the mod: its version stays).
  useEffect(() => {
    if (!mod || loading || isEmpty(draft, objects)) return;
    const timer = setTimeout(async () => {
      const m = modRef.current, url = view.current?.thumbnail(320);
      if (!m || !url || url === m.thumbnail) return;
      try {
        const made = await api.updateMod(m.id, { thumbnail: url, version: m.version });
        setMod(x => x && { ...x, thumbnail: made.thumbnail, version: made.version });
      } catch { /* the next change tries again */ }
    }, 2500);
    return () => clearTimeout(timer);
    // (not on the picture itself: saving it must not make another)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, objects, shapes, loading, mod?.id]);
  const failed = draft.filter(p => !p.missing && shapes[p.ref] === "error").length;
  const open = (p: ModPost) => (p.kind === "prop" ? `/builder/${p.ref}` : `/projects/${p.ref}`);
  const put = (pid: string, patch: { x?: number; z?: number; y?: number; rot?: number }) => change(placePost(draftRef.current, pid, patch));
  const live = (pid: string, patch: { x?: number; z?: number; y?: number; rot?: number }) => setDraft(placePost(draftRef.current, pid, patch));
  const fold = (key: string) => setClosed(c => ({ ...c, [key]: !c[key] }));

  /** The size and middle of everything in the mod seen from above (the things as they stand, turned), for where a new game object starts: the middle, as big as the mod. */
  function around(only?: string) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, foundation = 0;
    for (const p of draft) {
      if (only && p.id !== only) continue;
      const s = shapes[p.ref];
      if (!s || s === "error") continue;
      const f = footprint(s.bounds, p.rot);
      minX = Math.min(minX, p.x + f.minX); maxX = Math.max(maxX, p.x + f.maxX); minZ = Math.min(minZ, p.z + f.minZ); maxZ = Math.max(maxZ, p.z + f.maxZ);
      if (p.kind === "building") foundation = Math.max(foundation, s.foundation);
    }
    if (minX === Infinity) return { width: 8, depth: 8, foundation: 0, at: [0, 0] as [number, number] };
    return { width: maxX - minX, depth: maxZ - minZ, foundation, at: [(minX + maxX) / 2, (minZ + maxZ) / 2] as [number, number] };
  }
  /** The fence as a rectangle again, where a new one starts (against the first building with a door): the posts the player moved are put back. */
  function backToRectangle() {
    const door = entranceBuilding(draft.map(p => ({ kind: p.kind, rot: p.rot, data: datas.current.get(p.ref) })));
    const a = door.index >= 0 ? around(draft[door.index].id) : around();
    const fresh = (addGroup([], animal, settingsFor(a), a.at, { wall: door.wall }) as ModObject[]).find(o => o.type === "pasture");
    if (!fresh) return;
    setPostIx(0);
    changeObjects(objects.map(o => (o.type === "pasture" ? { ...o, points: fresh.points } : o)));
  }
  function addObjects(group: string) {
    // (a hen yard goes against the first building with a door, on the side the door faces, with its fence 15 cm out from the wall as the hen house has it)
    const door = entranceBuilding(draft.map(p => ({ kind: p.kind, rot: p.rot, data: datas.current.get(p.ref) }))), wall: string = door.wall;
    const a = group in ANIMALS && door.index >= 0 ? around(draft[door.index].id) : around();
    const next: ModObject[] = addGroup(objects, group, settingsFor(a), a.at, { wall });
    setObjects(next);
    save(group in ANIMALS ? { objects: next, animal: group } : { objects: next });   // (a mod has one kind of animals: the yard that is added says which)
    const added = next.slice(-1)[0];
    if (added) setSel({ kind: "object", object: added.id });
  }

  /** An optional object of the yard (the straw area): put in the barn that has the door, as the yard is, as big as it starts. */
  function addOptionalObject(type: string) {
    const door = entranceBuilding(draft.map(p => ({ kind: p.kind, rot: p.rot, data: datas.current.get(p.ref) })));
    const a = door.index >= 0 ? around(draft[door.index].id) : around();
    const next: ModObject[] = addOptional(objects, type, animal, a.at, a.foundation);
    if (next === objects) return;
    setObjects(next);
    save({ objects: next });
    const added = next.slice(-1)[0];
    if (added) setSel({ kind: "object", object: added.id });
  }

  /**
   * The type of placeable the mod is made into (the game's own types: PLACEABLE_TYPES): what the type needs is added and what belongs to another type is taken away (asked first; one save,
   * so Undo brings it back). The exporter makes the type of the mod's game objects, so this is the way to choose it.
   */
  async function chooseType(typeId: string) {
    const { remove, add } = typeChange(objects, typeId, animal) as { remove: string[]; add: string | null };
    if (remove.length === 0 && add === null) return;
    if (remove.length) {
      const names = remove.map(g => t(GROUPS.find((x: { id: string; name: string }) => x.id === g)?.name ?? g)).join(", ");
      if (!await confirmDialog(t("Making the mod this type takes away: {names}. (Undo brings it back.)", { names }), { title: t("Type in the game"), confirm: t("Continue") })) return;
    }
    let next: ModObject[] = objects;
    for (const g of remove) { const o = next.find(x => groupOf(x.type, animal) === g); if (o) next = removeGroup(next, o.id, animal) as ModObject[]; }
    if (add) {
      const door = entranceBuilding(draft.map(p => ({ kind: p.kind, rot: p.rot, data: datas.current.get(p.ref) }))), wall: string = door.wall;
      const a = add in ANIMALS && door.index >= 0 ? around(draft[door.index].id) : around();
      next = addGroup(next, add, settingsFor(a), a.at, { wall }) as ModObject[];
    }
    setObjects(next);
    save(add && add in ANIMALS ? { objects: next, animal: add } : { objects: next });
  }

  /** One row of the tree, as the building editor draws it: a caret (when it has children) and a button. */
  const row = (key: string, depth: number, label: string, on: boolean, choose: () => void, opts: { kids?: boolean; hint?: string; strong?: boolean; add?: () => void; warn?: string; onMenu?: (e: MouseEvent<HTMLLIElement>) => void } = {}) => (
    <TreeRow key={key} depth={depth} label={label} on={on} onChoose={choose} hint={opts.hint} strong={opts.strong} warn={opts.warn} onMenu={opts.onMenu}
      folded={!!closed[key]} onFold={opts.kids ? () => fold(key) : undefined} add={opts.add} addDisabled={busy} />
  );

  /** The rows of one game object, and under a fence one for each of its posts (the first is where it starts, the last where it stops). */
  const objectRows = (o: (typeof objects)[number], depth: number) => {
    const posts = Array.isArray(o.points) ? o.points : null, mine = sel.kind === "object" && sel.object === o.id;
    return [
      row(`o:${o.id}`, depth, typeName(o.type), mine && !(posts && postOn), () => { setPostOn(false); setSel({ kind: "object", object: o.id }); }, { warn: fenceWarning(o.id), kids: !!posts }),
      ...(posts && !closed[`o:${o.id}`] ? posts.map((_, i) => row(`o:${o.id}:${i}`, depth + 1,
        i === 0 ? t("Post {n} (start)", { n: i + 1 }) : i === posts.length - 1 ? t("Post {n} (stop)", { n: i + 1 }) : t("Post {n}", { n: i + 1 }),
        mine && postOn && Math.min(postIx, posts.length - 1) === i, () => { setPostIx(i); setPostOn(true); setSel({ kind: "object", object: o.id }); }, { warn: postWarning(o.id, i) })) : []),
    ];
  };

  const tree = mod && (
    <ul className="tree" role="tree">
      {row("root", 0, mod.name, sel.kind === "root", () => setSel({ kind: "root" }), { kids: true, strong: true, add: () => setSel({ kind: "root" }) })}
      {!closed.root && [
        ...draft.map(p => row(p.id, 1, p.missing ? t("Deleted") : p.name, sel.kind === "post" && sel.post === p.id, () => setSel({ kind: "post", post: p.id }),
          { hint: p.kind === "prop" ? t("prop") : p.type ? TYPES.find(k => k.id === p.type)?.name : undefined,
            onMenu: p.kind === "prop" || p.missing ? undefined : e => { e.preventDefault(); setSel({ kind: "post", post: p.id }); setMenu({ x: e.clientX, y: e.clientY, post: p.id }); } })),
        row("objects", 1, t("Game objects"), sel.kind === "group", () => setSel({ kind: "group" }), { kids: objects.length > 0 }),
        // (the objects that belong together, such as the hen yard's, are under a node of their group; the nodes come in the order the objects were added in)
        ...(closed.objects ? [] : [...new Set(objects.map(o => groupOf(o.type, animal) ?? ""))].flatMap(g => {
          const inGroup = objects.filter(o => (groupOf(o.type, animal) ?? "") === g), gKey = `g:${g}`;
          return [
            ...(g ? [row(gKey, 2, t(GROUPS.find(x => x.id === g)?.name ?? g), false, () => fold(gKey), { kids: true, hint: String(inGroup.length) })] : []),
            ...(g && closed[gKey] ? [] : inGroup.flatMap(o => objectRows(o, g ? 3 : 2))),
          ];
        })),
      ]}
    </ul>
  );

  /** How many animals the mod's yard holds (hens, cows or sheep: the yard says which). Where it can be found: the mod's card and the Game objects card, and on a yard object's card. */
  const hasYard = animal in ANIMALS && objects.some(o => groupOf(o.type, animal) === animal);
  const animalsCard = hasYard && (
    <section className="hx-card">
      <h3 className="hx-card-h">{t("Animals")}</h3>
      <RangeField label={t(animal === "hens" ? "Hens" : animal === "cows" ? "Cows" : "Sheep")} value={count} min={1} max={ANIMALS[animal as keyof typeof ANIMALS].max} step={1} unit="" onCommit={v => save({ count: Math.round(v) })} disabled={busy} />
      <p className="hint">{t("How many animals the yard of the mod holds. The yard takes at most as many as it has room for.")}</p>
    </section>
  );

  return (
    <EditorShell
      user={user} back={{ href: "/mods", label: t("Mods"), aria: t("All mods") }}
      nameId="modName" nameLabel={t("Name")} name={nameDraft ?? mod?.name ?? ""} onName={setNameDraft} onCommitName={commitName} nameDisabled={!mod || busy}
      status={error ? error : !mod ? "" : busy ? t("Saving…") : t("All changes saved")} bad={!!error}
      actions={<>
        <button type="button" onClick={() => step("undo")} disabled={busy || !hasHistory.undo} title={t("Undo (Ctrl+Z)")}>{t("Undo")}</button>
        <button type="button" onClick={() => step("redo")} disabled={busy || !hasHistory.redo} title={t("Redo (Ctrl+Y)")}>{t("Redo")}</button>
      </>}
      file={[
        { label: t("Send to map app"), onClick: () => generate(false), disabled: busy || !mod || isEmpty(draft, objects), title: t("Sends the mod as it is now to the server, for the map app and other programs. Nothing is downloaded.") },
        { label: t("Delete"), onClick: remove, disabled: !mod || busy, danger: true },
      ]}
      primary={<button type="button" className="primary" onClick={() => generate()} disabled={busy || !mod || isEmpty(draft, objects)}>{t("Generate game mod")}</button>}
    >
      <main className="modedit" ref={bench} style={panels.style}>
        <div id="rz1" {...panels.handle("panel", t("Resize the left panel"))} />
        <div id="rz2" {...panels.handle("details", t("Resize the details panel"))} />
        <aside className="hx-panel modedit-tree" aria-label={t("The mod")}>
          {!mod && !error && !userError && <p className="loading">Loading the mod…</p>}
          {tree}
          {menu && (
            <div className="hx-ctx" role="menu" style={{ left: menu.x, top: menu.y }} onPointerDown={e => e.stopPropagation()}>
              <button type="button" role="menuitem" autoFocus onClick={() => { setRoofOff(r => r.includes(menu.post) ? r.filter(x => x !== menu.post) : [...r, menu.post]); setMenu(null); }}>
                <span>{roofOff.includes(menu.post) ? t("Show roof") : t("Hide roof")}</span>
              </button>
            </div>
          )}
        </aside>

        <aside className="hx-details modedit-props" aria-label={t("Properties")}>
          {(error || userError) && <p className="error" role="alert">{error || userError}</p>}
          {failed > 0 && <p className="error">{t("Some of the buildings could not be read, so they are not shown.")}</p>}

          {mod && sel.kind === "root" && (
            <>
              <section className="hx-card">
                <h3 className="hx-card-h" translate="no">{mod.name}</h3>
                <p className="hint">{t("A mod holds buildings and props, and the player puts the whole of it out in one go. Drag them in the view to place them. The game objects, like where the player sleeps, belong to the whole mod.")}</p>
                <label className="stack">{t("Folder")}
                  <FolderSelect value={mod.folder ?? ""} folders={appFolders.names} onChoose={moveTo} onCreate={appFolders.add} onError={setError} disabled={busy} label={t("Folder")} />
                </label>
              </section>
              <section className="hx-card">
                <h3 className="hx-card-h">{t("Game mod")}</h3>
                <label className="stack">{t("Type in the game")}
                  <select value={placeableOf(objects, animal)} onChange={e => chooseType(e.target.value)} disabled={busy}>
                    {placeableOf(objects, animal) === "several" && <option value="several" disabled>{t("Several game objects: the mod defines its own type")}</option>}
                    {PLACEABLE_TYPES.map((x: { id: string; name: string; gameType: string | null }) => <option key={x.id} value={x.id}>{t(x.name)}{x.gameType ? ` (${x.gameType})` : ""}</option>)}
                  </select>
                </label>
                <p className="hint">{t("Makes the whole mod as one placeable in the game: the buildings and props where you have put them, and the game objects. Put the zip in the game's mods folder. Generate game mod is in the bar above.")}</p>
                {made && <p className="hint">{made.kept ? t("The mod is updated on the server.") : <>{t("Made {file}.", { file: made.name })} {t("Not tried in the game yet.")}</>}</p>}
                {made && made.warnings.map(w => <p className="error" key={w}>{w}</p>)}
              </section>
              {animalsCard}
              {hasYard && (() => {
                const chosen = typeof mod.data?.husbandryType === "string" ? mod.data.husbandryType : "";
                const usable = usableTypes(animal) as { name: string }[], valid = usable.some(x => x.name === chosen) ? chosen : "";
                const auto = autoType(animal, objects) as string, shown = valid || auto, info = typeInfo(shown) as { functions: { label: string }[]; objects: string[] } | null;
                const problems = objectProblemsOf(shown, objects) as string[];
                return (
                  <section className="hx-card">
                    <h3 className="hx-card-h">{t("Husbandry type")}</h3>
                    <label className="stack">{t("Type of the animal yard")}
                      <select value={valid} onChange={e => save({ husbandryType: e.target.value })} disabled={busy}>
                        <option value="">{t("Automatic")} ({auto})</option>
                        {usable.map(x => <option key={x.name} value={x.name}>{x.name}</option>)}
                      </select>
                    </label>
                    {info && <p className="hint">{t("The type has")}: {info.functions.map(f => t(f.label)).join(", ")}.</p>}
                    {info && <p className="hint">{t("The game reads these game objects for it")}: {info.objects.map(typeName).join(", ")}.</p>}
                    {problems.map(o => <p className="error" key={o}>{t("{type} does not read the {object}: the game ignores it.", { type: shown, object: typeName(o) })}</p>)}
                    <p className="hint">{t("Read from the game's list of placeable types. Not tried in the game.")}</p>
                  </section>
                );
              })()}
              <section className="hx-card">
                <h3 className="hx-card-h">{t("Add to the mod")}</h3>
                <div className="starttabs sub" role="tablist" aria-label={t("What to add")}>
                  {(["building", "prop"] as const).map(k => (
                    <button type="button" role="tab" key={k} className={"starttab" + (adding === k ? " on" : "")} aria-selected={adding === k} onClick={() => setAdding(k)}>{k === "prop" ? t("Props") : t("Buildings")} <small>{choices(projects, draft, k).length}</small></button>
                  ))}
                </div>
                {options.length === 0
                  ? <p className="hint">{adding === "prop" ? t("You have no props yet. Props are made in the modeller, from My buildings.") : t("Every building you have is in this mod already, or you have none yet.")}</p>
                  : <ul className="item-list compact">{options.map(h => (
                    <li key={h.id}><div><b translate="no">{h.name}</b></div><div className="actions"><button type="button" onClick={() => change(addPost(draft, adding, h.id))} disabled={busy}>Add</button></div></li>
                  ))}</ul>}
              </section>
            </>
          )}

          {mod && post && (
            <section className="hx-card">
              <h3 className="hx-card-h" translate="no">{post.missing ? t("Deleted") : post.name}</h3>
              {post.missing && <p className="hint">{t("What this was made from is gone. Take it out of the mod.")}</p>}
              {post.kind === "building" && !post.missing && (
                <label className="stack">{t("Mod type")}
                  <select value={post.type} onChange={e => change(setPostType(draft, post.id, e.target.value))} disabled={busy}>
                    <option value="">{t("As the building is")}</option>
                    {TYPES.map(k => <option key={k.id} value={k.id}>{k.name}</option>)}
                  </select>
                </label>
              )}
              {post.kind === "building" && !post.missing && objects.some(o => o.type === "pasture") && (
                <label className="check" title={t("Gives the building a floor the hens can walk on, and a ramp through each open framed doorway (door style Open doorway, framed) or open side (a carport) that faces the fence, as in the game's own hen barns. One building in a mod. The way in has to be on the side of the fence.")}>
                  <input type="checkbox" checked={insideId === post.id} onChange={e => save({ inside: e.target.checked ? post.id : null })} disabled={busy} /> {t(animal === "cows" ? "The cows walk inside this building" : animal === "sheep" ? "The sheep walk inside this building" : "The hens walk inside this building")}
                </label>
              )}
              <RangeField label="X" value={post.x} {...PLACE} onLive={v => live(post.id, { x: v })} onCommit={v => put(post.id, { x: v })} disabled={busy} />
              <RangeField label="Y" value={post.y ?? 0} min={0} max={30} step={0.05} hardMin={-50} hardMax={500} onLive={v => live(post.id, { y: v })} onCommit={v => put(post.id, { y: v })} disabled={busy} />
              <RangeField label="Z" value={post.z} {...PLACE} onLive={v => live(post.id, { z: v })} onCommit={v => put(post.id, { z: v })} disabled={busy} />
              <RangeField label={t("Turn")} value={post.rot} min={0} max={360} step={1} unit="°" hardMin={0} hardMax={360} onLive={v => live(post.id, { rot: v })} onCommit={v => put(post.id, { rot: v % 360 })} disabled={busy} />
              <div className="row">
                <button type="button" onClick={() => put(post.id, { rot: turnedBy(post.rot, -90) })} disabled={busy}>{t("Turn left")}</button>
                <button type="button" onClick={() => put(post.id, { rot: turnedBy(post.rot, 90) })} disabled={busy}>{t("Turn right")}</button>
              </div>
              <div className="row">
                {!post.missing && <Link className="btn" href={open(post)}>Open</Link>}
                <button type="button" className="danger" onClick={() => { setSel({ kind: "root" }); change(removePost(draft, post.id)); }} disabled={busy}>Take out</button>
              </div>
            </section>
          )}

          {mod && sel.kind === "group" && (() => {
            // what the mod can still add, sorted into categories: tabs with counts when there is more than one (DESIGN.md 4.3)
            const cats = groupsByCategory(objects, animal) as { id: string; name: string; groups: { id: string; name: string }[]; optional: string[] }[];
            const now = cats.find(c => c.id === category) ?? cats[0];
            return (
              <section className="hx-card">
                <h3 className="hx-card-h">{t("Game objects")}</h3>
                <p className="hint">{t("What the game needs around the mod: where the player sleeps, shops or fills up. The game takes one of each in a mod, so each is added once. Drag them in the view to put them where they belong.")}</p>
                {!now && <p className="hint">{t("The mod has all of them.")}</p>}
                {cats.length > 1 && (
                  <div className="starttabs sub" role="tablist" aria-label={t("Categories")}>
                    {cats.map(c => (
                      <button type="button" role="tab" key={c.id} className={"starttab" + (now?.id === c.id ? " on" : "")} aria-selected={now?.id === c.id} onClick={() => setCategory(c.id)}>{t(c.name)} <small>{c.groups.length + c.optional.length}</small></button>
                    ))}
                  </div>
                )}
                {now && (
                  <div className="mtree-menu">
                    {now.groups.map(g => (
                      <button type="button" key={g.id} onClick={() => addObjects(g.id)} disabled={busy}>{t("+ Add")} {t(g.name)}</button>
                    ))}
                    {now.optional.map(type => (
                      <button type="button" key={type} onClick={() => addOptionalObject(type)} disabled={busy}>{t("+ Add")} {typeName(type)}</button>
                    ))}
                  </div>
                )}
              </section>
            );
          })()}
          {mod && sel.kind === "group" && animalsCard}

          {mod && object && (
            <section className="hx-card">
              <h3 className="hx-card-h">{typeName(object.type)}</h3>
              <p className="hint">{typeHint(object.type)}</p>
              {fenceWarning(object.id) && <p className="error" role="alert">{fenceWarning(object.id)}</p>}
              {object.type === "pasture" ? (
                <>
                  <div className="row">
                    <button type="button" onClick={() => setPostIx(Math.max(0, Math.min(object.points?.length ?? 1, postIx) - 1))} disabled={busy || postIx <= 0} aria-label={t("The post before")}>‹</button>
                    <b>{t("Post {n} of {total}", { n: Math.min(postIx, (object.points?.length ?? 1) - 1) + 1, total: object.points?.length ?? 0 })}</b>
                    <button type="button" onClick={() => setPostIx(Math.min((object.points?.length ?? 1) - 1, postIx + 1))} disabled={busy || postIx >= (object.points?.length ?? 1) - 1} aria-label={t("The post after")}>›</button>
                  </div>
                  {(["x", "z"] as const).map((k, c) => {
                    const i = Math.min(postIx, (object.points?.length ?? 1) - 1), q = object.points?.[i] ?? [0, 0], to = (v: number) => (c === 0 ? { x: v, z: q[1] } : { x: q[0], z: v });
                    return <RangeField key={`${object.id}:${i}:${k}`} label={k === "x" ? "X" : "Z"} value={q[c]} min={OBJECT_LIMITS[k][0]} max={OBJECT_LIMITS[k][1]} step={0.25}
                      onLive={v => setObjects(setPoint(objectsRef.current, object.id, i, to(v)))} onCommit={v => changeObjects(setPoint(objectsRef.current, object.id, i, to(v)))} disabled={busy} />;
                  })}
                  {(() => { const pts = object.points ?? [], i = Math.min(postIx, pts.length - 1); return i + 1 < pts.length ? <p className="hint">{t("{d} m to the next post", { d: Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]).toFixed(1) })}</p> : null; })()}
                  <div className="row">
                    <button type="button" onClick={() => { const i = Math.min(postIx, (object.points?.length ?? 1) - 1); changeObjects(addPoint(objects, object.id, i)); setPostIx(i + 1); }} disabled={busy}>{t("Add a post after it")}</button>
                    <button type="button" onClick={() => changeObjects(removePoint(objects, object.id, Math.min(postIx, (object.points?.length ?? 1) - 1)))} disabled={busy || (object.points?.length ?? 0) <= MIN_POSTS}>{t("Take this post out")}</button>
                    <button type="button" onClick={backToRectangle} disabled={busy}>{t("Back to a rectangle")}</button>
                  </div>
                </>
              ) : (["x", "y", "z", "w", "d", "h"] as const).map(k => (
                <RangeField key={`${object.id}:${k}`} label={{ x: "X", y: "Y", z: "Z", w: t("Width"), d: t("Depth"), h: t("Height") }[k]} value={object[k] ?? 0}
                  min={k === "h" && object.type === "strawplane" ? 0.02 : OBJECT_LIMITS[k][0]} max={OBJECT_LIMITS[k][1]} step={k === "x" || k === "z" ? 0.25 : k === "h" && object.type === "strawplane" ? 0.01 : 0.05}
                  onLive={v => setObjects(setObjectOf(objectsRef.current, object.id, { [k]: v }))} onCommit={v => changeObjects(setObjectOf(objectsRef.current, object.id, { [k]: v }))} disabled={busy} />
              ))}
              {(object.type === "heap" || object.type === "tank") && (() => {
                // the look of the heap or tank: the built-in bunker, or a building or prop of the mod (the box is then put on it, and the mod draws no walls of its own)
                const looks = draft.filter(q => !q.missing && shapes[q.ref] && shapes[q.ref] !== "error");
                const lookPost = object.look ? looks.find(q => q.id === object.look) : undefined;
                const fit = (q: ModPost) => changeObjects(((n: ModObject[]) => (object.type === "tank" ? fitPlaneToTank(n) : object.type === "heap" ? fitHeapParts(n) : n))(fitToPost(objects, object.id, { id: q.id, x: q.x, z: q.z, y: q.y ?? 0, rot: q.rot, bounds: (shapes[q.ref] as Shape).bounds })));
                return (
                  <>
                    {object.type === "heap" && !object.look && <RangeField label={t("Fill level")} value={fill} min={0} max={100} step={5} unit="%" hardMin={0} hardMax={100} onLive={v => setFill(v)} onCommit={v => setFill(v)} />}
                    {object.type === "heap" && !object.look && <p className="hint">{t("Only drawn here, to see how the bunker fills. It is not saved and not in the mod.")}</p>}
                    <label className="stack">{t("Looks like")}
                      <select value={object.look ?? ""} onChange={e => { const q = looks.find(x => x.id === e.target.value); if (q) fit(q); else changeObjects(setObjectOf(objects, object.id, { look: "" })); }} disabled={busy}>
                        <option value="">{object.type === "tank" ? t("The built-in tank") : t("The built-in bunker")}</option>
                        {object.look && !lookPost && <option value={object.look} disabled>{t("A post that is not in the mod")}</option>}
                        {looks.map(q => <option key={q.id} value={q.id} translate="no">{q.name}</option>)}
                      </select>
                    </label>
                    {object.type === "tank" && object.look && !lookPost && <p className="error" role="alert">{t("The building or prop this tank looks like is not in the mod any more, so the tank has no walls. Choose another or the built-in tank.")}</p>}
                    {object.type === "heap" && object.look && !lookPost && <p className="error" role="alert">{t("The building or prop this heap looks like is not in the mod any more, so the heap has no walls. Choose another or the built-in bunker.")}</p>}
                    {lookPost && (
                      <div className="row">
                        <button type="button" onClick={() => fit(lookPost)} disabled={busy}>{t("Fit to post")}</button>
                      </div>
                    )}
                    {object.type === "tank" && lookPost && <p className="hint">{t("The box is put on the post, turned as it is, and the liquid plane is put inside it. After moving or turning the post, press Fit to post again (it puts the plane back too). The walls and their collision come from the post.")}</p>}
                    {object.type === "heap" && lookPost && <p className="hint">{t("The box is put on the post, turned as it is: the post's +x side is the open side. After moving or turning the post, press Fit to post again. The mod writes the tip floor and the triggers. The walls and their collision come from the post.")}</p>}
                  </>
                );
              })()}
              {(object.type === "heaptip" || object.type === "heapload" || object.type === "heapinfo") && (
                <>
                  {object.type === "heaptip" && <p className="hint">{t("The tip area's box is the area the manure is tipped on, and its height is how high a trailer's tipping reaches.")}</p>}
                  <div className="row"><button type="button" onClick={() => changeObjects(fitHeapParts(objects))} disabled={busy || !objects.some(o => o.type === "heap")}>{t("Fit to the heap")}</button></div>
                  {object.type === "heaptip" && (
                    <>
                      <h4 className="sub">{t("Storage")}</h4>
                      <label className="field">{t("Capacity in litres (0: by the size)")} <input type="number" min={0} step={100000} value={object.cap ?? 0} disabled={busy}
                        onChange={e => changeObjects(setObjectOf(objects, object.id, { cap: Number(e.target.value) || 0 }))} /></label>
                    </>
                  )}
                </>
              )}
              {(object.type === "feedTrough" || object.type === "waterTrough") && (() => {
                // the plane the animals' food (or water) is drawn as: it moves between these levels with the stock; the game's own come from the trough's height when none is set
                const dLo = Math.round(object.h * 0.66 * 1000) / 1000, dHi = Math.round(object.h * 0.92 * 1000) / 1000;
                return (
                  <>
                    <h4 className="sub">{object.type === "feedTrough" ? t("Food plane") : t("Water plane")}</h4>
                    <p className="hint">{t("The surface rises and falls between these two levels, up from the bottom of the trough. Left alone they follow its height.")}</p>
                    <RangeField key={`${object.id}:lo`} label={t("Lowest level")} value={object.lo ?? dLo} min={0} max={Math.max(0.1, object.h)} step={0.01} unit="m" hardMin={0} hardMax={8}
                      onLive={v => setObjects(setObjectOf(objectsRef.current, object.id, { lo: v }))} onCommit={v => changeObjects(setObjectOf(objectsRef.current, object.id, { lo: v }))} disabled={busy} />
                    <RangeField key={`${object.id}:hi`} label={t("Highest level")} value={object.hi ?? dHi} min={0} max={Math.max(0.1, object.h)} step={0.01} unit="m" hardMin={0} hardMax={8}
                      onLive={v => setObjects(setObjectOf(objectsRef.current, object.id, { hi: v }))} onCommit={v => changeObjects(setObjectOf(objectsRef.current, object.id, { hi: v }))} disabled={busy} />
                    <div className="row"><button type="button" onClick={() => changeObjects(setObjectOf(objects, object.id, { lo: null, hi: null }))} disabled={busy || (object.lo === undefined && object.hi === undefined)}>{t("Plane: back to automatic")}</button></div>
                  </>
                );
              })()}
              {object.type === "workshopplayer" && (
                <div className="row"><button type="button" onClick={() => changeObjects(fitWorkshopSpot(objects))} disabled={busy || !objects.some(o => o.type === "workshop")}>{t("Fit to the vehicle area")}</button></div>
              )}
              {object.type === "strawplane" && (
                <>
                  <p className="hint">{t("Its box is the plane: Y is the lowest level and Height how far it rises. Taking it away takes the straw area too.")}</p>
                  <div className="row"><button type="button" onClick={() => changeObjects(fitStrawPlane(objects))} disabled={busy || !objects.some(o => o.type === "straw")}>{t("Fit to the straw area")}</button></div>
                  <h4 className="sub">{t("Storage")}</h4>
                  <label className="field">{t("Capacity in litres (0: by the size)")} <input type="number" min={0} step={1000} value={object.cap ?? 0} disabled={busy}
                    onChange={e => changeObjects(setObjectOf(objects, object.id, { cap: Number(e.target.value) || 0 }))} /></label>
                </>
              )}
              {object.type === "tankplane" && (
                <>
                  <RangeField label={t("Fill level")} value={fill} min={0} max={100} step={5} unit="%" hardMin={0} hardMax={100} onLive={v => setFill(v)} onCommit={v => setFill(v)} />
                  <p className="hint">{t("Only drawn here: the plane at this fill, between its lowest and highest level. It is not saved and not in the mod.")}</p>
                  <label className="stack">{t("Plane shape")}
                    <select value={object.plane === "square" || object.plane === "polygon" ? object.plane : "round"} onChange={e => changeObjects(setObjectOf(objects, object.id, { plane: e.target.value }))} disabled={busy}>
                      <option value="round">{t("Round")}</option><option value="square">{t("Rectangle")}</option><option value="polygon">{t("Polygon")}</option>
                    </select>
                  </label>
                  {object.plane === "polygon" && <RangeField key={`${object.id}:sides`} label={t("Sides")} value={object.sides ?? 12} min={3} max={32} step={1} unit="" hardMin={3} hardMax={64}
                    onLive={v => setObjects(setObjectOf(objectsRef.current, object.id, { sides: v }))} onCommit={v => changeObjects(setObjectOf(objectsRef.current, object.id, { sides: v }))} disabled={busy} />}
                  {object.plane === "polygon" && <p className="hint">{t("The corners of the polygon reach the box's sides: with 12 sides the box is as wide as across the corners. Turn the plane with the Turn slider until its corners meet your prop's.")}</p>}
                  <div className="row"><button type="button" onClick={() => changeObjects(fitPlaneToTank(objects))} disabled={busy || !objects.some(o => o.type === "tank")}>{t("Fit to the tank")}</button></div>
                  <h4 className="sub">{t("Storage")}</h4>
                  <label className="field">{t("Capacity in litres (0: by the size)")} <input type="number" min={0} step={10000} value={object.cap ?? 0} disabled={busy}
                    onChange={e => changeObjects(setObjectOf(objects, object.id, { cap: Number(e.target.value) || 0 }))} /></label>
                </>
              )}
              {!object.points && (   // (every game object turns round the Y axis, about its middle; the fence has its posts)
                <>
                  <RangeField label={t("Turn")} value={object.turn ?? 0} min={0} max={360} step={1} unit="°" hardMin={0} hardMax={360}
                    onLive={v => setObjects(setObjectOf(objectsRef.current, object.id, { turn: v }))} onCommit={v => changeObjects(setObjectOf(objectsRef.current, object.id, { turn: v }))} disabled={busy} />
                  <div className="row">
                    <button type="button" onClick={() => changeObjects(setObjectOf(objects, object.id, { turn: turnedBy(object.turn ?? 0, -90) }))} disabled={busy}>{t("Turn left")}</button>
                    <button type="button" onClick={() => changeObjects(setObjectOf(objects, object.id, { turn: turnedBy(object.turn ?? 0, 90) }))} disabled={busy}>{t("Turn right")}</button>
                  </div>
                </>
              )}
              {groupOf(object.type, animal) === animal && animal in ANIMALS && <RangeField label={t(animal === "hens" ? "Hens" : animal === "cows" ? "Cows" : "Sheep")} value={count} min={1} max={ANIMALS[animal as keyof typeof ANIMALS].max} step={1} unit="" onCommit={v => save({ count: Math.round(v) })} disabled={busy} />}
              <p className="hint">{t("Measured from the middle of the mod, the same ground the buildings stand on: X to the right, Y up and Z towards you, as the axes in the view show. Taking it away takes the objects that go with it too.")}</p>
              <div className="row">
                <button type="button" className="danger" onClick={() => { setSel({ kind: "group" }); changeObjects(isOptional(object.type, animal) ? removeOne(objects, object.id) : removeGroup(objects, object.id, animal)); }} disabled={busy}>Remove</button>
              </div>
            </section>
          )}
        </aside>

        <div className="modedit-stage">
          <canvas ref={canvas} aria-label={t("The buildings and props of the mod in 3D")} />
          {loading && <p className="loading modplan-note">{t("Reading the buildings…")}</p>}
          <p className="modedit-keys hint">{t("Drag a building or a prop to move it. Drag the ground, or right-drag anywhere, to turn the view, middle-drag to pan and scroll to zoom. Hold Alt while you drag to move without snapping.")}</p>
        </div>
      </main>
    </EditorShell>
  );
}
