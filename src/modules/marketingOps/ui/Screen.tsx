import Link from "next/link";
import { CompassMark } from "@/shared/ui/CompassMark";
import { LocalTime } from "@/shared/ui/LocalTime";
import { buttonClassName } from "@/shared/ui/buttonStyles";
import type { MarketingContext } from "../load";
import { PERIODS } from "../period";

type Query = Record<string, string | null | undefined>;

export function withQuery(path: string, query: Query): string {
  const qs = new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => Boolean(e[1])));
  return qs.size ? `${path}?${qs}` : path;
}

/** The frame of every Marketing screen: heading, period picker, content. `keep` holds the other filters, so changing the period doesn't drop them. */
export function Screen({ title, subtitle, path, period, keep, back, children }: { title: string; subtitle: string; path: string; period?: string; keep?: Query; back?: { href: string; label: string }; children: React.ReactNode }) {
  return (
    <div className="page-container flex flex-1 flex-col gap-8 py-8 sm:py-10">
      <header className="flex flex-col gap-3">
        {back ? (
          <Link href={back.href} className="inline-flex min-h-11 items-center self-start text-[14px] text-[var(--muted)] hover:text-[var(--cream)]">
            &larr; {back.label}
          </Link>
        ) : (
          <span className="flex items-center gap-2.5">
            <CompassMark className="h-6 w-6" />
            <span className="section-eyebrow">Marketing</span>
          </span>
        )}
        <h1 className="break-words text-[clamp(32px,4vw,48px)] leading-none">{title}</h1>
        <p className="max-w-[68ch] text-[15px] leading-relaxed text-[var(--muted)]">{subtitle}</p>
      </header>
      {period ? (
        <nav aria-label="Period" className="flex flex-wrap gap-2">
          {PERIODS.map((p) => (
            <Link key={p.key} href={withQuery(path, { ...keep, days: p.key })} aria-current={p.key === period ? "page" : undefined} className={buttonClassName({ variant: p.key === period ? "primary" : "secondary" })}>
              {p.label}
            </Link>
          ))}
        </nav>
      ) : null}
      {children}
    </div>
  );
}

export function Panel({ title, note, children, className = "" }: { title?: string; note?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`glass-panel flex min-w-0 flex-col gap-5 p-5 sm:p-6 ${className}`}>
      {title ? (
        <div className="flex flex-col gap-1">
          <h2 className="text-[20px] leading-tight">{title}</h2>
          {note ? <p className="max-w-[80ch] text-[13.5px] leading-relaxed text-[var(--muted)]">{note}</p> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export const Quiet = ({ children }: { children: React.ReactNode }) => <p className="text-[14.5px] leading-relaxed text-[var(--muted)]">{children}</p>;

export const LoadFailed = () => (
  <Panel title="The figures couldn't be loaded">
    <Quiet>Reload the page. If it keeps happening, check that the Stage 54 database migration has been run.</Quiet>
  </Panel>
);

/** When the ad figures were last copied from Meta, or plainly why there are none. */
export function SyncStatus({ ctx, hasCampaigns }: { ctx: Pick<MarketingContext, "settings" | "sync">; hasCampaigns: boolean }) {
  const { settings, sync } = ctx;
  const settingsLink = (
    <Link href="/settings#marketing" className="font-semibold text-[var(--cream)] underline underline-offset-4">
      Settings
    </Link>
  );
  if (!settings.meta_key_saved_at) {
    return (
      <Notice>
        Connect Facebook ads in {settingsLink} to see spend. Until then, everything here is counted by COMPASS from the links people clicked.
      </Notice>
    );
  }
  if (sync.lastError) {
    return (
      <Notice bad>
        Facebook ad figures aren&apos;t updating. {sync.lastError} Last try: <LocalTime value={sync.lastErrorAt} />. Last synced: {sync.lastSuccessAt ? <LocalTime value={sync.lastSuccessAt} /> : "never"}. Check the connection in {settingsLink}.
      </Notice>
    );
  }
  if (!sync.lastSuccessAt) return <Notice>The first copy of the Facebook ad figures is on its way. Reload in a few minutes.</Notice>;
  if (!hasCampaigns) return <Notice>Facebook ads are connected, but no campaign is ticked as VERUS Operating Partners. Tick yours in {settingsLink}. Last synced: <LocalTime value={sync.lastSuccessAt} />.</Notice>;
  return (
    <p className="text-[13.5px] text-[var(--muted)]">
      Last synced with Facebook ads: <LocalTime value={sync.lastSuccessAt} />
    </p>
  );
}

function Notice({ bad, children }: { bad?: boolean; children: React.ReactNode }) {
  return (
    <p role={bad ? "alert" : undefined} className={`rounded-[14px] border-l-4 bg-[var(--surface)] px-4 py-3 text-[14.5px] leading-relaxed ${bad ? "border-[var(--red)]!" : "border-[var(--gold)]!"}`}>
      {children}
    </p>
  );
}

/** Which steps are real records from before Stage 54, and which only exist since. Shown while the period reaches back that far. */
export function TrackingNote({ ctx }: { ctx: Pick<MarketingContext, "settings" | "range"> }) {
  const started = ctx.settings.tracking_started_at;
  if (ctx.range.from !== null && ctx.range.from > started.slice(0, 10)) return null;
  return (
    <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">
      Live funnel tracking began <LocalTime value={started} />. Visits, forms and calls from before then come from existing records; assessment starts, answers of people who didn&apos;t finish, result views and booking clicks weren&apos;t recorded until then.
    </p>
  );
}
