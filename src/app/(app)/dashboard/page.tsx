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
import { CHANNEL_LABELS } from "@/modules/assistant/rules";
import { listConversations } from "@/modules/assistant/staff";
import { getViewer } from "@/shared/session";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { getMarketing30, getToday, listOverdueTickets, listRecentMoves, section } from "@/modules/dashboard/data";
import { money, per } from "@/modules/marketingOps/format";
import { STAGE_LABELS } from "@/modules/opportunities/labels";
import { getPipelineStats } from "@/modules/opportunities/data";
import { getDataQualityIssues, getRecentSyncRuns, listStripeSubscriptions } from "@/modules/stripe/data";
import { DataQualityBanner } from "@/modules/stripe/DataQualityBanner";
import { StripeSyncButton } from "@/modules/stripe/StripeSyncButton";
import { loadFinance, missedPayments, type Finance } from "@/modules/finance/data";
import { lastMonths, monthLabel, monthTotals, splitRecurring } from "@/modules/finance/rules";
import { ThreeWaySplit } from "@/modules/finance/ui/parts";
import { createAdminClient } from "@/shared/supabase/admin";
import { Table } from "@/shared/ui/Table";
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
  const { staff, clientOrgId, profile } = await getViewer();
  if (clientOrgId) return <ClientHome orgId={clientOrgId} />;
  if (!staff) return <PageShell title="No access" subtitle="This login can't see a company. If you think it should, reply to the last email you got from VERUS."><></></PageShell>;
  const supabase = await createServerSupabase();
  return (
    <div className="page-container flex flex-1 flex-col gap-10 py-7 sm:py-9">
      <PageHeading title="Dashboard" subtitle="What needs you today, and how the business is doing." />
      <StaffDashboard supabase={supabase} owner={profile?.role === "verus_admin"} />
    </div>
  );
}

async function StaffDashboard({ supabase, owner }: { supabase: Db; owner: boolean }) {
  const [today, pipeline, moves, marketing, finance, syncs, subscriptions, issues, overdue, tickets, payments, waiting] = await Promise.all([
    section("today", getToday(supabase)),
    section("pipeline", getPipelineStats(supabase)),
    section("stage moves", listRecentMoves(supabase)),
    section("marketing", getMarketing30(supabase)),
    section("revenue", loadFinance(createAdminClient())),
    section("Stripe syncs", getRecentSyncRuns(supabase, 1)),
    section("subscriptions", listStripeSubscriptions(supabase)),
    section("data quality", getDataQualityIssues(supabase)),
    section("overdue tickets", listOverdueTickets(supabase)),
    section("tickets", getOpenAndOverdueCounts(supabase)),
    section("build payments", listPaymentAlerts(supabase)),
    section("conversations", listConversations(supabase, { status: "needs_you" })),
  ]);

  const deals = pipeline?.byStage.reduce((n, s) => n + s.count, 0) ?? 0;
  const pastDue = subscriptions?.filter((s) => s.status === "past_due" || s.status === "unpaid") ?? [];
  const stripeFailed = syncs?.[0]?.status === "error" ? syncs[0] : null;
  const metaFailed = marketing?.sync.lastError ? marketing.sync : null;
  // Someone who pays another way isn't missing a Stripe subscription.
  const paysOutside = new Set(finance?.recurring.filter((r) => r.source === "outside" && r.state !== "cancelled").map((r) => r.orgId));
  const unbilled = (issues?.activeClientsWithoutStripe ?? []).filter((o) => !paysOutside.has(o.id));
  const missed = finance ? missedPayments(finance) : [];
  const attentionLoaded = subscriptions && overdue && payments && finance && syncs && marketing && issues;
  const hasIssues = Boolean(issues && (issues.unmatchedSubscriptions.length || issues.suspectedDuplicates.length));
  const attention = pastDue.length + unbilled.length + missed.length + (payments?.length ?? 0) + (overdue?.length ?? 0) + (stripeFailed ? 1 : 0) + (metaFailed ? 1 : 0);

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
                title="Conversations that need you"
                empty={
                  <>
                    {waiting ? "None are waiting. " : "These couldn't be loaded. "}
                    <Link href="/conversations" className="text-link">
                      See all conversations
                    </Link>
                  </>
                }
              >
                {(waiting ?? []).map((c) => (
                  <Row key={c.id} href={`/conversations/${c.id}`} title={c.lead ? `${c.lead.full_name}, ${c.lead.company_name}` : "Website visitor"} note={`${CHANNEL_LABELS[c.channel]}. ${c.status_reason ?? ""}`} end={<LocalTime value={c.last_message_at} />} />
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

      <Section title="Pipeline" note={pipeline && deals ? `${formatCurrency(pipeline.totalValue)} expected from open businesses, not counting Lost.` : undefined}>
        {!pipeline ? (
          <NotLoaded />
        ) : deals === 0 ? (
          <p className="flex flex-wrap items-center gap-4 text-[14px] text-[var(--muted)]">
            No businesses in the pipeline yet.
            <LinkButton href="/crm-pipeline/new" variant="secondary">
              Add a business
            </LinkButton>
          </p>
        ) : (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
            <ListCard title="By stage" empty="">
              {pipeline.byStage
                .filter((s) => s.count > 0)
                .map((s) => (
                  <Row key={s.stage} href={`/crm-pipeline?stage=${s.stage}`} title={STAGE_LABELS[s.stage]} note={s.count === 1 ? "1 business" : `${s.count} businesses`} end={formatCurrency(s.value)} />
                ))}
            </ListCard>
            <ListCard
              title="Moved in the last 7 days"
              empty={
                <>
                  No business changed stage.{" "}
                  <Link href="/crm-pipeline" className="text-link">
                    Open the pipeline
                  </Link>
                </>
              }
            >
              {(moves ?? []).map((m) => (
                <Row key={m.id} href={`/organizations/${m.orgId}`} title={m.name} note={m.from ? `${STAGE_LABELS[m.from]} to ${STAGE_LABELS[m.to]}` : `Started at ${STAGE_LABELS[m.to]}`} end={<LocalTime value={m.at} />} />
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
          finance ? (
            <>
              A trial is not counted as money until it pays. Stripe last read: {finance.lastSyncAt ? <LocalTime value={finance.lastSyncAt} /> : "never"}
            </>
          ) : undefined
        }
        actions={
          <>
            {owner ? <LinkButton href="/finance">Open Finance</LinkButton> : null}
            <LinkButton href="/subscriptions/stripe" variant="secondary">
              Stripe Subscriptions
            </LinkButton>
            <StripeSyncButton />
          </>
        }
      >
        {finance ? <Revenue f={finance} owner={owner} /> : <NotLoaded />}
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
              {missed.map((m) => (
                <Row key={m.id} href={owner ? "/finance/clients#outside" : `/organizations/${m.orgId}`} title={m.name} note={`${monthLabel(m.month)} payment${owner ? `, ${formatMoney(m.amount)},` : ""} was missed`} end={<Badge tone="red">Payment missed</Badge>} />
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
        {!attentionLoaded ? <NotLoaded /> : !attention && !hasIssues ? <p className="text-[14px] text-[var(--muted)]">Nothing needs attention: no past-due subscriptions, clients without one, missed payments, build payments due this week or late, overdue tickets or failed syncs.</p> : null}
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

/** The same figures as Finance: money by month, and recurring revenue as three numbers, in total and per business line. */
function Revenue({ f, owner }: { f: Finance; owner: boolean }) {
  const [before, now] = lastMonths(f.today, 2);
  const href = owner ? "/finance/clients" : undefined;
  return (
    <div className="flex flex-col gap-4">
      <ThreeWaySplit split={splitRecurring(f.recurring)} href={href} />
      <Table
        label="Revenue by business line"
        dense
        rows={f.lines.map((l) => ({ id: l.id, name: l.name, split: splitRecurring(f.recurring, l.id), now: monthTotals(f.entries, now, l.id).received, before: monthTotals(f.entries, before, l.id).received }))}
        columns={[
          { key: "name", header: "Business line", render: (r) => r.name },
          { key: "paying", header: "Paying now", align: "right", render: (r) => formatMoney(r.split.paying.monthly) },
          { key: "trial", header: "In trial", align: "right", render: (r) => formatMoney(r.split.trial.monthly) },
          { key: "due", header: "Past due", align: "right", render: (r) => formatMoney(r.split.past_due.monthly) },
          { key: "now", header: `Received in ${monthLabel(now)}`, align: "right", render: (r) => formatMoney(r.now) },
          { key: "before", header: `Received in ${monthLabel(before)}`, align: "right", render: (r) => formatMoney(r.before) },
        ]}
      />
    </div>
  );
}
