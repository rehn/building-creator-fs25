"use client";
import Link from "next/link";
import type { ChangeEvent, ReactNode } from "react";
import type { User } from "@/lib/api";
import { FileMenu, type FileItem } from "./FileMenu";
import { TopBar } from "./TopBar";

/**
 * The frame of the pages where one thing is edited (a building, a prop, a mod): the top bar, then the sub-bar (back to the list, the name, what is
 * saved, the page's own buttons, the File menu and the primary one), then the page's work area, which fills what is left of the window. docs/DESIGN.md "Editor pages".
 */
export function EditorShell({ user, back, nameId, nameLabel, name, onName, onCommitName, nameDisabled = false, status, bad = false, notes, actions, file, primary, children }: {
  user: User | null;
  /** The list this thing is in: where "‹ …" goes, the words after the arrow and what a screen reader says. */
  back: { href: string; label: string; aria: string };
  nameId: string;
  nameLabel: string;
  name: string;
  onName: (value: string) => void;
  onCommitName: () => void;
  nameDisabled?: boolean;
  /** What the sub-bar says about saving, and whether that is a problem. */
  status: string;
  bad?: boolean;
  /** More short messages after the status. */
  notes?: ReactNode;
  /** The page's own buttons (Undo and Redo), at the end of the sub-bar. */
  actions?: ReactNode;
  /** The File menu after them: what is done with the whole thing. Left out when empty. */
  file?: FileItem[];
  /** The one primary button, last. */
  primary?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="editor-page">
      <TopBar user={user} />
      <div className="editor-bar">
        <Link className="btn back" href={back.href} aria-label={back.aria}>‹ {back.label}</Link>
        <label className="sr" htmlFor={nameId}>{nameLabel}</label>
        <input
          id={nameId} className="name" value={name} maxLength={100} disabled={nameDisabled}
          onChange={(e: ChangeEvent<HTMLInputElement>) => onName(e.target.value)} onBlur={onCommitName}
          onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
        />
        <span className={"status" + (bad ? " bad" : "")} role="status">{status}</span>
        {notes}
        {actions}
        {file && file.length > 0 && <FileMenu items={file} />}
        {primary}
      </div>
      {children}
    </div>
  );
}
