"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { User } from "@/lib/api";
import { inFrame } from "@/lib/frameParent.mjs";
import { AppSwitch } from "./AppSwitch";
import { Brand } from "./Brand";
import { LanguageSelect } from "./LanguageSelect";
import { SettingsMenu } from "./SettingsMenu";
import { Version } from "./Version";

// The work (buildings, mods, items, textures) as buttons; everything about the account (language, API, admin, log out) is behind the person icon (SettingsMenu).
const NAV: [string, string][] = [["/", "Buildings"], ["/mods", "Mods"], ["/items", "Props & items"], ["/textures", "Textures"]];

export function TopBar({ user }: { user: User | null }) {
  const path = usePathname();
  // (AppConfig shows the pages only after the browser has started them, so there is no server-made bar to differ from.)
  if (inFrame()) return null;
  const on = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  // Logged in: three zones, so the eye finds the pages in the middle (the brand and app switch left, the account menu right).
  if (!user) return (
    <header className="topbar">
      <Brand />
      <LanguageSelect />
      <Version />
    </header>
  );
  return (
    <header className="topbar three">
      <div className="tb-left"><Brand /><AppSwitch /></div>
      <nav className="tb-nav" aria-label="Main">
        {NAV.map(([href, label]) => (
          <Link key={href} className={"btn" + (on(href) ? " current" : "")} href={href} aria-current={on(href) ? "page" : undefined}>{label}</Link>
        ))}
      </nav>
      <div className="tb-right"><SettingsMenu user={user} /></div>
    </header>
  );
}
