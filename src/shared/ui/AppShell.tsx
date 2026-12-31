"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/shared/supabase/client";
import { activeKey, NOT_BUILT_GROUP, type NavEntry } from "@/shared/nav";
import { Badge } from "./Badge";
import { cn } from "./cn";

/** A section heading in the menu. .section-label is unlayered CSS, so what differs from it needs the "!". */
const HEADING = "section-label px-3 text-[13px]! font-bold! text-[var(--accent-text)]!";

function NavLinks({ entries, active, onGo }: { entries: NavEntry[]; active: string | null; onGo: () => void }) {
  return entries.map((entry) => (
    <Link
      key={entry.key}
      href={entry.href}
      onClick={onGo}
      aria-current={entry.key === active ? "page" : undefined}
      className={cn(
        "focus-ring flex min-h-11 items-center rounded-[10px] px-3 text-[14px] font-medium transition-colors lg:min-h-9",
        entry.key === active ? "bg-[var(--surface-strong)] text-[var(--text)] shadow-[inset_3px_0_0_var(--mark)]" : "text-[var(--muted)] hover:bg-[var(--surface)] hover:text-[var(--text)]"
      )}
    >
      {entry.label}
    </Link>
  ));
}

export function AppShell({
  navEntries,
  brand,
  userName,
  roleLabel,
  banner,
  children,
}: {
  navEntries: NavEntry[];
  brand: React.ReactNode;
  userName: string;
  roleLabel: string;
  banner?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [navOpen, setNavOpen] = useState(false);
  const active = activeKey(navEntries, pathname);
  const notBuilt = navEntries.filter((e) => e.group === NOT_BUILT_GROUP);
  const groups = [...new Set(navEntries.map((e) => e.group))].filter((g) => g !== NOT_BUILT_GROUP);
  const close = () => setNavOpen(false);

  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setNavOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [navOpen]);

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="app flex min-h-screen">
      {navOpen ? <div onClick={close} className="fixed inset-0 z-40 bg-[color-mix(in_srgb,var(--ground)_75%,transparent)] lg:hidden" aria-hidden="true" /> : null}

      {/* Beside the page from lg up; below that, a panel that slides in from the left. */}
      <aside
        id="app-menu"
        className={cn(
          "z-50 flex h-dvh w-[272px] shrink-0 flex-col border-r border-[var(--hairline)] bg-[var(--ground)]",
          "max-lg:fixed max-lg:inset-y-0 max-lg:left-0 max-lg:max-w-[85vw] max-lg:transition-[transform,visibility] max-lg:duration-200",
          "lg:sticky lg:top-0 lg:w-[248px]",
          navOpen ? "max-lg:translate-x-0" : "max-lg:invisible max-lg:-translate-x-full"
        )}
      >
        <div className="flex h-[61px] shrink-0 items-center justify-between border-b border-[var(--hairline)] px-5">
          <Link href="/dashboard" onClick={close} aria-label="COMPASS dashboard" className="focus-ring rounded-[8px]">
            {brand}
          </Link>
          <button type="button" onClick={close} aria-label="Close menu" className="focus-ring -mr-2 flex h-11 w-11 items-center justify-center rounded-full text-[var(--muted)] hover:text-[var(--text)] lg:hidden">
            <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" aria-hidden="true">
              <path d="M5 5L15 15M15 5L5 15" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <nav aria-label="COMPASS" className="flex flex-1 flex-col divide-y divide-[var(--hairline)] overflow-y-auto px-3 pb-4">
          {groups.map((group) => {
            const entries = navEntries.filter((e) => e.group === group);
            return (
              <div key={group} className="flex flex-col gap-0.5 pb-4 pt-5">
                <p className={cn(HEADING, "pb-1.5")}>{group}</p>
                <NavLinks entries={entries} active={active} onGo={close} />
              </div>
            );
          })}
          {notBuilt.length ? (
            <details open={notBuilt.some((e) => e.key === active)} className="group pb-4 pt-3">
              <summary className={cn(HEADING, "focus-ring flex min-h-11 cursor-pointer list-none items-center justify-between rounded-[10px] hover:text-[var(--text)]! [&::-webkit-details-marker]:hidden")}>
                {NOT_BUILT_GROUP}
                <span aria-hidden="true" className="transition-transform group-open:rotate-90">
                  ›
                </span>
              </summary>
              <div className="flex flex-col gap-0.5 pt-1">
                <NavLinks entries={notBuilt} active={active} onGo={close} />
              </div>
            </details>
          ) : null}
        </nav>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--hairline)] px-5 py-3">
          <div className="min-w-0">
            <p className="truncate text-[14px] font-medium text-[var(--text)]">{userName}</p>
            <p className="text-[12.5px] text-[var(--muted)]">{roleLabel}</p>
          </div>
          <button type="button" onClick={handleLogout} className="focus-ring min-h-11 shrink-0 rounded-[8px] px-2 text-[14px] font-medium text-[var(--muted)] hover:text-[var(--text)]">
            Log out
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 h-[61px] border-b border-[var(--hairline)] bg-[var(--ground)]">
          <div className="page-container flex h-full items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setNavOpen(true)}
                aria-label="Open menu"
                aria-expanded={navOpen}
                aria-controls="app-menu"
                className="focus-ring -ml-3 flex h-11 w-11 items-center justify-center rounded-full text-[var(--text)] lg:hidden"
              >
                <svg viewBox="0 0 20 20" className="h-5 w-5" fill="none" aria-hidden="true">
                  <path d="M3 5.5H17M3 10H17M3 14.5H17" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              </button>
              <span className="section-label text-[var(--text)]!">COMPASS</span>
            </div>
            <span className="uppercase tracking-[0.06em]">
              <Badge tone="accent">{roleLabel}</Badge>
            </span>
          </div>
        </header>

        {banner}

        <main className="flex min-w-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
