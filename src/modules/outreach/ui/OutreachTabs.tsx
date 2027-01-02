import Link from "next/link";
import { NOT_SET_UP } from "../provider";
import { buttonClassName } from "@/shared/ui/buttonStyles";

const TABS = [
  { key: "campaigns", label: "Campaigns", href: "/marketing/outreach" },
  { key: "lists", label: "Lists", href: "/marketing/outreach/lists" },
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

/** What Launch will do, and who it comes from. */
export const SendingNote = ({ from }: { from: string | null }) => (
  <p className="rounded-[14px] border-l-4 border-[var(--mark)]! bg-[var(--surface)] px-4 py-3 text-[14.5px] leading-relaxed">
    {from ? (
      <>
        <strong className="font-semibold">Sending is ready.</strong> Emails go out from <span className="break-all">{from}</span>. Replies come to your inbox: open the prospect and press Replied to stop their emails.
      </>
    ) : (
      NOT_SET_UP
    )}
  </p>
);
