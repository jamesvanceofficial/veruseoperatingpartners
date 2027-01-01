import { zoneName } from "@/shared/ownerTime";
import { getTrafficReport } from "@/modules/automation/data";
import { VisitorsChart } from "@/modules/automation/VisitorsChart";
import { dateIn } from "@/modules/automation/time";
import { loadMarketing, logFailure, type SearchParams } from "@/modules/marketingOps/load";
import { daysBetween, inPeriod } from "@/modules/marketingOps/period";
import { LoadFailed, Screen } from "@/modules/marketingOps/ui/Screen";
import { pageName } from "@/modules/tracking/pageName";
import { Card } from "@/shared/ui/Card";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Stat } from "@/shared/ui/Stat";
import { Table } from "@/shared/ui/Table";
import { formatNumber } from "@/shared/format";

const HEAD = { title: "Traffic", subtitle: "Who visits the public site, where they come from, and how many book a call.", path: "/marketing/traffic" };

const rate = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : "—");
const plural = (n: number, word: string) => `${formatNumber(n)} ${word}${n === 1 ? "" : "s"}`;

async function load(searchParams: SearchParams) {
  const ctx = await loadMarketing(searchParams);
  try {
    let days = Number(ctx.period);
    if (ctx.period === "all") {
      // All time: back to the day counting started.
      const { data, error } = await ctx.supabase.from("page_views").select("viewed_at").order("viewed_at", { ascending: true }).limit(1).maybeSingle();
      if (error) throw error;
      days = data ? daysBetween(dateIn(new Date(data.viewed_at as string), ctx.timeZone), ctx.range.to) + 1 : 7;
    }
    return { ctx, report: await getTrafficReport(ctx.supabase, days, ctx.timeZone) };
  } catch (err) {
    logFailure("traffic", err);
    return { ctx, report: null };
  }
}

/** Stage 50, moved into Marketing by Stage 54. Every figure is counted from our own page views, leads and bookings. */
export default async function TrafficPage({ searchParams }: { searchParams: SearchParams }) {
  const { ctx, report } = await load(searchParams);
  const { timeZone } = ctx;

  return (
    <Screen {...HEAD} period={ctx.period}>
      {!report ? (
        <LoadFailed />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <Stat label="Visitors" value={formatNumber(report.visitors)} tone="accent" hint={plural(report.views, "page view")} />
            <Stat label="Leads" value={formatNumber(report.leads)} hint="Lead form, contact form, free assessment and direct bookings" />
            <Stat label="Calls Booked" value={formatNumber(report.callsBooked)} hint={report.callsCancelled ? `${formatNumber(report.callsCancelled)} since cancelled` : "None cancelled"} />
            <Stat label="Visitor to Lead" value={rate(report.leads, report.visitors)} hint={`${plural(report.leads, "lead")} from ${plural(report.visitors, "visitor")}`} />
            <Stat label="Lead to Booked Call" value={rate(report.leadsBooked, report.leads)} hint={`${formatNumber(report.leadsBooked)} of ${plural(report.leads, "lead")} booked`} />
          </div>

          <Card className="flex flex-col gap-4">
            <div>
              <p className="section-label">Visitors per Day</p>
              <p className="mt-1 text-[14px] text-[var(--muted)]">
                Days are in {zoneName(timeZone)} time.{" "}
                {report.trackingSince ? <>Counting started <LocalTime value={report.trackingSince} />.</> : "Counting starts with the first visit."}
              </p>
            </div>
            {report.visitors === 0 ? (
              <p className="py-10 text-center text-[14px] text-[var(--muted)]">No visits recorded {inPeriod(ctx.period)}.</p>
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
                  { key: "path", header: "Page", sort: (r) => pageName(r.path), render: (r) => pageName(r.path) },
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
    </Screen>
  );
}

function Section({ title, empty, rows, children }: { title: string; empty: string; rows: number; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="section-label">{title}</h2>
      {rows ? children : <Card><p className="text-[14px] text-[var(--muted)]">{empty}</p></Card>}
    </section>
  );
}
