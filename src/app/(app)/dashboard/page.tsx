import Link from "next/link";
import { ClientHome } from "@/modules/clientPortal/screens";
import { PageHeading, PageShell } from "@/shared/ui/PageShell";
import { Badge } from "@/shared/ui/Badge";
import { Card } from "@/shared/ui/Card";
import { LinkButton } from "@/shared/ui/LinkButton";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Stat } from "@/shared/ui/Stat";
import { formatCurrency, formatDate, formatMoney, formatNumber, formatTime } from "@/shared/format";
import { ownerToday } from "@/shared/ownerTime";
import { listPaymentAlerts } from "@/modules/proposals/schedule";
import { getViewer } from "@/shared/session";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { getMarketing30, getToday, listOverdueTickets, listRecentMoves, section } from "@/modules/dashboard/data";
import { money, per } from "@/modules/marketingOps/format";
import { STAGE_LABELS } from "@/modules/opportunities/labels";
import { getPipelineStats } from "@/modules/opportunities/data";
import { getDataQualityIssues, getStripeDashboardMetrics, listStripeSubscriptions } from "@/modules/stripe/data";
import { DataQualityBanner } from "@/modules/stripe/DataQualityBanner";
import { StripeSyncButton } from "@/modules/stripe/StripeSyncButton";
import { getOpenAndOverdueCounts } from "@/modules/support/data";

type Db = Awaited<ReturnType<typeof createServerSupabase>>;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
const GRID = "grid grid-cols-2 gap-3 sm:gap-4";

function Section({ title, note, actions, children }: { title: string; note?: React.ReactNode; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-[20px] leading-tight text-[var(--text)]">{title}</h2>
          {note ? <p className="mt-1 text-[14px] text-[var(--muted)]">{note}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-start gap-3">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

const NotLoaded = () => <p className="text-[14px] text-[var(--muted)]">These figures couldn&apos;t be loaded. Reload the page to try again.</p>;

/** One line of a list card: what it is on the left, when or what about it on the right, the whole line a link. */
function Row({ href, title, note, end }: { href: string; title: string; note?: React.ReactNode; end?: React.ReactNode }) {
  return (
    <li>
      <Link href={href} className="focus-ring -mx-2 flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[10px] px-2 py-2 hover:bg-[var(--surface-strong)]">
        <span className="min-w-0">
          <span className="text-[14px] font-medium text-[var(--text)]">{title}</span>
          {note ? <span className="block text-[13px] text-[var(--muted)]">{note}</span> : null}
        </span>
        {end ? <span className="text-[14px] text-[var(--muted)]">{end}</span> : null}
      </Link>
    </li>
  );
}

function ListCard({ title, empty, children }: { title: string; empty: React.ReactNode; children: React.ReactNode[] }) {
  return (
    <Card className="flex flex-col gap-3 p-5!">
      <h3 className="text-[16px] text-[var(--text)]">{title}</h3>
      {children.length ? <ul className="flex flex-col divide-y divide-[var(--hairline)]">{children}</ul> : <p className="text-[14px] text-[var(--muted)]">{empty}</p>}
    </Card>
  );
}

export default async function DashboardPage() {
  const { staff, clientOrgId } = await getViewer();
  if (clientOrgId) return <ClientHome orgId={clientOrgId} />;
  if (!staff) return <PageShell title="No access" subtitle="This login can't see a company. If you think it should, reply to the last email you got from VERUS."><></></PageShell>;
  const supabase = await createServerSupabase();
  return (
    <div className="page-container flex flex-1 flex-col gap-10 py-7 sm:py-9">
      <PageHeading title="Dashboard" subtitle="What needs you today, and how the business is doing." />
      <StaffDashboard supabase={supabase} />
    </div>
  );
}

async function StaffDashboard({ supabase }: { supabase: Db }) {
  const [today, pipeline, moves, marketing, mrr, subscriptions, issues, overdue, tickets, payments] = await Promise.all([
    section("today", getToday(supabase)),
    section("pipeline", getPipelineStats(supabase)),
    section("stage moves", listRecentMoves(supabase)),
    section("marketing", getMarketing30(supabase)),
    section("revenue", getStripeDashboardMetrics(supabase)),
    section("subscriptions", listStripeSubscriptions(supabase)),
    section("data quality", getDataQualityIssues(supabase)),
    section("overdue tickets", listOverdueTickets(supabase)),
    section("tickets", getOpenAndOverdueCounts(supabase)),
    section("build payments", listPaymentAlerts(supabase)),
  ]);

  const deals = pipeline?.byStage.reduce((n, s) => n + s.count, 0) ?? 0;
  const pastDue = subscriptions?.filter((s) => s.status === "past_due" || s.status === "unpaid") ?? [];
  const stripeFailed = mrr?.lastSync?.status === "error" ? mrr.lastSync : null;
  const metaFailed = marketing?.sync.lastError ? marketing.sync : null;
  const unbilled = issues?.activeClientsWithoutStripe ?? [];
  const attentionLoaded = subscriptions && overdue && payments && mrr && marketing && issues;
  const hasIssues = Boolean(issues && (issues.unmatchedSubscriptions.length || issues.suspectedDuplicates.length));
  const attention = pastDue.length + unbilled.length + (payments?.length ?? 0) + (overdue?.length ?? 0) + (stripeFailed ? 1 : 0) + (metaFailed ? 1 : 0);

  return (
    <>
      <Section title="Today">
        {today ? (
          <>
            <div className={`${GRID} lg:grid-cols-4`}>
              <Stat label="New leads" value={today.leads} href="/marketing/leads" tone={today.leads ? "accent" : "neutral"} />
              <Stat label="Free assessments finished" value={today.finished} href="/marketing/funnels" />
              <Stat label="Results calls booked" value={today.booked} href="/marketing/leads" />
              <Stat
                label="Tasks due"
                value={today.tasksDue}
                href={today.tasksDue || !today.tasksOverdue ? "/tasks" : "/tasks?overdue=1"}
                hint={today.tasksOverdue ? `${plural(today.tasksOverdue, "more task")} overdue` : undefined}
                tone={today.tasksOverdue ? "yellow" : "neutral"}
              />
            </div>
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <ListCard
                title="Calls on today's calendar"
                empty={
                  <>
                    No calls today.{" "}
                    <Link href="/meetings" className="text-link">
                      See all meetings
                    </Link>
                  </>
                }
              >
                {today.calls.map((c) => (
                  <Row key={c.id} href={`/meetings/${c.id}`} title={c.title} note={c.orgName} end={formatTime(c.at)} />
                ))}
              </ListCard>
              <ListCard
                title="Marketing watch list"
                empty={
                  <>
                    Nothing on the watch list.{" "}
                    <Link href="/marketing" className="text-link">
                      Open Marketing
                    </Link>
                  </>
                }
              >
                {today.flags.map((f) => (
                  <Row key={f.id} href={f.lead_id ? `/marketing/leads/${f.lead_id}` : "/marketing"} title={f.title} note={f.detail} />
                ))}
              </ListCard>
            </div>
          </>
        ) : (
          <NotLoaded />
        )}
      </Section>

      <Section title="Pipeline" note={pipeline && deals ? `${formatCurrency(pipeline.totalValue)} in open deals, not counting lost ones.` : undefined}>
        {!pipeline ? (
          <NotLoaded />
        ) : deals === 0 ? (
          <p className="flex flex-wrap items-center gap-4 text-[14px] text-[var(--muted)]">
            No deals yet.
            <LinkButton href="/crm-pipeline/new" variant="secondary">
              Add a deal
            </LinkButton>
          </p>
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <ListCard title="By stage" empty="">
              {pipeline.byStage
                .filter((s) => s.count > 0)
                .map((s) => (
                  <Row key={s.stage} href={`/crm-pipeline?stage=${s.stage}`} title={STAGE_LABELS[s.stage]} note={plural(s.count, "deal")} end={formatCurrency(s.value)} />
                ))}
            </ListCard>
            <ListCard
              title="Moved in the last 7 days"
              empty={
                <>
                  No deal changed stage.{" "}
                  <Link href="/crm-pipeline" className="text-link">
                    Open the pipeline
                  </Link>
                </>
              }
            >
              {(moves ?? []).map((m) => (
                <Row key={m.id} href={`/crm-pipeline/${m.opportunityId}`} title={m.name} note={m.from ? `${STAGE_LABELS[m.from]} to ${STAGE_LABELS[m.to]}` : `Started at ${STAGE_LABELS[m.to]}`} end={<LocalTime value={m.at} />} />
              ))}
            </ListCard>
          </div>
        )}
      </Section>

      <Section
        title="Marketing, last 30 days"
        note={
          marketing && !marketing.connected ? (
            <>
              Spend and costs show once Facebook ads are connected in{" "}
              <Link href="/settings#marketing" className="text-link">
                Settings
              </Link>
              .
            </>
          ) : undefined
        }
      >
        {marketing ? (
          <div className={`${GRID} md:grid-cols-3 xl:grid-cols-4`}>
            <Stat label="Spent" value={marketing.fromMeta ? money(marketing.total.spend, marketing.currency) : "—"} href="/marketing/campaigns" />
            <Stat label="Leads" value={formatNumber(marketing.total.leads)} href="/marketing/leads" />
            <Stat label="Cost per lead" value={marketing.fromMeta ? money(per(marketing.total.spend, marketing.fromAds.leads), marketing.currency) : "—"} href="/marketing" />
            <Stat label="Qualified leads" value={formatNumber(marketing.total.qualified)} href="/marketing/leads?show=qualified" />
            <Stat label="Cost per qualified lead" value={marketing.fromMeta ? money(per(marketing.total.spend, marketing.fromAds.qualified), marketing.currency) : "—"} href="/marketing" />
            <Stat label="Calls booked" value={formatNumber(marketing.total.booked)} href="/marketing/funnels" />
            <Stat label="Cost per booked call" value={marketing.fromMeta ? money(per(marketing.total.spend, marketing.fromAds.booked), marketing.currency) : "—"} href="/marketing" />
          </div>
        ) : (
          <NotLoaded />
        )}
      </Section>

      <Section
        title="Revenue"
        note={
          mrr ? (
            <>
              Last synced: {mrr.lastSuccessfulSyncAt ? <LocalTime value={mrr.lastSuccessfulSyncAt} /> : "never"}
            </>
          ) : undefined
        }
        actions={
          <>
            <LinkButton href="/subscriptions/stripe" variant="secondary">
              Stripe Subscriptions
            </LinkButton>
            <StripeSyncButton />
          </>
        }
      >
        {mrr ? <Revenue mrr={mrr} /> : <NotLoaded />}
      </Section>

      <Section title="Attention">
        {issues ? <DataQualityBanner issues={issues} /> : null}
        {attention ? (
          <Card className="p-5!">
            <ul className="flex flex-col divide-y divide-[var(--hairline)]">
              {pastDue.map((s) => (
                <Row
                  key={s.id}
                  href={`/subscriptions/stripe#sub-${s.id}`}
                  title={s.customer_name ?? s.customer_email ?? s.stripe_customer_id}
                  note={`${s.product_name}, ${formatCurrency(s.mrr)} a month`}
                  end={<Badge tone="red">Past due</Badge>}
                />
              ))}
              {unbilled.map((o) => (
                <Row key={o.id} href={`/organizations/${o.id}`} title={o.name} note="Active Client with no live Stripe subscription linked, so nothing is being billed." end={<Badge tone="yellow">No subscription</Badge>} />
              ))}
              {(payments ?? []).map((p) => {
                const late = p.dueDate < ownerToday();
                return <Row key={p.id} href={`/proposals/${p.proposalId}`} title={p.company} note={`${p.label}, ${formatMoney(p.amount)}, ${late ? "was due" : "due"} ${formatDate(p.dueDate)}`} end={<Badge tone={late ? "red" : "yellow"}>{late ? "Payment overdue" : "Payment due"}</Badge>} />;
              })}
              {(overdue ?? []).map((t) => (
                <Row key={t.id} href={`/support-tickets/${t.id}`} title={t.subject} note={<>{t.orgName ? `${t.orgName}. ` : null}Reply was due <LocalTime value={t.dueAt} /></>} end={<Badge tone="red">Overdue ticket</Badge>} />
              ))}
              {stripeFailed ? <Row href="/subscriptions/stripe" title="The last Stripe sync failed" note={<>{stripeFailed.error} <LocalTime value={stripeFailed.started_at} /></>} end={<Badge tone="red">Failed sync</Badge>} /> : null}
              {metaFailed ? <Row href="/settings#marketing" title="The last Facebook ads sync failed" note={<>{metaFailed.lastError} <LocalTime value={metaFailed.lastErrorAt} /></>} end={<Badge tone="red">Failed sync</Badge>} /> : null}
            </ul>
          </Card>
        ) : null}
        {!attentionLoaded ? <NotLoaded /> : !attention && !hasIssues ? <p className="text-[14px] text-[var(--muted)]">Nothing needs attention: no past-due subscriptions, clients without one, build payments due this week or late, overdue tickets or failed syncs.</p> : null}
      </Section>

      <SupportSection tickets={tickets} />
    </>
  );
}

function SupportSection({ tickets }: { tickets: { open: number; overdue: number } | null }) {
  return (
    <Section
      title="Support"
      actions={
        <LinkButton href="/support-tickets/new" variant="secondary">
          New ticket
        </LinkButton>
      }
    >
      {tickets ? (
        <div className={`${GRID} lg:grid-cols-4`}>
          <Stat label="Open tickets" value={tickets.open} href="/support-tickets" />
          <Stat label="Overdue tickets" value={tickets.overdue} href="/support-tickets" tone={tickets.overdue ? "red" : "neutral"} />
        </div>
      ) : (
        <NotLoaded />
      )}
    </Section>
  );
}

function Revenue({ mrr }: { mrr: Awaited<ReturnType<typeof getStripeDashboardMetrics>> }) {
  const scheduled = (s: { at: string; mrrAfter: number } | null) => (s ? ` Already scheduled: ${formatCurrency(s.mrrAfter)} from ${formatDate(s.at)}.` : "");
  const { services } = mrr;
  return (
    <div className={`${GRID} md:grid-cols-3 xl:grid-cols-4`}>
      <Stat label="Total monthly revenue" value={formatCurrency(mrr.totalMRR)} tone="accent" href="/subscriptions/stripe" info={`Products plus Clients plus Services, split line by line so nothing counts twice.${scheduled(mrr.totalScheduled)}`} />
      <Stat
        label="New this month"
        value={formatCurrency(mrr.newMRRThisMonth)}
        href="/subscriptions/stripe"
        info={`${plural(mrr.newThisMonthCount, "Stripe subscription")} created this calendar month. The month starts at midnight Eastern time on the 1st.`}
      />
      <Stat
        label="Products"
        value={formatCurrency(mrr.productMRR)}
        href="/subscriptions/stripe#products"
        info={`${plural(mrr.productCount, "person")} who bought a product online for themselves, not tied to a client company (Verus Trading Bot). Service lines are left out.`.replace("persons", "people")}
      />
      <Stat
        label="Clients"
        value={formatCurrency(mrr.clientMRR)}
        href="/subscriptions/stripe#clients"
        info={`${plural(mrr.clientCount, "Stripe subscription")} belonging to a client company VERUS built for and supports. Platform lines only; service lines count in Services.${scheduled(mrr.clientScheduled)}`}
      />
      <Stat
        label="Services"
        value={formatCurrency(services.totalMRR)}
        href="/subscriptions"
        info={
          `${plural(services.stripeLineCount, "Stripe line")} on products marked verus_category = service, ${formatCurrency(services.stripeMRR)}, plus ` +
          `${plural(services.compassLineCount, "service line")} billed outside Stripe, ${formatCurrency(services.compassMRR)}.` +
          (services.duplicates.length ? ` ${plural(services.duplicates.length, "suspected duplicate")} of a Stripe line left out.` : "")
        }
      />
      <Stat
        label="Active subscriptions"
        value={mrr.activeCount}
        href="/subscriptions/stripe"
        info={`Every Stripe subscription with the status active${mrr.unmatchedCount ? `, including ${mrr.unmatchedCount} not linked to a company yet` : ""}.`}
      />
      <Stat
        label="Upcoming renewals"
        value={mrr.upcomingRenewals}
        href="/subscriptions/stripe"
        info={`Active subscriptions whose next invoice falls in the next 30 days, ${formatCurrency(mrr.upcomingRenewalsAmount)} in total.`}
      />
    </div>
  );
}
