"use client";
import { useRef, type DragEvent, type MouseEvent, type ReactNode } from "react";
import { t } from "@/i18n/index.mjs";

/**
 * One row of a tree in the left panel (the mod's, the modeller's): fold button, the name as a button that chooses it, then what the row may have after it (a warning, "+ Add").
 * The same markup and classes (`.tree .tnode .caret .tbtn`) as the building's tree in editor.mjs, so all the trees look and behave alike (docs/DESIGN.md "Editor pages").
 */
/** The text field that takes the place of a row's name while it is renamed. */
function RenameField({ value, commit, cancel }: { value: string; commit: (name: string) => void; cancel: () => void }) {
  const done = useRef(false);   // (Enter and then leaving the field must not both count)
  const finish = (ok: boolean, text: string) => { if (done.current) return; done.current = true; if (ok) commit(text); else cancel(); };
  return (
    <input className="trename" type="text" autoFocus defaultValue={value} translate="no" maxLength={60} aria-label={t("Name")}
      onFocus={e => e.currentTarget.select()} onClick={e => e.stopPropagation()}
      onKeyDown={e => { if (e.key === "Enter") finish(true, e.currentTarget.value); else if (e.key === "Escape") { e.stopPropagation(); finish(false, ""); } }}
      onBlur={e => finish(true, e.currentTarget.value)} />
  );
}

export function TreeRow({ depth, label, on, onChoose, folded, onFold, hint, strong, lead, warn, add, addDisabled, onMenu, dnd, eye, rename }: {
  depth: number; label: string; on: boolean; onChoose: (e: MouseEvent<HTMLButtonElement>) => void;
  /** Has rows under it: `folded` says whether they are hidden, `onFold` shows or hides them. */
  folded?: boolean; onFold?: () => void;
  hint?: string; strong?: boolean;
  /** Something before the name (a colour swatch). */
  lead?: ReactNode;
  warn?: string; add?: () => void; addDisabled?: boolean;
  /** A right click on the row (the page shows its own menu there). */
  onMenu?: (e: MouseEvent<HTMLLIElement>) => void;
  /** An eye after the name that hides or shows what the row stands for (the modeller's parts and groups): `hidden` is how it is now. */
  eye?: { hidden: boolean; onToggle: () => void };
  /** Renaming in place (the modeller): a double click on the name calls `start`; while `editing` the name is a text field (Enter or leaving it keeps the text, Escape drops it). */
  rename?: { editing: boolean; start: () => void; commit: (name: string) => void; cancel: () => void };
  /** Drag and drop on the row (the modeller drags parts into groups): the row can be dragged, and something can be dropped on it. */
  dnd?: { draggable?: boolean; onDragStart?: (e: DragEvent<HTMLLIElement>) => void; onDragOver?: (e: DragEvent<HTMLLIElement>) => void; onDrop?: (e: DragEvent<HTMLLIElement>) => void };
}) {
  return (
    <li className={"tnode" + (strong ? " t-main" : "")} style={{ ["--d" as string]: depth }} onContextMenu={onMenu} {...dnd}>
      {onFold ? <button type="button" className="caret" aria-label={folded ? t("Unfold") : t("Fold")} aria-expanded={!folded} onClick={onFold}>{folded ? "▸" : "▾"}</button> : <span className="caret" aria-hidden="true" />}
      {rename?.editing ? (
        <span className="tbtn tbtn-edit">{lead}<RenameField value={label} commit={rename.commit} cancel={rename.cancel} /></span>
      ) : (
        <button type="button" className="tbtn" aria-pressed={on} onClick={e => onChoose(e)} onDoubleClick={rename ? rename.start : undefined} title={rename ? t("Double click to rename") : undefined}>{lead}<span translate="no">{label}</span>{hint && <small> {hint}</small>}</button>
      )}
      {warn && <span className="twarn" role="img" tabIndex={0} title={warn} aria-label={warn}>⚠</span>}
      {eye && (
        <button type="button" className="linklike teye" aria-pressed={!eye.hidden} aria-label={eye.hidden ? t("Show") : t("Hide")} title={eye.hidden ? t("Show") : t("Hide")} onClick={eye.onToggle}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z" /><circle cx="12" cy="12" r="3" />{eye.hidden && <path d="M3 3l18 18" />}
          </svg>
        </button>
      )}
      {add && <button type="button" className="linklike tadd" onClick={add} disabled={addDisabled}>{t("+ Add")}</button>}
    </li>
  );
}
