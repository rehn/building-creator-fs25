"use client";
// The row of folder tabs over a list (docs/DESIGN.md 4.3): All folders, one tab for each folder, Not in a folder, New folder…, and Rename/Delete for the one that is shown.
// The same row on the lists of buildings, mods, items and textures; the page keeps which tab is chosen and what its list holds.
import { t } from "@/i18n/index.mjs";
import { askFolderName, FolderSelect } from "./FolderSelect";
import { FolderActions } from "./FolderActions";

export { FolderSelect };

export function FolderTabs({ folders, now, hasLoose, count, onSelect, onCreate, onRename, onDelete, onError, disabled }: {
  folders: string[];
  /** The tab that is shown: "*" all, "" no folder, or a folder (folderView). */
  now: string;
  hasLoose: boolean;
  /** How many the list holds in a folder, "*" for all, "" for none. */
  count: (folder: string) => number;
  onSelect: (folder: string) => void;
  onCreate: (name: string) => Promise<void>;
  onRename: (from: string, to: string) => Promise<void>;
  onDelete: (name: string) => Promise<void>;
  onError: (message: string) => void;
  disabled?: boolean;
}) {
  const tab = (key: string, label: string, n: number, on: boolean, set: () => void, noTranslate = false) => (
    <button type="button" role="tab" key={key} className={"starttab" + (on ? " on" : "")} aria-selected={on} onClick={set}>
      <span translate={noTranslate ? "no" : undefined}>{label}</span> <small>{n}</small>
    </button>
  );
  return (
    <div className="starttabs sub" role="tablist" aria-label={t("Folders")}>
      {tab("*", t("All folders"), count("*"), now === "*", () => onSelect("*"))}
      {folders.map(f => tab("f:" + f, f, count(f), now === f, () => onSelect(f), true))}
      {hasLoose && tab("", t("Not in a folder"), count(""), now === "", () => onSelect(""))}
      <button type="button" className="starttab link" onClick={async () => {
        const name = await askFolderName();
        if (!name) return;
        try { await onCreate(name); onSelect(name); } catch (e) { onError((e as Error).message); }
      }}>{t("New folder…")}</button>
      {now !== "*" && now !== "" && (
        <FolderActions folder={now} disabled={disabled} onError={onError} onRename={to => onRename(now, to)} onDelete={() => onDelete(now)} />
      )}
    </div>
  );
}
