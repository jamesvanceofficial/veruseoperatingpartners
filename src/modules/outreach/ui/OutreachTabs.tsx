import Link from "next/link";
import { buttonClassName } from "@/shared/ui/buttonStyles";

const TABS = [
  { key: "campaigns", label: "Campaigns", href: "/marketing/outreach" },
  { key: "prospects", label: "Prospects", href: "/marketing/outreach/prospects" },
  { key: "import", label: "Import", href: "/marketing/outreach/import" },
] as const;

export function OutreachTabs({ now }: { now: (typeof TABS)[number]["key"] }) {
  return (
    <nav aria-label="Outreach" className="flex flex-wrap gap-2">
      {TABS.map((t) => (
        <Link key={t.key} href={t.href} aria-current={t.key === now ? "page" : undefined} className={buttonClassName({ variant: t.key === now ? "primary" : "secondary" })}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export const LockNote = ({ lock }: { lock: string | null }) => (lock ? <p className="rounded-[14px] border-l-4 border-[var(--mark)]! bg-[var(--surface)] px-4 py-3 text-[14.5px] leading-relaxed">{lock}</p> : null);
