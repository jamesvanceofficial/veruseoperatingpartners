import Link from "next/link";
import { ClientHome } from "@/modules/clientPortal/screens";
import { section } from "@/modules/dashboard/data";
import { getTodayNumbers, listNeeds, listSetup, type Need, type TodayNumbers } from "@/modules/dashboard/needs";
import { loadFinance } from "@/modules/finance/data";
import { monthOf, monthTotals } from "@/modules/finance/rules";
import { getMarketingSettings } from "@/modules/marketingOps/settings";
import { CLOSE_STEPS, STEPS } from "@/modules/opportunities/path";
import { dayBounds } from "@/shared/dayBounds";
import { formatMoney, formatNumber } from "@/shared/format";
import { NUMBERED_GROUPS } from "@/shared/nav";
import { ownerToday, ownerZone } from "@/shared/ownerTime";
import { listParams, pageNumber } from "@/shared/paging";
import { getViewer } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { createClient } from "@/shared/supabase/server";
import { Card } from "@/shared/ui/Card";
import { LinkButton } from "@/shared/ui/LinkButton";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Pager } from "@/shared/ui/Pager";
import { PageShell } from "@/shared/ui/PageShell";

export const metadata = { title: "Today" };

/** Stage 70 — where every day starts: the five steps, how close the open leads are, and what waits for a person. */
export default async function TodayPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { staff, clientOrgId, profile } = await getViewer();
  if (clientOrgId) return <ClientHome orgId={clientOrgId} />;
  if (!staff) return <PageShell title="No access" subtitle="This login can't see a company. If you think it should, reply to the last email you got from VERUS."><></></PageShell>;
  const params = await listParams(searchParams);
  return <Today owner={profile?.role === "verus_admin"} page={pageNumber(params.page)} />;
}

async function Today({ owner, page }: { owner: boolean; page: number }) {
  const [supabase, admin] = [await createClient(), createAdminClient()];
  const month = monthOf(ownerToday());
  const [numbers, meta, money, needs, setup] = await Promise.all([
    section("numbers", getTodayNumbers(supabase, dayBounds(`${month}-01`, ownerZone()).from)),
    section("ads", getMarketingSettings(supabase)),
    owner ? section("money", loadFinance(admin).then((f) => monthTotals(f.entries, monthOf(f.today)).received)) : null,
    section("needs", listNeeds(admin, page)),
    page === 1 ? section("setup", listSetup(admin, owner)) : [],
  ]);
  const n = (value: number | undefined | null) => (value === undefined || value === null ? "—" : formatNumber(value));
  const s = (count: number | undefined, one: string, many: string) => (count === 1 ? one : many);
  const cards = [
    { says: "Get them to us", href: "/marketing", value: meta?.meta_key_saved_at ? n(numbers?.ads) : "—", what: meta?.meta_key_saved_at ? s(numbers?.ads, "ad running", "ads running") : "ads running, not known until Facebook ads are connected" },
    { says: "Turn them into a client", href: "/crm-pipeline", value: n(numbers?.open), what: s(numbers?.open, "open lead", "open leads") },
    { says: "Build what they bought", href: "/build-packages", value: n(numbers?.builds), what: s(numbers?.builds, "build in progress", "builds in progress") },
    { says: "Look after them", href: "/clients", value: n(numbers?.clients), what: s(numbers?.clients, "active client", "active clients") },
    { says: "See the money", href: owner ? "/finance" : null, value: money === null ? "—" : formatMoney(money), what: owner ? "received this month" : "only the owner sees this" },
  ];
  return (
    <PageShell title="Today" subtitle="How a stranger becomes a paying client, left to right.">
      <ol aria-label="The five steps" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((c, i) => {
          const inside = (
            <>
              <span className="flex items-center gap-2.5">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--mark)] text-[14px] font-bold text-[var(--ground)]">{i + 1}</span>
                <span className="text-[16px] font-semibold text-[var(--text)]">{NUMBERED_GROUPS[i]}</span>
              </span>
              <span className="text-[14px] text-[var(--muted)]">{c.says}</span>
              <span className="mt-auto pt-2">
                <span className="block text-[28px] font-bold leading-none tabular-nums text-[var(--text)]">{c.value}</span>
                <span className="mt-1.5 block text-[14px] text-[var(--muted)]">{c.what}</span>
              </span>
            </>
          );
          const look = "flex h-full min-h-11 flex-col gap-2 rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)] p-5";
          return <li key={c.says}>{c.href ? <Link href={c.href} className={`${look} focus-ring hover:border-[var(--mark)]`}>{inside}</Link> : <div className={look}>{inside}</div>}</li>;
        })}
      </ol>

      <section aria-labelledby="meter" className="flex flex-col gap-4">
        <h2 id="meter" className="text-[20px] leading-tight text-[var(--text)]">How close your open leads are</h2>
        <Card>{numbers ? <Meter numbers={numbers} /> : <NotLoaded />}</Card>
      </section>

      <section aria-labelledby="needs" className="flex flex-col gap-4">
        <h2 id="needs" className="text-[20px] leading-tight text-[var(--text)]">Needs you today</h2>
        <Card>
          {!needs || !setup ? <NotLoaded /> : null}
          {needs && setup && !needs.total && !setup.length ? <p className="text-[14.5px] text-[var(--muted)]">Nothing is waiting on you.</p> : null}
          <ul className="flex flex-col divide-y divide-[var(--hairline)]">
            {[...(needs?.rows ?? []), ...(setup ?? [])].map((x) => (
              <Row key={x.id} x={x} />
            ))}
          </ul>
          {needs && needs.total > needs.rows.length ? <div className="pt-4"><Pager paged={needs} path="/dashboard" hash="#needs" /></div> : null}
        </Card>
      </section>
    </PageShell>
  );
}

const NotLoaded = () => <p className="text-[14px] text-[var(--muted)]">This couldn&apos;t be loaded. Reload the page to try again.</p>;

function Row({ x }: { x: Need }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-64">
        <p className="text-[13px] font-semibold text-[var(--accent-text)]">{x.step}</p>
        <p className="text-[14.5px] text-[var(--text)] [overflow-wrap:anywhere]">{x.line}{x.at ? <span className="text-[var(--muted)]"> <LocalTime value={x.at} /></span> : null}</p>
      </div>
      <LinkButton href={x.href}>{x.button}</LinkButton>
    </li>
  );
}

/** All open leads together: how many sit at each step on the way to signing, and how many signed this month. */
function Meter({ numbers }: { numbers: TodayNumbers }) {
  const most = Math.max(1, ...Object.values(numbers.steps));
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col gap-2">
        {STEPS.slice(0, CLOSE_STEPS - 1).map((s) => {
          const count = numbers.steps[s.step] ?? 0;
          return (
            <li key={s.step}>
              <Link href={`/crm-pipeline?step=${s.step}`} className="focus-ring grid min-h-11 grid-cols-[minmax(0,150px)_minmax(0,1fr)_auto] items-center gap-3 rounded-[10px] text-[14.5px] text-[var(--text)] hover:bg-[var(--surface-strong)]">
                <span>{s.plural}</span>
                <span className="h-2.5 rounded-full bg-[var(--hairline)]" aria-hidden>
                  <span className="block h-full rounded-full bg-[var(--mark)]" style={{ width: `${(count / most) * 100}%` }} />
                </span>
                <span className="min-w-8 text-right font-semibold tabular-nums">{formatNumber(count)}</span>
              </Link>
            </li>
          );
        })}
      </ol>
      <p className="text-[14.5px] text-[var(--muted)]">
        <span className="font-semibold text-[var(--text)]">{formatNumber(numbers.closed)}</span> closed this month. Closed means the first payment came in.
      </p>
    </div>
  );
}
