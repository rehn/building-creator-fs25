"use client";
// The modeller (docs/PLAN_BUILDER.md): a project of kind "prop", saved like any project (data = the parts), edited in Builder.
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api, ApiError, type Project } from "@/lib/api";
import { useUser } from "@/lib/useUser";
import { EditorShell } from "@/components/EditorShell";
import { exportI3dAtlas, atlasFiles, atlasDdsFiles, type TextureMaps } from "@/builder/atlas.mjs";
import { makeItem } from "@/builder/item.mjs";
import { projectFileText, readProjectFile } from "@/builder/projectFile.mjs";
import { makePropPackage } from "@/editor/modExport.mjs";
import { t } from "@/i18n/index.mjs";
import { loadMaps } from "@/lib/textureMaps";

/** The atlas's DDS files: the textures the atlas is made of (the user's are fetched, the building surfaces made)  (diffuse and normal) and put together. */
async function atlasPictures(layout: Parameters<typeof atlasDdsFiles>[0], ids: string[], quality: Quality) {
  const maps = new Map<string, TextureMaps>();
  for (const id of ids) maps.set(id, await loadMaps(id, layout.width > 1024 ? quality : "1k"));   // (2K maps only help an atlas wider than 1024; a big atlas is made narrower by atlasLayout)
  return atlasDdsFiles(layout, id => maps.get(id) ?? null);
}
import type { BuilderHandle, BuilderModel } from "@/builder/Builder";

const Builder = dynamic(() => import("@/builder/Builder"), { ssr: false, loading: () => <p className="loading">Loading the modeller…</p> });

type Quality = "1k" | "2k";
type Status = "saved" | "dirty" | "saving" | "error" | "conflict";
const STATUS_TEXT: Record<Status, string> = { saved: "All changes saved", dirty: "Unsaved changes", saving: "Saving…", error: "Couldn’t save. Retrying…", conflict: "Changed somewhere else" };
const SAVE_DELAY = 1200;

export default function BuilderPage() {
  const { id } = useParams<{ id: string }>();
  const { user, error: userError } = useUser();
  const [project, setProject] = useState<Project | null>(null);
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState("");
  const [status, setStatus] = useState<Status>("saved");
  const handle = useRef<BuilderHandle | null>(null);
  const version = useRef(0), savedName = useRef("");
  const pending = useRef<{ data?: BuilderModel; name?: string }>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const inFlight = useRef(false), statusRef = useRef<Status>("saved"), conflictVersion = useRef(0);
  const set = (s: Status) => { statusRef.current = s; setStatus(s); };

  useEffect(() => {
    if (!user) return;
    api.project(id).then(p => {
      setProject(p); setName(p.name); savedName.current = p.name; version.current = p.version;
    }).catch(e => setLoadError(e instanceof ApiError && e.status === 404 ? "This project doesn’t exist, or it isn’t yours." : e.message));
  }, [user, id]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (statusRef.current === "conflict") return;
    if (inFlight.current) { timer.current = setTimeout(flush, 300); return; }
    const patch = pending.current;
    if (patch.data === undefined && patch.name === undefined) return;
    pending.current = {};
    inFlight.current = true;
    set("saving");
    try {
      const thumbnail = patch.data ? handle.current?.snapshot() ?? undefined : undefined;
      const p = await api.updateProject(id, { ...patch, data: patch.data as unknown as Record<string, unknown> | undefined, thumbnail, version: version.current });
      version.current = p.version; savedName.current = p.name;
      set(pending.current.data || pending.current.name !== undefined ? "dirty" : "saved");
    } catch (e) {
      pending.current = { ...patch, ...pending.current };
      if (e instanceof ApiError && e.code === "version_conflict") { conflictVersion.current = e.version ?? 0; set("conflict"); } else set("error");
    } finally {
      inFlight.current = false;
      const left = pending.current.data !== undefined || pending.current.name !== undefined;
      const now = statusRef.current as Status;
      if (left && now !== "conflict") timer.current = setTimeout(flush, now === "error" ? 5000 : SAVE_DELAY);
    }
  }, [id]);

  const queue = useCallback((change: { data?: BuilderModel; name?: string }, delay = SAVE_DELAY) => {
    pending.current = { ...pending.current, ...change };
    if (statusRef.current !== "conflict") set("dirty");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, delay);
  }, [flush]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => { if (statusRef.current !== "saved") e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => { window.removeEventListener("beforeunload", warn); flush(); };
  }, [flush]);

  const latest = useRef<BuilderModel | null>(null);
  function commitName() {
    const n = name.trim();
    if (!n) { setName(savedName.current); return; }
    if (n !== savedName.current) queue({ name: n }, 0);
  }
  const [history, setHistory] = useState({ canUndo: false, canRedo: false });
  const [note, setNote] = useState(""), [done, setDone] = useState(""), [busy, setBusy] = useState(false);
  const [quality, setQualityState] = useState<Quality>("1k");   // (the texture quality of the export: 1K, or 2K where the materials have 2K maps)
  useEffect(() => { try { if (localStorage.getItem("builder.quality") === "2k") setQualityState("2k"); } catch { /* no storage */ } }, []);
  const setQuality = (q: Quality) => { setQualityState(q); try { localStorage.setItem("builder.quality", q); } catch { /* no storage */ } };
  /** The i3d and the atlas in a zip (a prop is put in a game by a mod: Mods). */
  async function download() {
    if (!latest.current && !project) return;
    setNote("");
    const data = latest.current ?? project!.data;
    const stem = (name || "prop").replace(/[^\w-]+/g, "_");
    const out = exportI3dAtlas(data, { name: stem, width: quality === "2k" ? 2048 : 1024 });
    if (!out.layout.fits) { setNote("The textures are too many or too big for one atlas (at most 4096 pixels high). Use fewer textures."); return; }
    let blob: Blob, file: string;
    try {
      // a zip with the i3d and the atlas beside it: the materials' textures are put together into one picture (atlas.mjs)
      const dds = await atlasPictures(out.layout, out.textures, quality), names = atlasFiles(stem, out.layout.weather);
      const { default: JSZip } = await import("jszip"), zip = new JSZip();
      zip.file(stem + ".i3d", out.i3d); if (out.shapes) zip.file(stem + ".i3d.shapes", out.shapes);
      for (const k of ["diffuse", "normal", "specular"] as const) zip.file(names[k], dds[k]);
      if (names.mask && dds.mask) zip.file(names.mask, dds.mask);   // (dirt and moss: the mask the game's shader reads)
      if (names.rust && dds.rust) zip.file(names.rust, dds.rust);   // (rust: its picture, in place of the game's dirt or moss one)
      blob = await zip.generateAsync({ type: "blob" }); file = stem + ".zip";
    } catch (e) { setNote(e instanceof Error ? e.message : "Couldn’t make the file."); return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = file;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  /** The prop as an item in My items (buildings can place it): i3d, shapes, the atlas and a preview .obj. Saved again, it replaces the item it was saved as. */
  async function saveItem() {
    if (!latest.current && !project) return;
    setNote(""); setDone("");
    try {
      const item = makeItem(latest.current ?? project!.data, { name: name || "prop", width: quality === "2k" ? 2048 : 1024 });
      if (!item.layout.fits) { setNote("The textures are too many or too big for one atlas (at most 4096 pixels high). Use fewer textures."); return; }
      const dds = await atlasPictures(item.layout, item.textures, quality), form = new FormData();
      form.append("name", name || "Prop");
      form.append("meta", JSON.stringify(item.meta));
      for (const [file, data] of item.files) if (data) form.append("files", new Blob([data as BlobPart]), file);
      for (const k of ["diffuse", "normal", "specular"] as const) form.append("files", new Blob([dds[k] as BlobPart]), item.pictures[k]);
      if (item.pictures.mask && dds.mask) form.append("files", new Blob([dds.mask as BlobPart]), item.pictures.mask);
      if (item.pictures.rust && dds.rust) form.append("files", new Blob([dds.rust as BlobPart]), item.pictures.rust);
      // an item saved before is given the new files (it keeps its id, so buildings that placed it keep it); if it is gone, a new one is made
      const before = ((latest.current ?? project!.data) as BuilderModel).item?.id;
      let replaced = false;
      if (before) {
        try { await api.replaceAsset(before, form); replaced = true; } catch (e) { if (!(e instanceof ApiError && e.status === 404)) throw e; }
      }
      if (!replaced) { const a = await api.importAsset(form); handle.current?.setItemId(a.id); }
      setDone(t(replaced ? "The item in My items is updated." : "Saved in My items."));
    } catch (e) { setNote(e instanceof Error ? e.message : "Couldn’t save the item."); }
  }
  /** The prop as a game mod and a model on the server, for the map app (it lists a prop like a building). Downloads nothing; made from the saved version, so what is unsaved is saved first. */
  async function updateMod() {
    if (!project) return;
    setNote(""); setDone(""); setBusy(true);
    const stuck = () => statusRef.current === "conflict" || statusRef.current === "error";
    try {
      for (let i = 0; i < 25 && !stuck() && (inFlight.current || pending.current.data !== undefined || pending.current.name !== undefined); i++) {
        if (inFlight.current) await new Promise(r => setTimeout(r, 200)); else await flush();
      }
      if (stuck()) { setNote(t("The prop is not saved, so the mod is not updated.")); return; }
      const pkg = await makePropPackage({
        name: name || "Prop", author: user?.name ?? "", data: (latest.current ?? project.data) as Record<string, unknown>,
        // the icon and the shop picture: a snapshot of the 3D view (the game does not load a mod without an icon)
        pictures: handle.current ? { icon: await handle.current.picture(256), store: await handle.current.picture(512) } : null,
        loadTextures: async (ids: string[]) => {
          const maps = new Map<string, TextureMaps>();
          for (const tid of ids) { try { maps.set(tid, await loadMaps(tid)); } catch { /* grey */ } }
          return maps;
        },
      });
      const { default: JSZip } = await import("jszip"), zip = new JSZip();
      for (const [path, content] of pkg.files as Map<string, string | Uint8Array>) zip.file(path, content);
      const mod = await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
      await api.putModel(id, version.current, { obj: pkg.model.obj, mtl: pkg.model.mtl, mod });
      setDone(t("The mod is updated on the server."));
    } catch (e) {
      setNote(e instanceof ApiError && e.code === "version_conflict" ? t("The prop was saved again meanwhile. Press Send to map app once more.") : e instanceof Error ? e.message : t("Couldn’t update the mod."));
    } finally { setBusy(false); }
  }
  /** The project as a .json file (projectFile.mjs): what it is made of, to keep or to read into another project. */
  function exportFile() {
    if (!latest.current && !project) return;
    setNote(""); setDone("");
    const text = projectFileText(latest.current ?? project!.data), stem = (name || "prop").replace(/[^\w-]+/g, "_");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "application/json" })); a.download = `${stem}-prop.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  /** A project file read in: it replaces the parts, materials and groups of this project (Undo brings them back). */
  async function importFile(file: File) {
    setNote(""); setDone("");
    const r = readProjectFile(await file.text());
    if (!r.ok) { setNote(t(r.error === "toonew" ? "That file was made by a newer version of the modeller than this one." : r.error === "notjson" ? "That isn’t a project file: it isn’t JSON." : "That isn’t a project file from the modeller.")); return; }
    handle.current?.replaceModel(r.model);
    const extra = [r.leftOut ? t("Parts past the limit were left out: {n}.", { n: r.leftOut }) : "", r.textures.length ? t("It uses {n} textures of your own that are not in this account, so they show grey.", { n: r.textures.length }) : ""].filter(Boolean);
    setDone([t("Project file loaded. Undo brings the old parts back."), ...extra].join(" "));
  }
  const fileInput = useRef<HTMLInputElement>(null);
  function keepMine() { version.current = conflictVersion.current; set("dirty"); flush(); }

  if (loadError || userError) {
    return (<main className="page"><p className="error" role="alert">{loadError || userError}</p><Link className="btn" href="/items#props">Back to my props</Link></main>);
  }
  return (
    <EditorShell
      user={user} back={{ href: "/items#props", label: t("Props & items"), aria: t("Back to my props") }}
      nameId="propName" nameLabel="Name" name={name} onName={setName} onCommitName={commitName} nameDisabled={!project}
      status={project ? STATUS_TEXT[status] : ""} bad={status === "error" || status === "conflict"}
      notes={<>
        {note && <span className="status bad" role="alert">{note}</span>}
        {done && <span className="status" role="status">{done}</span>}
      </>}
      actions={<>
        <label className="inline-field" title={t("The size of the textures in the download and in My items. 2K is sharper and four times the size.")}>{t("Texture quality")}
          <select value={quality} onChange={e => setQuality(e.target.value === "2k" ? "2k" : "1k")}><option value="1k">1K</option><option value="2k">2K</option></select>
        </label>
        <button type="button" disabled={!project || !history.canUndo} onClick={() => handle.current?.undo()} title={t("Undo (Ctrl+Z)")}>{t("Undo")}</button>
        <button type="button" disabled={!project || !history.canRedo} onClick={() => handle.current?.redo()} title={t("Redo (Ctrl+Y)")}>{t("Redo")}</button>
      </>}
      file={[
        { label: t("Save as item"), onClick: saveItem, disabled: !project },
        { label: t("Import project file"), onClick: () => fileInput.current?.click(), disabled: !project, title: t("Replaces the parts of this project with those of a project file made with Export project file. Undo brings the old parts back.") },
        { label: t("Export project file"), onClick: exportFile, disabled: !project, title: t("Downloads the prop as a file, to keep or to read into another project.") },
        { label: t("Send to map app"), onClick: updateMod, disabled: !project || busy, title: t("Sends the prop as it is now to the server, for the map app and other programs. Nothing is downloaded.") },
      ]}
      primary={<button type="button" className="primary" disabled={!project} onClick={() => download()}>Download i3d + atlas</button>}
    >
      <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) await importFile(f); }} />
      {status === "conflict" && (
        <div className="editor-bar" role="alert">
          <span className="status bad">This project was changed in another tab or browser.</span>
          <button type="button" onClick={() => window.location.reload()}>Load that version</button>
          <button type="button" className="primary" onClick={keepMine}>Keep my version</button>
        </div>
      )}
      {project
        ? <Builder initial={project.data} onChange={m => { latest.current = m; queue({ data: m }); }} onReady={h => { handle.current = h; }} onHistory={setHistory} />
        : <p className="loading">Loading…</p>}
    </EditorShell>
  );
}
