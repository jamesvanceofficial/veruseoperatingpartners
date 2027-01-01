import Link from "next/link";
import { Stat } from "@/shared/ui/Stat";
import { Badge, type Tone } from "@/shared/ui/Badge";
import { cn } from "@/shared/ui/cn";
import { formatMoney } from "@/shared/format";
import { STATE_LABELS, type Cell, type Split, type State } from "../rules";
import { CsvButton } from "./CsvButton";

export const money = (n: number | null): string => (n === null ? "—" : formatMoney(n));
export const percent = (n: number | null): string => (n === null ? "—" : `${n}%`);
const subs = (n: number) => `${n} subscription${n === 1 ? "" : "s"}`;

const STATE_TONE: Record<State, Tone> = { paying: "green", trial: "yellow", past_due: "red", cancelled: "neutral" };
export const StateBadge = ({ state }: { state: State | null }) => (state ? <Badge tone={STATE_TONE[state]}>{STATE_LABELS[state]}</Badge> : <Badge>One-off work</Badge>);

/** Recurring revenue is always these three figures side by side, never one total. */
export function ThreeWaySplit({ split, href }: { split: Split; href?: string }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
      <Stat label="Paying now, a month" value={money(split.paying.monthly)} hint={subs(split.paying.count)} tone="accent" href={href} />
      <Stat label="In trial, not yet paying" value={money(split.trial.monthly)} hint={`${subs(split.trial.count)}. What they would pay a month if they stay.`} href={href} />
      <Stat label="Past due" value={money(split.past_due.monthly)} hint={`${subs(split.past_due.count)}. Owed a month, not received.`} tone={split.past_due.count ? "red" : "neutral"} href={href} />
    </div>
  );
}

export function Block({ id, title, note, csv, actions, children }: { id?: string; title: string; note?: React.ReactNode; csv?: { name: string; rows: Cell[][] }; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="flex scroll-mt-24 flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[20px] leading-tight text-[var(--text)]">{title}</h2>
          {note ? <p className="mt-1 max-w-[90ch] text-[14px] text-[var(--muted)]">{note}</p> : null}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {actions}
          {csv ? <CsvButton {...csv} /> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

/** Links that switch what the page shows, one marked. */
export function Tabs({ label, tabs }: { label: string; tabs: { href: string; label: string; active: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1 self-start rounded-[14px] border border-[var(--hairline)] p-1">
      {tabs.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.active ? "page" : undefined} className={cn("focus-ring flex min-h-11 items-center rounded-[10px] px-3.5 text-[14px] font-medium lg:min-h-11", t.active ? "bg-[color-mix(in_srgb,var(--mark)_16%,transparent)] text-[var(--accent-text)]" : "text-[var(--muted)] hover:text-[var(--text)]")}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

export const NotLoaded = () => <p className="text-[14px] text-[var(--muted)]">Finance couldn&apos;t be loaded. Reload the page to try again.</p>;
