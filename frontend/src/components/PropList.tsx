"use client";
// The props (what is made in the modeller) on the Items page: folder tabs and a card for each, as the list of buildings. A prop opens in the modeller.
import { useState } from "react";
import { api, type ProjectSummary } from "@/lib/api";
import { t } from "@/i18n/index.mjs";
import { confirmDialog, promptDialog } from "@/components/dialog.mjs";
import { useFolders } from "@/lib/useFolders";
import { folderView } from "@/lib/folders.mjs";
import { FolderTabs } from "./FolderTabs";
import { ProjectCard } from "./ProjectCard";

export function PropList({ user, props, setProps, onError }: {
  user: unknown;
  /** The user's props, or null while they load. */
  props: ProjectSummary[] | null;
  setProps: (update: (list: ProjectSummary[] | null) => ProjectSummary[]) => void;
  onError: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [folderSel, setFolderSel] = useState("*");
  const appFolders = useFolders(!!user, (props ?? []).map(p => p.folder));
  const folders = appFolders.names, list = props ?? [], view = folderView(list, folders, folderSel);
  async function run(action: () => Promise<void>) {
    setBusy(true); onError("");
    try { await action(); } catch (e) { onError(e instanceof Error ? e.message : "Something went wrong."); }
    setBusy(false);
  }
  const rename = async (p: ProjectSummary) => {
    const name = (await promptDialog(t("New name"), p.name, { title: t("Rename"), confirm: t("Rename"), maxLength: 80 }))?.trim();
    if (!name || name === p.name) return;
    run(async () => { const got = await api.updateProject(p.id, { name }); setProps(l => (l ?? []).map(x => (x.id === got.id ? got : x))); });
  };
  const duplicate = (p: ProjectSummary) => run(async () => { const got = await api.duplicateProject(p.id); setProps(l => [got, ...(l ?? [])]); });
  const move = (p: ProjectSummary, folder: string) => {
    if (folder === (p.folder ?? "")) return;
    run(async () => {
      const got = await api.updateProject(p.id, { folder });
      setProps(l => (l ?? []).map(x => (x.id === got.id ? { ...x, folder: got.folder, updatedAt: got.updatedAt, version: got.version } : x)));
    });
  };
  const remove = async (p: ProjectSummary) => {
    if (!await confirmDialog(t("Delete “{name}”? This can’t be undone.", { name: p.name }), { title: t("Delete"), confirm: t("Delete"), danger: true })) return;
    run(async () => { await api.deleteProject(p.id); setProps(l => (l ?? []).filter(x => x.id !== p.id)); });
  };
  if (!props) return <p className="loading">{t("Loading your props…")}</p>;
  if (list.length === 0) {
    return (
      <div className="empty">
        <h3>{t("No props yet")}</h3>
        <p className="hint">{t("A prop is a free-form object made of boxes and cylinders: a sign, a bike stand ... Choose New prop to make one in the modeller.")}</p>
      </div>
    );
  }
  return (
    <>
      {folders.length > 0 && (
        <FolderTabs folders={folders} now={view.now} hasLoose={view.hasLoose} disabled={busy} onError={onError} onSelect={setFolderSel} onCreate={appFolders.add}
          count={f => (f === "*" ? list.length : list.filter(p => (p.folder ?? "") === f).length)}
          onRename={async (from, to) => { await appFolders.rename(from, to); setProps(l => (l ?? []).map(p => (p.folder === from ? { ...p, folder: to } : p))); setFolderSel(to); }}
          onDelete={async name => { await appFolders.remove(name); setProps(l => (l ?? []).map(p => (p.folder === name ? { ...p, folder: "" } : p))); setFolderSel("*"); }} />
      )}
      <div className="grid">
        {view.shown.map(p => (
          <ProjectCard key={p.id} project={p} href={`/builder/${p.id}`} folders={folders} busy={busy} onRename={() => rename(p)} onDuplicate={() => duplicate(p)} onDelete={() => remove(p)}
            onMove={f => move(p, f)} onCreateFolder={appFolders.add} onError={onError} />
        ))}
      </div>
    </>
  );
}
