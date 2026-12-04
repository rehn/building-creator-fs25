"use client";
// The card of a building or a prop in a list (docs/DESIGN.md 4.4): the picture and the name open it; Rename, Duplicate, Delete, and a choice of folder.
import Link from "next/link";
import { t } from "@/i18n/index.mjs";
import { edited } from "@/lib/edited";
import type { ProjectSummary } from "@/lib/api";
import { FolderSelect } from "./FolderSelect";

export function ProjectCard({ project: h, href, folders, busy, onRename, onDuplicate, onDelete, onMove, onCreateFolder, onError }: {
  project: ProjectSummary;
  /** Where it opens: the building's editor or the modeller. */
  href: string;
  folders: string[];
  busy: boolean;
  onRename: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (folder: string) => void;
  onCreateFolder: (name: string) => Promise<void>;
  onError: (message: string) => void;
}) {
  return (
    <article className="house">
      <Link className="thumb" href={href} aria-label={t("Open {name}", { name: h.name })}>
        {h.thumbnail
          ? <img src={h.thumbnail} alt="" />
          : <span className="none">No preview yet</span>}
      </Link>
      <div className="info">
        <Link className="name" translate="no" href={href}>{h.name}</Link>
        <small>{edited(h.updatedAt)}</small>
        <div className="actions">
          <button type="button" onClick={onRename} disabled={busy}>Rename</button>
          <button type="button" onClick={onDuplicate} disabled={busy}>Duplicate</button>
          <button type="button" className="danger" onClick={onDelete} disabled={busy}>Delete</button>
        </div>
        <FolderSelect className="move" value={h.folder ?? ""} folders={folders} onChoose={onMove} onCreate={onCreateFolder} onError={onError} disabled={busy} label={t("Move {name} to a folder", { name: h.name })} />
      </div>
    </article>
  );
}
