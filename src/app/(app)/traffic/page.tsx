import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { getSessionUser, getMyProfile } from "@/shared/session";
import { isVerusStaff } from "@/shared/roles";
import { getTrafficReport, type TrafficReport } from "@/modules/automation/data";
import { getAutomationSettings } from "@/modules/automation/settings";
import { VisitorsChart } from "@/modules/automation/VisitorsChart";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageShell } from "@/shared/ui/PageShell";
import { Stat } from "@/shared/ui/Stat";
import { Table } from "@/shared/ui/Table";
import { buttonClassName } from "@/shared/ui/buttonStyles";
import { LocalTime } from "@/shared/ui/LocalTime";
import { formatNumber } from "@/shared/format";

const PERIODS = [7, 30, 90];

const rate = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : "—");
const plural = (n: number, word: string) => `${formatNumber(n)} ${word}${n === 1 ? "" : "s"}`;

/** Stage 50 — VERUS staff only. Every figure is counted from our own page views, leads and bookings. */
export default async function TrafficPage({ searchParams }: { searchParams: Promise<{ days?: string | string[] }> }) {
  const user = await getSessionUser();
  const profile = user ? await getMyProfile(user.id) : null;
  if (profile?.status !== "ok" || !isVerusStaff(profile.profile.role)) notFound();

  const asked = Number((await searchParams).days);
  const days = PERIODS.includes(asked) ? asked : 30;

  let report: TrafficReport | null = null;
  let timeZone = "";
  try {
    const supabase = await createServerSupabase();
    timeZone = (await getAutomationSettings(supabase)).booking_time_zone;
    report = await getTrafficReport(supabase, days, timeZone);
  } catch (err) {
    console.error("[traffic] report failed:", err instanceof Error ? err.message : JSON.stringify(err));
  }

  return (
    <PageShell title="Traffic & Leads" subtitle="Who visits the public site, where they come from, and how many book a call.">
      <nav aria-label="Period" className="flex gap-2">
        {PERIODS.map((p) => (
          <Link key={p} href={`/traffic?days=${p}`} aria-current={p === days ? "page" : undefined} className={buttonClassName({ variant: p === days ? "primary" : "secondary" })}>
            {p} days
          </Link>
        ))}
      </nav>

      {!report ? (
        <EmptyState title="The report couldn't be loaded" description="Reload the page. If it keeps happening, check that the Stage 50 database migration has been run." />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <Stat label="Visitors" value={formatNumber(report.visitors)} tone="gold" hint={plural(report.views, "page view")} />
            <Stat label="Leads" value={formatNumber(report.leads)} hint="Lead form, contact form, free assessment and direct bookings" />
            <Stat label="Calls Booked" value={formatNumber(report.callsBooked)} hint={report.callsCancelled ? `${formatNumber(report.callsCancelled)} since cancelled` : "None cancelled"} />
            <Stat label="Visitor to Lead" value={rate(report.leads, report.visitors)} hint={`${plural(report.leads, "lead")} from ${plural(report.visitors, "visitor")}`} />
            <Stat label="Lead to Booked Call" value={rate(report.leadsBooked, report.leads)} hint={`${formatNumber(report.leadsBooked)} of ${plural(report.leads, "lead")} booked`} />
          </div>

          <Card className="flex flex-col gap-4">
            <div>
              <p className="section-label">Visitors per Day</p>
              <p className="mt-1 text-[11.5px] text-[var(--muted)]">
                Days are in {timeZone.replace(/_/g, " ")} time.{" "}
                {report.trackingSince ? <>Counting started <LocalTime value={report.trackingSince} />.</> : "Counting starts with the first visit."}
              </p>
            </div>
            {report.visitors === 0 ? (
              <p className="py-10 text-center text-[13px] text-[var(--muted)]">No visits recorded in the last {days} days.</p>
            ) : (
              <VisitorsChart daily={report.daily} />
            )}
          </Card>

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2 xl:grid-cols-3">
            <Section title="Top Sources" empty="No visits yet." rows={report.sources.length}>
              <Table
                columns={[
                  { key: "source", header: "Source" },
                  { key: "visitors", header: "Visitors", align: "right" },
                ]}
                rows={report.sources.map((r) => ({ id: r.source, ...r }))}
              />
            </Section>
            <Section title="Top Pages" empty="No visits yet." rows={report.pages.length}>
              <Table
                columns={[
                  { key: "path", header: "Page", render: (r) => (r.path === "/" ? "Home" : r.path) },
                  { key: "visitors", header: "Visitors", align: "right" },
                  { key: "views", header: "Views", align: "right" },
                ]}
                rows={report.pages.map((r) => ({ id: r.path, ...r }))}
              />
            </Section>
            <Section title="Leads by Source" empty="No website leads yet." rows={report.leadSources.length}>
              <Table
                columns={[
                  { key: "source", header: "First source" },
                  { key: "leads", header: "Leads", align: "right" },
                  { key: "booked", header: "Booked", align: "right" },
                ]}
                rows={report.leadSources.map((r) => ({ id: r.source, ...r }))}
              />
            </Section>
          </div>
        </>
      )}
    </PageShell>
  );
}

function Section({ title, empty, rows, children }: { title: string; empty: string; rows: number; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="section-label">{title}</h2>
      {rows ? children : <Card><p className="text-[12.5px] text-[var(--muted)]">{empty}</p></Card>}
    </section>
  );
}
