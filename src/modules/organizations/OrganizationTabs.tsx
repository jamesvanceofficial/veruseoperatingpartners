"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/ui/cn";
import { visibleTabs } from "./tabs";

export function OrganizationTabs({ orgId, staff }: { orgId: string; staff: boolean }) {
  const pathname = usePathname();
  const base = `/organizations/${orgId}`;

  return (
    <nav aria-label="Company sections" className="-mx-1 flex gap-1 overflow-x-auto border-b border-[var(--hairline)] px-1 pb-px">
      {visibleTabs(staff).map((tab) => {
        const href = tab.slug ? `${base}/${tab.slug}` : base;
        const active = pathname === href;
        return (
          <Link
            key={tab.slug || "overview"}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "focus-ring flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-t-[8px] px-3 text-[14px] font-medium",
              active
                ? "text-[var(--text)] shadow-[inset_0_-2px_0_var(--mark)]"
                : "text-[var(--muted)] hover:text-[var(--text)]"
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
