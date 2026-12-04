"use client";
import { t } from "@/i18n/index.mjs";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, type ProjectSummary, type Template } from "@/lib/api";
import { useUser } from "@/lib/useUser";
import { TopBar } from "@/components/TopBar";
import { confirmDialog, promptDialog } from "@/components/dialog.mjs";
import { FolderTabs } from "@/components/FolderTabs";
import { ProjectCard } from "@/components/ProjectCard";
import { useFolders } from "@/lib/useFolders";
import { PRESETS, CATEGORIES, KINDS, groupByKind } from "@/editor/model.mjs";

// A built-in design or a template the admin published (with its preview).
type Preset = { id: string; name: string; blurb: string; kind: string; category: string; settings: Record<string, unknown>; thumbnail?: string };
type Kind = { id: string; name: string; plural: string; category: string };
type Group<T> = { kind: Kind; items: T[] };
const presets = PRESETS as Preset[];
const byKind = groupByKind as <T>(list: T[], idOf: (x: T) => string | undefined) => Group<T>[];
// Groups with nothing to build yet, named under the templates.
const comingSoon = (CATEGORIES as { id: string; name: string }[])
  .filter(c => !(KINDS as Kind[]).some(k => k.category === c.id)).map(c => c.name);

/**
 * Pictures of the starting points in "New": made in the browser by an editor that is out of sight (the same picture a saved building gets),
 * one preset at a time, and kept in localStorage until the preset or this version of the pictures changes.
 */
const THUMB_KEY = "hx-preset-thumbs", THUMB_VERSION = "2";
const hashOf = (settings: unknown) => { const t = THUMB_VERSION + JSON.stringify(settings); let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return String(h); };
const FOLDED_KEY = "hx-folded-groups";
const loadThumbs = (): Record<string, { h: string; url: string }> => { try { return JSON.parse(localStorage.getItem(THUMB_KEY) || "{}"); } catch { return {}; } };
const saveThumbs = (c: Record<string, { h: string; url: string }>) => { try { localStorage.setItem(THUMB_KEY, JSON.stringify(c)); } catch { /* full or blocked: the pictures are made again next time */ } };

export default function HousesPage() {
  const router = useRouter();
  const { user, error: userError } = useUser();
  const [houses, setHouses] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // "New" is open: the templates, grouped by kind of building.
  const [choosing, setChoosing] = useState(false);
  const [templates, setTemplates] = useState<Preset[]>([]);
  // the pictures of the starting points (by id), and whether some are still being made
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [making, setMaking] = useState(false);
  // Folders and kinds that are folded up, remembered in this browser ("f:<folder>", "k:<folder>:<kind>").
  const [folded, setFolded] = useState<string[]>([]);
  useEffect(() => { try { setFolded(JSON.parse(localStorage.getItem(FOLDED_KEY) || "[]")); } catch { /* blocked: everything starts open */ } }, []);
  const fold = (key: string) => setFolded(list => {
    const next = list.includes(key) ? list.filter(k => k !== key) : [...list, key];
    try { localStorage.setItem(FOLDED_KEY, JSON.stringify(next)); } catch { /* the fold just isn't remembered */ }
    return next;
  });
  const foldButton = (key: string) => (
    <button type="button" className="fold" onClick={() => fold(key)} aria-expanded={!folded.includes(key)} title={t(folded.includes(key) ? "Expand" : "Collapse")} aria-label={t(folded.includes(key) ? "Expand" : "Collapse")}>
      <span aria-hidden="true">{folded.includes(key) ? "\u25B6" : "\u25BC"}</span>
    </button>
  );
  // The tabs of the list: the folder and the kind of building chosen ("*" = all), and the kind chosen in "New". (Props, the modeller's, are on the Items page.)
  const [folderSel, setFolderSel] = useState("*");
  const [kindSel, setKindSel] = useState("*");
  const [newType, setNewType] = useState("");

  useEffect(() => {
    if (!user) return;
    api.projects().then(setHouses).catch(e => setError(e.message));
    // templates are extras: "New" works without them
    api.templates().then(list => setTemplates(list.map((t: Template) => ({
      id: "template:" + t.id, name: t.name, blurb: t.blurb, kind: t.kind, category: "", settings: t.settings, thumbnail: t.thumbnail,
    })))).catch(() => setTemplates([]));
  }, [user]);

  useEffect(() => {
    if (!choosing) return;
    let stop = false, host: HTMLDivElement | null = null, ed: { setSettings(s: Record<string, unknown>): void; snapshot(): string | null; destroy(): void } | null = null;
    (async () => {
      const cache = loadThumbs(), have: Record<string, string> = {}, todo: Preset[] = [];
      for (const x of presets) { const c = cache[x.id]; if (c && c.h === hashOf(x.settings)) have[x.id] = c.url; else todo.push(x); }
      setThumbs(have);
      if (!todo.length) return;
      setMaking(true);
      try {
        const { createEditor } = await import("@/editor/editor.mjs");
        if (stop) return;
        host = document.createElement("div");
        host.className = "editor-host";
        host.style.cssText = "position:fixed;left:-10000px;top:0;width:2200px;height:800px;visibility:hidden;pointer-events:none";   // (wide: the 3D view is what is left beside the two panels)
        document.body.appendChild(host);
        ed = createEditor(host, { initial: todo[0].settings });
        for (const x of todo) {
          if (stop) break;
          ed.setSettings(x.settings);
          await new Promise(r => setTimeout(r, 1000));   // (the textures are painted a moment after the building is built)
          const url = stop ? null : ed.snapshot();
          if (url) { cache[x.id] = { h: hashOf(x.settings), url }; saveThumbs(cache); setThumbs(t => ({ ...t, [x.id]: url })); }
        }
      } catch { /* no pictures: the cards work without them */ } finally {
        ed?.destroy(); host?.remove();
        if (!stop) setMaking(false);
      }
    })();
    return () => { stop = true; };
  }, [choosing]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try { await action(); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
    setBusy(false);
  }

  // A preset is the settings the new project starts with; everything stays editable.
  const categoryOf = (x: Preset) => x.category || ((KINDS as Kind[]).find(k => k.id === x.kind)?.category ?? "");
  const presetGroups = (CATEGORIES as { id: string; name: string }[])
    .map(c => ({ id: c.id, name: c.name, items: [...presets, ...templates].filter(x => categoryOf(x) === c.id) }))
    .filter(g => g.items.length);
  const typeNow = presetGroups.some(g => g.id === newType) ? newType : (presetGroups[0]?.id ?? "");
  const create = (preset: Preset) => run(async () => {
    const p = await api.createProject(preset.id === "farmhouse" ? "New house" : preset.name, preset.settings);
    router.push(`/projects/${p.id}`);
  });
  const chooser = (
    <section className="presets" aria-label="New">
      <div className="presets-head">
        <h3>What do you want to build?</h3>
        <button type="button" onClick={() => setChoosing(false)}>Cancel</button>
      </div>
      <div className="starttabs sub" role="tablist" aria-label={t("Type")}>
        {presetGroups.map(g => (
          <button type="button" role="tab" key={g.id} className={"starttab" + (typeNow === g.id ? " on" : "")} aria-selected={typeNow === g.id} onClick={() => setNewType(g.id)}>
            {t(g.name)} <small>{g.items.length}</small>
          </button>
        ))}
      </div>
      {presetGroups.filter(g => g.id === typeNow).map(g => (
          <div className="grid compact" key={g.id}>
            {g.items.map(x => (
              <button type="button" className="preset" key={x.id} onClick={() => create(x)} disabled={busy}>
                {(x.thumbnail || thumbs[x.id]) ? <img src={x.thumbnail || thumbs[x.id]} alt="" /> : making && !x.id.startsWith("template:") ? <div className="thumbph" aria-hidden="true" /> : null}
                <b>{x.name}</b>
                <span>{x.blurb}</span>
              </button>
            ))}
          </div>
        ))}
      {comingSoon.length > 0 && <p className="hint">Coming soon: {comingSoon.join(", ").toLowerCase()}.</p>}
    </section>
  );
  // Duplicates come back with their data, not the list's kind.
  const kindOfHouse = (h: ProjectSummary) => h.kind ?? (("data" in h ? (h as { data: { kind?: unknown } }).data.kind : "") as string);
  const duplicate = (h: ProjectSummary) => run(async () => {
    const p = await api.duplicateProject(h.id);
    setHouses(list => [p, ...(list ?? [])]);
  });
  const rename = async (h: ProjectSummary) => {
    const name = (await promptDialog(t("New name"), h.name, { title: t("Rename"), confirm: t("Rename"), maxLength: 80 }))?.trim();
    if (!name || name === h.name) return;
    run(async () => {
      const p = await api.updateProject(h.id, { name });
      setHouses(list => (list ?? []).map(x => (x.id === p.id ? p : x)));
    });
  };
  // Folders (a map's name): the buildings are grouped under them when there are any; a building moves with the select on its card.
  const folderOf = (h: ProjectSummary) => h.folder ?? "";
  // (the folders are the app's own: the same as the mods', and one made before anything is in it is here too)
  const appFolders = useFolders(!!user, (houses ?? []).map(folderOf));
  const folders = appFolders.names;
  const move = async (h: ProjectSummary, folder: string) => {
    if (folder === folderOf(h)) return;
    run(async () => {
      const p = await api.updateProject(h.id, { folder });
      setHouses(list => (list ?? []).map(x => (x.id === p.id ? { ...x, folder: p.folder, updatedAt: p.updatedAt, version: p.version } : x)));
    });
  };
  const remove = async (h: ProjectSummary) => {
    if (!await confirmDialog(t("Delete \u201C{name}\u201D? This can\u2019t be undone.", { name: h.name }), { title: t("Delete"), confirm: t("Delete"), danger: true })) return;
    run(async () => {
      await api.deleteProject(h.id);
      setHouses(list => (list ?? []).filter(x => x.id !== h.id));
    });
  };

  // A prop is a project of the modeller (docs/PLAN_BUILDER.md): it is listed on the Items page, not here.
  const isProp = (h: ProjectSummary) => kindOfHouse(h) === "prop";
  const kindGroups = (list: ProjectSummary[]) => byKind(list, kindOfHouse).map(g => ({ id: g.kind.id, title: g.kind.plural, items: g.items }));
  const renderGroup = (g: { id: string; title: string; items: ProjectSummary[] }, scope = "") => (
          <section className="kind-group" key={g.id} aria-label={g.title}>
            <h3>{foldButton(`k:${scope}:${g.id}`)}{g.title} <small>{g.items.length}</small>
            </h3>
            {!folded.includes(`k:${scope}:${g.id}`) && <div className="grid">
              {g.items.map(h => (
                <ProjectCard key={h.id} project={h} href={`/projects/${h.id}`} folders={folders} busy={busy} onRename={() => rename(h)} onDuplicate={() => duplicate(h)} onDelete={() => remove(h)}
                  onMove={f => move(h, f)} onCreateFolder={appFolders.add} onError={setError} />
              ))}
            </div>}
          </section>
        );

  // What the tabs show: one folder, then one kind of building (a tab whose list has gone empty falls back to all).
  const inTab = (houses ?? []).filter(h => !isProp(h));
  const tabFolders = folders;   // (all the app's folders: one that nothing of this tab is in shows with 0)
  const hasLoose = inTab.some(h => !folderOf(h));
  const folderNow = folderSel === "*" || (folderSel === "" ? hasLoose && tabFolders.length > 0 : tabFolders.includes(folderSel)) ? folderSel : "*";
  const inFolder = inTab.filter(h => folderNow === "*" || folderOf(h) === folderNow);
  const groups = kindGroups(inFolder);
  const kindNow = groups.some(g => g.id === kindSel) ? kindSel : "*";
  const shown = groups.filter(g => kindNow === "*" || g.id === kindNow);
  const visible = shown.flatMap(g => g.items);
  const tabBtn = (key: string, label: string, count: number, on: boolean, set: () => void, noTranslate = false) => (
    <button type="button" role="tab" key={key} className={"starttab" + (on ? " on" : "")} aria-selected={on} onClick={set}>
      <span translate={noTranslate ? "no" : undefined}>{label}</span> <small>{count}</small>
    </button>
  );

  return (
    <>
      <TopBar user={user} />
      <main className="page">
        <div className="page-head">
          <h2>{t("Buildings")}</h2>
          <div className="head-actions">
            <button className="primary" type="button" onClick={() => setChoosing(true)} disabled={!user || busy} aria-expanded={choosing}>New</button>
          </div>
        </div>
        {!choosing && tabFolders.length > 0 && (
          <FolderTabs folders={tabFolders} now={folderNow} hasLoose={hasLoose} disabled={busy} onError={setError} onCreate={appFolders.add}
            onSelect={f => { setFolderSel(f); setKindSel("*"); }}
            count={f => (f === "*" ? inTab.length : inTab.filter(h => folderOf(h) === f).length)}
            onRename={async (from, to) => { await appFolders.rename(from, to); setHouses(l => (l ?? []).map(h => (folderOf(h) === from ? { ...h, folder: to } : h))); setFolderSel(to); }}
            onDelete={async name => { await appFolders.remove(name); setHouses(l => (l ?? []).map(h => (folderOf(h) === name ? { ...h, folder: "" } : h))); setFolderSel("*"); }} />
        )}
        {!choosing && groups.length > 1 && (
          <div className="starttabs sub" role="tablist" aria-label={t("Kinds")}>
            {tabBtn("*", t("All kinds"), inFolder.length, kindNow === "*", () => setKindSel("*"))}
            {groups.map(g => tabBtn(g.id, g.title, g.items.length, kindNow === g.id, () => setKindSel(g.id)))}
          </div>
        )}
        {(error || userError) && <p className="error" role="alert">{error || userError}</p>}
        {choosing && chooser}
        {!houses && !error && !userError && <p className="loading">Loading your buildings…</p>}
        {houses && inTab.length === 0 && !choosing && (
          <div className="empty">
            <h3>Nothing built yet</h3>
            <p className="hint">Start from a farmhouse, a hen house or a cow barn, set its size, roof, windows and colors, and export it for Giants Editor or as a game mod.</p>
            <button className="primary" type="button" onClick={() => setChoosing(true)} disabled={busy}>Build your first building</button>
          </div>
        )}
        {!choosing && houses && inTab.length > 0 && shown.map(g => renderGroup(g))}
        {!choosing && houses && inTab.length > 0 && shown.length === 0 && <p className="hint">{t("No buildings here.")}</p>}
      </main>
    </>
  );
}
