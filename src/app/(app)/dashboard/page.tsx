import Link from "next/link";
import { getAutomationSettings } from "@/modules/automation/settings";
import { ClientHome } from "@/modules/clientPortal/screens";
import { section } from "@/modules/dashboard/data";
import { getDiskNeed } from "@/modules/server/disk";
import { doNext, getTodayNumbers, lateSubscriptions, listNeeds, listSetup, type Need, type TodayNumbers } from "@/modules/dashboard/needs";
import { getFollowUps, getLastWeek, getMoney, type FollowUps, type LastWeek, type Money } from "@/modules/dashboard/numbers";
import { monthLabel, monthOf } from "@/modules/finance/rules";
import { listResults, type Results } from "@/modules/outreach/results";
import { getMarketingSettings } from "@/modules/marketingOps/settings";
import { CLOSE_STEPS, STEPS } from "@/modules/opportunities/path";
import { dayBounds } from "@/shared/dayBounds";
import { formatLongDate, formatMoney, formatNumber } from "@/shared/format";
import { NUMBERED_GROUPS } from "@/shared/nav";
import { ownerToday, ownerZone } from "@/shared/ownerTime";
import { listParams, pageNumber, PER_PAGE } from "@/shared/paging";
import { getViewer } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { createClient } from "@/shared/supabase/server";
import { AutoRefresh } from "@/shared/ui/AutoRefresh";
import { Card } from "@/shared/ui/Card";
import { LinkButton } from "@/shared/ui/LinkButton";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Pager } from "@/shared/ui/Pager";
import { PageShell } from "@/shared/ui/PageShell";

export const metadata = { title: "Dashboard" };

/** Stage 72 — leads, follow-ups, money and what to do next. Every number is read the way its own page reads it. */
export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { staff, clientOrgId, profile } = await getViewer();
  if (clientOrgId) return <ClientHome orgId={clientOrgId} />;
  if (!staff) return <PageShell title="No access" subtitle="This login can't see a company. If you think it should, reply to the last email you got from VERUS."><></></PageShell>;
  const params = await listParams(searchParams);
  return <Dashboard owner={profile?.role === "verus_admin"} all={params.all === "1"} page={pageNumber(params.page)} />;
}

const num = (value: number | undefined | null) => (value === undefined || value === null ? "—" : formatNumber(value));
const plural = (n: number, one: string, many = `${one}s`) => `${formatNumber(n)} ${n === 1 ? one : many}`;
const FAILED = "This couldn't be loaded. Reload the page.";
const OWNER_ONLY = "Only the owner sees this";

/** "2 new, 1 finished the assessment" */
const split = (n: TodayNumbers) =>
  ([[1, "new"], [2, "finished the assessment"], [3, "with a call booked"], [4, "with a proposal"]] as const).flatMap(([step, words]) => (n.steps[step] ? [`${formatNumber(n.steps[step])} ${words}`] : [])).join(", ") || "Nobody is waiting";

const dueWords = (f: FollowUps) =>
  f.paused && !f.due ? f.off[0].replace(/\.$/, "") : [[f.waiting ? `${formatNumber(f.waiting)} for your OK` : null, f.today ? `${formatNumber(f.today)} going out` : null, f.call_backs ? plural(f.call_backs, "call back") : null].filter(Boolean).join(", "), f.paused ? f.off[0].replace(/\.$/, "") : null].filter(Boolean).join(". ") || "Nothing is due";

async function Dashboard({ owner, all, page }: { owner: boolean; all: boolean; page: number }) {
  const [supabase, admin] = [await createClient(), createAdminClient()];
  const today = ownerToday();
  const [numbers, followUps, week, meta, money, needs, lists] = await Promise.all([
    section("numbers", getTodayNumbers(supabase, dayBounds(`${monthOf(today)}-01`, ownerZone()).from)),
    section("follow-ups", getFollowUps(admin)),
    section("last week", getAutomationSettings(supabase).then((s) => getLastWeek(supabase, s.booking_time_zone))),
    section("ads", getMarketingSettings(supabase)),
    owner ? section("money", getMoney(admin)) : null,
    section("needs", listNeeds(admin, all ? page : 1)),
    section("lists", listResults(admin, false).then((r) => r.total)),
  ]);
  const setup = await section("setup", listSetup(admin, owner, money?.noCosts ?? false));
  const disk = owner ? await section("disk", getDiskNeed(admin)) : null;
  const late = money ? lateSubscriptions(money.recurring.past_due, money.lateLine) : null;
  const noMoney = owner ? FAILED : OWNER_ONLY;

  const tiles = [
    { label: "Open leads", value: num(numbers?.open), under: numbers ? split(numbers) : FAILED, href: "/crm-pipeline" },
    { label: "Follow-ups due today", value: num(followUps?.due), under: followUps ? dueWords(followUps) : FAILED, href: "/marketing/follow-ups" },
    { label: "Money in this month", value: money ? formatMoney(money.thisMonth.received) : "—", under: money ? `${monthLabel(money.before).split(" ")[0]} was ${formatMoney(money.lastMonth.received)}` : noMoney, href: owner ? "/finance" : null },
    { label: "Monthly income right now", value: money ? formatMoney(money.recurring.paying.monthly) : "—", under: money ? `${formatNumber(money.recurring.paying.count)} paying${money.recurring.past_due.count ? `, ${formatMoney(money.recurring.past_due.monthly)} past due` : ", nothing past due"}` : noMoney, href: owner ? "/finance/clients" : null },
  ];

  const steps = [
    { href: "/marketing", value: meta?.meta_key_saved_at ? num(numbers?.ads) : "—", what: meta?.meta_key_saved_at ? (numbers?.ads === 1 ? "ad running" : "ads running") : "ads running, once the Facebook key is saved" },
    { href: "/crm-pipeline", value: num(numbers?.open), what: numbers?.open === 1 ? "open lead" : "open leads" },
    { href: "/build-packages", value: num(numbers?.builds), what: numbers?.builds === 1 ? "build in progress" : "builds in progress" },
    { href: "/clients", value: num(numbers?.clients), what: numbers?.clients === 1 ? "active client" : "active clients" },
    { href: owner ? "/finance" : null, value: money ? formatMoney(money.thisMonth.received) : "—", what: owner ? "received this month" : "only the owner sees this" },
  ];

  return (
    <PageShell title="Dashboard" subtitle="Leads, follow-ups, money and what to do next, on one screen." actions={<p className="text-[14.5px] text-[var(--muted)]">{formatLongDate(today)}</p>}>
      <AutoRefresh seconds={60} />
      <ul aria-label="The four numbers that matter most" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map((t) => {
          const inside = (
            <>
              <span className="text-[14.5px] text-[var(--muted)]">{t.label}</span>
              <span className="text-[clamp(34px,3vw,46px)] font-bold leading-none tracking-[-0.03em] tabular-nums text-[var(--text)]">{t.value}</span>
              <span className="text-[14px] leading-snug text-[var(--muted)]">{t.under}</span>
            </>
          );
          const look = "flex h-full min-h-[148px] flex-col justify-between gap-3 rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-5 sm:p-6";
          return <li key={t.label}>{t.href ? <Link href={t.href} className={`${look} focus-ring hover:border-[var(--mark)]`}>{inside}</Link> : <div className={look}>{inside}</div>}</li>;
        })}
      </ul>

      <DoNext needs={needs} late={late} setup={setup} disk={disk} all={all} />

      <div className="grid grid-cols-1 items-stretch gap-4 xl:grid-cols-3">
        <Leads numbers={numbers} week={week} lists={lists} />
        <FollowUpPanel f={followUps} />
        {owner ? <Financials m={money} /> : null}
      </div>

      <ol aria-label="The five steps of the business" className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {steps.map((s, i) => {
          const inside = (
            <>
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--mark)] text-[13px] font-bold text-[var(--ground)]">{i + 1}</span>
              <span className="min-w-0 text-[14px] leading-snug text-[var(--muted)]">
                <span className="block font-semibold text-[var(--text)]">{NUMBERED_GROUPS[i]}</span>
                <span className="tabular-nums text-[var(--text)]">{s.value}</span> {s.what}
              </span>
            </>
          );
          const look = "flex h-full min-h-11 items-center gap-3 rounded-[14px] border border-[var(--hairline)] px-4 py-3";
          return <li key={NUMBERED_GROUPS[i]}>{s.href ? <Link href={s.href} className={`${look} focus-ring hover:border-[var(--mark)]`}>{inside}</Link> : <div className={look}>{inside}</div>}</li>;
        })}
      </ol>
    </PageShell>
  );
}

const NotLoaded = () => <p className="text-[14px] text-[var(--muted)]">{FAILED}</p>;

function DoNext({ needs, late, setup, disk, all }: { needs: Awaited<ReturnType<typeof listNeeds>> | null; late: Need | null; setup: Need[] | null; disk: Need | null; all: boolean }) {
  const ready = needs && setup;
  const { shown, more } = ready ? doNext(needs, late, setup, disk) : { shown: [], more: 0 };
  // Everything: the list a page at a time, with what isn't about one business after its last page.
  const last = needs ? needs.page * PER_PAGE >= needs.total : true;
  const rows = all && ready ? [...(disk && needs.page === 1 ? [disk] : []), ...needs.rows, ...(last ? [...(late ? [late] : []), ...setup] : [])] : shown;
  return (
    <section aria-labelledby="do-next" className="flex flex-col gap-4">
      <h2 id="do-next" className="scroll-mt-24 text-[22px] leading-tight text-[var(--text)]">Do next</h2>
      <Card className="p-4! sm:p-6!">
        {!ready ? <NotLoaded /> : !rows.length ? <p className="text-[15px] text-[var(--muted)]">Nothing is waiting on you.</p> : null}
        <ol className="flex flex-col divide-y divide-[var(--hairline)]">
          {rows.map((x, i) => (
            <li key={x.id} className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3 py-4 first:pt-0 last:pb-0">
              <div className="flex min-w-0 flex-1 basis-72 items-start gap-3.5">
                <span aria-hidden className={`flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full px-1.5 text-[15px] font-bold tabular-nums ${i === 0 && !all ? "bg-[var(--mark)] text-[var(--ground)]" : "border border-[var(--hairline-strong)] text-[var(--text)]"}`}>{(all && needs ? (needs.page - 1) * PER_PAGE : 0) + i + 1}</span>
                <div className="min-w-0">
                  <p className="text-[16px] font-semibold leading-snug text-[var(--text)] [overflow-wrap:anywhere]">{x.line}</p>
                  <p className="mt-0.5 text-[14px] leading-snug text-[var(--muted)] [overflow-wrap:anywhere]">{x.why}{x.at ? <>: <LocalTime value={x.at} />.</> : null}</p>
                </div>
              </div>
              {x.button && x.href ? <LinkButton href={x.href} variant={i === 0 && !all ? "primary" : "secondary"} className="w-full sm:w-auto">{x.button}</LinkButton> : null}
            </li>
          ))}
        </ol>
        {all && needs ? (
          <div className="flex flex-col gap-2 pt-4">
            <Pager paged={needs} path="/dashboard" params={{ all: "1" }} hash="#do-next" />
            <Link href="/dashboard" className="text-link inline-flex min-h-11 items-center self-start text-[14px]">Show only the first seven</Link>
          </div>
        ) : more > 0 ? (
          <Link href="/dashboard?all=1#do-next" className="text-link mt-3 inline-flex min-h-11 items-center text-[14px]">{formatNumber(more)} more after these. See everything</Link>
        ) : null}
      </Card>
    </section>
  );
}

function Panel({ title, button, href, children }: { title: string; button: string; href: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="glass-panel flex min-w-0 flex-col gap-5 p-5 sm:p-6">
      <h2 className="text-[20px] leading-tight text-[var(--text)]">{title}</h2>
      {children}
      <div className="mt-auto pt-1"><LinkButton href={href} className="w-full sm:w-auto">{button}</LinkButton></div>
    </section>
  );
}

function Leads({ numbers, week, lists }: { numbers: TodayNumbers | null; week: LastWeek | null; lists: Results | null }) {
  const bars = numbers ? [...STEPS.slice(0, CLOSE_STEPS - 1).map((s) => ({ name: s.label, n: numbers.steps[s.step] ?? 0, href: `/crm-pipeline?step=${s.step}` })), { name: "Closed this month", n: numbers.closed, href: "/clients" }] : [];
  const most = Math.max(1, ...bars.map((b) => b.n));
  return (
    <Panel title="Leads" button="Open Pipeline" href="/crm-pipeline">
      {numbers ? (
        <ul className="flex flex-col gap-1">
          {bars.map((b) => (
            <li key={b.name}>
              <Link href={b.href} className="focus-ring grid min-h-11 grid-cols-[minmax(0,140px)_minmax(0,1fr)_auto] items-center gap-3 rounded-[10px] text-[14.5px] text-[var(--text)] hover:bg-[var(--surface-strong)]">
                <span>{b.name}</span>
                <span className="h-2.5 rounded-full bg-[var(--hairline)]" aria-hidden><span className="block h-full rounded-full bg-[var(--mark)]" style={{ width: `${(b.n / most) * 100}%` }} /></span>
                <span className="min-w-8 text-right font-semibold tabular-nums">{formatNumber(b.n)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <NotLoaded />}
      {numbers ? (
        <Link href="/crm-pipeline?place=started" className="focus-ring flex min-h-11 items-center justify-between gap-3 rounded-[10px] border-t border-[var(--hairline)] pt-2 text-[14.5px] text-[var(--text)] hover:underline">
          <span>Started, did not finish</span>
          <span className="min-w-8 text-right font-semibold tabular-nums">{formatNumber(numbers.started)}</span>
        </Link>
      ) : null}
      {lists?.leads ? (
        <Link href="/marketing/outreach/lists" className="focus-ring flex min-h-11 items-center justify-between gap-3 rounded-[10px] text-[14.5px] text-[var(--text)] hover:underline">
          <span>From outreach lists, so far</span>
          <span className="text-right font-semibold tabular-nums">{[plural(lists.leads, "lead"), plural(lists.owners, "real owner"), `${plural(lists.booked, "call")} booked`].join(", ")}</span>
        </Link>
      ) : null}
      {week ? (
        <p className="border-t border-[var(--hairline)] pt-4 text-[14px] leading-relaxed text-[var(--muted)]">
          Last 7 days: {plural(week.visitors, "visitor")}, {plural(week.leads, "lead")}, {formatNumber(week.qualified)} qualified.
          {week.from.length ? ` Qualified from: ${week.from.map((f) => `${f.name} (${formatNumber(f.n)})`).join(", ")}.` : ""}
        </p>
      ) : <NotLoaded />}
    </Panel>
  );
}

function Lines({ items }: { items: { label: string; value: string; href?: string; tone?: string }[] }) {
  return (
    <dl className="flex flex-col divide-y divide-[var(--hairline)]">
      {items.map((i) => (
        <div key={i.label} className="flex min-h-11 items-center justify-between gap-4 py-1.5">
          <dt className="min-w-0 text-[14.5px] text-[var(--text)]">{i.href ? <Link href={i.href} className="focus-ring inline-flex min-h-11 items-center rounded-[8px] hover:underline">{i.label}</Link> : i.label}</dt>
          <dd className={`shrink-0 text-right text-[16px] font-semibold tabular-nums ${i.tone ?? "text-[var(--text)]"}`}>{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function FollowUpPanel({ f }: { f: FollowUps | null }) {
  return (
    <Panel title="Follow-ups" button="Open Follow-ups" href="/marketing/follow-ups">
      {f ? (
        <>
          <Lines
            items={[
              { label: "Waiting for your OK", value: formatNumber(f.waiting), href: "/marketing/follow-ups#waiting" },
              { label: "Going out today", value: formatNumber(f.today) },
              { label: "Going out in the next 7 days", value: formatNumber(f.week) },
              { label: "Replies waiting on you", value: formatNumber(f.replies), href: "/conversations" },
              { label: "Leads gone quiet", value: formatNumber(f.quiet) },
            ]}
          />
          <p className="text-[14px] leading-relaxed text-[var(--muted)]">{f.off.length ? f.off.join(" ") : "Plans and texts are on."} Quiet means no word in 3 days and no call booked.</p>
        </>
      ) : <NotLoaded />}
    </Panel>
  );
}

function Financials({ m }: { m: Money | null }) {
  return (
    <Panel title="Financials" button="Open Finance" href="/finance">
      {m ? (
        <>
          <Lines
            items={[
              ...m.lines.map((l) => ({ label: `${l.name}, ${monthLabel(m.before).split(" ")[0]}`, value: formatMoney(l.lastMonth) })),
              { label: "Monthly income right now", value: formatMoney(m.recurring.paying.monthly) },
              { label: `On trial (${formatNumber(m.recurring.trial.count)})`, value: formatMoney(m.recurring.trial.monthly) },
              { label: `Past due (${formatNumber(m.recurring.past_due.count)})`, value: formatMoney(m.recurring.past_due.monthly), tone: m.recurring.past_due.count ? "text-[var(--yellow)]" : undefined },
              { label: "Costs this month", value: formatMoney(m.thisMonth.costs) },
              ...(m.noCosts ? [] : [{ label: "Profit this month", value: formatMoney(m.thisMonth.profit), tone: m.thisMonth.profit < 0 ? "text-[var(--red)]" : undefined }]),
            ]}
          />
          {m.noCosts ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[var(--hairline-strong)] px-4 py-3">
              <p className="text-[14.5px] text-[var(--text)]">Enter your regular bills to see profit</p>
              <LinkButton href="/finance/costs">Open Costs</LinkButton>
            </div>
          ) : null}
        </>
      ) : <NotLoaded />}
    </Panel>
  );
}
