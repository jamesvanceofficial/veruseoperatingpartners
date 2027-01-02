import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/modules/automation/leads";
import { requireMarketing } from "@/modules/marketingOps/load";
import { Panel, Quiet, Screen } from "@/modules/marketingOps/ui/Screen";
import { listCampaigns } from "@/modules/outreach/campaigns";
import { listLists } from "@/modules/outreach/data";
import { getList, LIST_STATUS, listPeople, PEOPLE_FILTERS, summarize, type ListPerson } from "@/modules/outreach/lists";
import { listResults, RESULT_LABELS } from "@/modules/outreach/results";
import { prospectName, prospectStatus } from "@/modules/outreach/rules";
import { ListActions, RemoveFromList } from "@/modules/outreach/ui/ListActions";
import { LIST_TONE, listCounts } from "@/modules/outreach/ui/listLooks";
import { formatMoney } from "@/shared/format";
import { formatPhone } from "@/shared/phone";
import { listParams, pageNumber } from "@/shared/paging";
import { getViewer } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { createClient } from "@/shared/supabase/server";
import { Badge } from "@/shared/ui/Badge";
import { ListScreen } from "@/shared/ui/ListScreen";
import { LocalTime } from "@/shared/ui/LocalTime";
import { LinkButton } from "@/shared/ui/LinkButton";
import { Table } from "@/shared/ui/Table";

const name = (p: ListPerson) => <Link href={`/marketing/outreach/prospects/${p.id}`} className="text-link font-semibold">{prospectName(p)}</Link>;
const place = (p: ListPerson) => [p.city, p.state].filter(Boolean).join(", ") || "—";

const Top = ({ title, rows }: { title: string; rows: { name: string; n: number }[] }) => (
  <div>
    <h3 className="text-[15px] font-semibold">{title}</h3>
    {rows.length ? (
      <ul className="mt-1 text-[14.5px] leading-relaxed">
        {rows.map((r) => (
          <li key={r.name} className="[overflow-wrap:anywhere]">{r.name} <span className="tabular-nums text-[var(--muted)]">{r.n.toLocaleString("en-US")}</span></li>
        ))}
      </ul>
    ) : (
      <Quiet>Not known.</Quiet>
    )}
  </div>
);

/** Stage 76 — one list: a summary to judge it by, what came of it, and everyone on it. */
export default async function ListPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireMarketing();
  const { id } = await params;
  const query = await listParams(searchParams);
  const [supabase, { profile }] = [await createClient(), await getViewer()];
  const list = isUuid(id) ? await getList(supabase, id) : null;
  if (!list) notFound();
  const owner = profile?.role === "verus_admin";
  const path = `/marketing/outreach/lists/${id}`;
  const [summary, people, results, campaigns, lists, into, callOnly] = await Promise.all([
    summarize(supabase, id),
    listPeople(supabase, id, { q: query.q, show: query.show, page: pageNumber(query.page) }),
    listResults(createAdminClient(), owner),
    listCampaigns(supabase),
    listLists(supabase),
    list.merged_into ? getList(supabase, list.merged_into) : null,
    listPeople(supabase, id, { show: "phone_only", page: 1 }),
  ]);
  const r = results.lists.find((l) => l.id === id);
  return (
    <Screen title={list.name} subtitle={list.built_for ?? "Nothing was written down about what it was built for."} path={path} back={{ href: "/marketing/outreach/lists", label: "Lists" }}>
      <div className="flex flex-wrap items-center gap-3 text-[14.5px]">
        <Badge tone={LIST_TONE[list.status]}>{LIST_STATUS[list.status]}</Badge>
        <span>Built by {list.builder}, <LocalTime value={list.created_at} /></span>
        <LinkButton href={`${path}/calls`} className="min-h-11">Call list, {list.can_call.toLocaleString("en-US")}</LinkButton>
        {list.archived_at ? null : <LinkButton href={`/marketing/outreach/prospects/new?list=${id}`} className="min-h-11">Add a person</LinkButton>}
        {into ? <span>Merged into <Link href={`/marketing/outreach/lists/${into.id}`} className="text-link">{into.name}</Link></span> : null}
      </div>
      <Panel title={list.needs_review ? "Look it over" : "Summary"} note={list.needs_review ? "An AI added these people. That sent nothing to anyone. Mark it reviewed when you have looked at it, and it leaves Do next." : undefined}>
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4 xl:grid-cols-7">
          {listCounts().map((c) => (
            <div key={c.key}>
              <dt className="text-[14px] text-[var(--muted)]">{c.label}</dt>
              <dd className="text-[26px] font-bold tabular-nums">{list[c.key].toLocaleString("en-US")}</dd>
            </div>
          ))}
        </dl>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Top title="Most common business types" rows={summary.types} />
          <Top title="Most common states" rows={summary.states} />
        </div>
        {summary.sample.length && list.needs_review ? (
          <>
            <h3 className="text-[15px] font-semibold">{summary.sample.length === 1 ? "One person from it" : `${summary.sample.length} people from it`}</h3>
            <Table label="Sample" partial rows={summary.sample} columns={[
              { key: "name", header: "Name", render: name },
              { key: "title", header: "Job title", render: (p) => p.title ?? "—" },
              { key: "company", header: "Business", render: (p) => p.company ?? "—" },
              { key: "place", header: "Place", render: place },
              { key: "why_fit", header: "Why they fit", render: (p) => <span className="[overflow-wrap:anywhere]">{p.why_fit ?? "—"}</span> },
            ]} />
          </>
        ) : null}
      </Panel>
      <ListActions list={{ id, name: list.name, builtFor: list.built_for, archived: Boolean(list.archived_at), needsReview: list.needs_review, seenUpTo: list.ai_added_at, people: list.people }} campaigns={campaigns.map(({ id: key, name: n, status }) => ({ id: key, name: n, running: status === "running" }))} lists={lists.filter((l) => l.id !== id)} />
      <Panel title="What came of it" note={r?.campaigns.length ? `Attached to: ${r.campaigns.join(", ")}.` : "It isn't attached to a campaign."}>
        {r ? (
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            {RESULT_LABELS.filter(([k]) => k !== "money" || owner).map(([k, label]) => (
              <div key={k}>
                <dt className="text-[14px] text-[var(--muted)]">{label}</dt>
                <dd className="text-[20px] font-semibold tabular-nums">{k === "money" ? formatMoney(r.money ?? 0) : r[k]!.toLocaleString("en-US")}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </Panel>
      {r?.campaigns.length && callOnly.total ? (
        <Panel title="Call only" note={`${callOnly.total.toLocaleString("en-US")} ${callOnly.total === 1 ? "person has" : "people have"} a phone number only, so no campaign emails them. They are on the Call list.`}>
          <ul className="flex flex-col gap-2 text-[14.5px]">
            {callOnly.rows.slice(0, 10).map((p) => <li key={p.id}>{name(p)}{p.company ? `, ${p.company}` : ""} <span className="whitespace-nowrap text-[var(--muted)]">{p.phone ? formatPhone(p.phone) : ""}</span></li>)}
          </ul>
          <div className="flex flex-wrap gap-3">
            <LinkButton href={`${path}/calls`} className="min-h-11">Open the Call list</LinkButton>
            {callOnly.total > 10 ? <LinkButton href={`${path}?show=phone_only`} className="min-h-11">See all of them</LinkButton> : null}
          </div>
        </Panel>
      ) : null}
      <h2 className="text-[20px] leading-tight">People</h2>
      <ListScreen path={path} params={query} paged={people} search="Search by name, business, email, phone or city" filters={[{ name: "show", label: "Show", all: "Everyone", options: Object.entries(PEOPLE_FILTERS).map(([value, label]) => ({ value, label })) }]} empty={{ title: "Nobody is on this list", description: list.merged_into ? "They moved to the list it was merged into." : undefined }}>
        <RemoveFromList id={id}>
          <Table
            label="People on the list"
            partial
            rows={people.rows}
            columns={[
              { key: "tick", header: <span className="sr-only">Tick</span>, render: (p) => <input type="checkbox" name="person" value={p.id} aria-label={`Tick ${prospectName(p)}`} className="h-5 w-5 accent-[var(--mark)]" /> },
              { key: "name", header: "Name", render: name },
              { key: "company", header: "Business", render: (p) => <div>{p.company ?? "—"}{p.title ? <span className="block text-[14px] text-[var(--muted)]">{p.title}</span> : null}</div> },
              { key: "email", header: "Email", render: (p) => <span className="break-all">{p.email ?? "—"}</span> },
              { key: "phone", header: "Phone", render: (p) => (p.phone ? <span className="whitespace-nowrap">{formatPhone(p.phone)}</span> : "—") },
              { key: "place", header: "Place", render: place },
              { key: "was_known", header: "To COMPASS", render: (p) => (p.was_known ? "Already known" : "New") },
              { key: "why_fit", header: "Why they fit", render: (p) => <span className="[overflow-wrap:anywhere]">{p.why_fit ?? "—"}</span> },
              { key: "status", header: "Status", render: (p) => { const s = prospectStatus(p, null); return p.blocked && s.tone !== "red" ? <Badge tone="red">Can&apos;t be contacted</Badge> : <Badge tone={s.tone}>{s.label}</Badge>; } },
            ]}
          />
        </RemoveFromList>
      </ListScreen>
    </Screen>
  );
}
