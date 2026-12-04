"use client";
// The File menu in the sub-bar of an editor: what is done with the whole thing (backup, send to the map app, save as item, delete). The same words and
// the same place on the building, the prop and the mod (docs/DESIGN.md "Editor pages").
import { useEffect, useRef, useState } from "react";
import { t } from "@/i18n/index.mjs";

export interface FileItem {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  /** Red text; the item asks for its own confirmation. Put last. */
  danger?: boolean;
}

export function FileMenu({ items }: { items: FileItem[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <div className="menu-wrap" ref={box}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(o => !o)}>{t("File")} ▾</button>
      {open && (
        <div className="menu" role="menu">
          {items.map(it => (
            <button type="button" key={it.label} role="menuitem" className={"menu-item" + (it.danger ? " danger" : "")} disabled={it.disabled} title={it.title}
              onClick={() => { setOpen(false); it.onClick(); }}>{it.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}
