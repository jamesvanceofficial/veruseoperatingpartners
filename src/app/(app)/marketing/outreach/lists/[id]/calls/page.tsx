import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/modules/automation/leads";
import { OUTCOME_WORDS } from "@/modules/callScript/script";
import { requireMarketing } from "@/modules/marketingOps/load";
import { Screen } from "@/modules/marketingOps/ui/Screen";
import { businessUrl } from "@/modules/organizations/tabs";
import { CALL_FILTERS, getList, listCalls } from "@/modules/outreach/lists";
import { prospectName } from "@/modules/outreach/rules";
import { listParams, pageNumber } from "@/shared/paging";
import { formatPhone } from "@/shared/phone";
import { createClient } from "@/shared/supabase/server";
import { LinkButton } from "@/shared/ui/LinkButton";
import { ListScreen } from "@/shared/ui/ListScreen";
import { LocalTime } from "@/shared/ui/LocalTime";

/** Stage 77 — the people on a list who can be called, one after the other. */
export default async function CallListPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireMarketing();
  const { id } = await params;
  const query = await listParams(searchParams);
  const supabase = await createClient();
  const list = isUuid(id) ? await getList(supabase, id) : null;
  if (!list) notFound();
  const people = await listCalls(supabase, id, { q: query.q, show: query.show, page: pageNumber(query.page) });
  const path = `/marketing/outreach/lists/${id}/calls`;
  return (
    <Screen title="Call list" subtitle={`${list.name}. ${list.can_call.toLocaleString("en-US")} ${list.can_call === 1 ? "person" : "people"} can be called. Nobody is called or texted by itself.`} path={path} back={{ href: `/marketing/outreach/lists/${id}`, label: list.name }}>
      <p className="text-[15px]"><span className="text-[var(--muted)]">Built for:</span> {list.built_for ?? "Nothing was written down. Add it on the list's page, since the call script says it out loud."}</p>
      <ListScreen path={path} params={query} paged={people} search="Search by name, business, phone or city" filters={[{ name: "show", label: "Show", all: "Everyone", options: Object.entries(CALL_FILTERS).map(([value, label]) => ({ value, label })) }]} empty={{ title: "Nobody on this list can be called", description: "They have no phone number, or asked not to be contacted." }}>
        <ol className="flex flex-col divide-y divide-[var(--hairline)] rounded-[20px] border border-[var(--hairline)] bg-[var(--surface)]">
          {people.rows.map((p) => (
            <li key={p.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:p-5">
              <div className="min-w-0 [overflow-wrap:anywhere]">
                <Link href={`/marketing/outreach/prospects/${p.id}`} className="text-link inline-flex min-h-11 items-center text-[16px] font-semibold sm:min-h-0">{prospectName(p)}</Link>
                <p className="text-[14.5px]">{[p.title, p.company, p.industry, [p.city, p.state].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || "Nothing else is known about them."}</p>
                {list.built_for ? <p className="mt-1 text-[14px] text-[var(--muted)]">Built for: {list.built_for}</p> : null}
                {p.why_fit ? <p className="mt-1 max-w-[80ch] text-[14px] text-[var(--muted)]">Why they fit: {p.why_fit}</p> : null}
                {p.outcome ? (
                  <p className="mt-1 text-[14px]">
                    {OUTCOME_WORDS[p.outcome]}{p.outcome === "no_answer" ? `, ${p.tries} ${p.tries === 1 ? "try" : "tries"}` : ""}{p.call_back_at ? <>, <LocalTime value={p.call_back_at} /></> : null} <span className="text-[var(--muted)]">Last call <LocalTime value={p.outcome_at} /></span>
                  </p>
                ) : null}
              </div>
              {p.lead_org_id ? (
                <LinkButton href={businessUrl(p.lead_org_id)} className="min-h-11 shrink-0 self-start sm:self-center">A lead now: open the business</LinkButton>
              ) : (
                <LinkButton href={`/marketing/outreach/prospects/${p.id}/call?list=${id}`} variant="primary" className="min-h-11 shrink-0 self-start whitespace-nowrap sm:self-center">Call {formatPhone(p.phone)}</LinkButton>
              )}
            </li>
          ))}
        </ol>
      </ListScreen>
    </Screen>
  );
}
