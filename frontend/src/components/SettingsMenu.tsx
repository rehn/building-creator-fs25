"use client";
// The account menu (person icon) in the top bar: what is not about the work itself (language, API access, admin, log out, version), in one menu (docs/DESIGN.md 4.1).
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LanguageSelect } from "./LanguageSelect";
import { Version } from "./Version";
import { api, type User } from "@/lib/api";

export function SettingsMenu({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const path = usePathname();
  const router = useRouter();
  async function logout() {
    try { await api.logout(); } finally { router.replace("/login"); }
  }
  useEffect(() => { setOpen(false); }, [path]);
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
      <button type="button" className="iconbtn" aria-haspopup="true" aria-expanded={open} aria-label="Account" title="Account" onClick={() => setOpen(o => !o)}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21a8 8 0 0 1 16 0" />
        </svg>
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="menu-head" translate="no">{user.name}</div>
          <label className="menu-row"><span>Language</span><LanguageSelect /></label>
          <Link className="menu-item" role="menuitem" href="/api-access" aria-current={path.startsWith("/api-access") ? "page" : undefined}>API</Link>
          {user.isAdmin && <Link className="menu-item" role="menuitem" href="/admin" aria-current={path.startsWith("/admin") ? "page" : undefined}>Admin</Link>}
          <button type="button" className="menu-item" role="menuitem" onClick={logout}>Log out</button>
          <div className="menu-foot"><Version /></div>
        </div>
      )}
    </div>
  );
}
