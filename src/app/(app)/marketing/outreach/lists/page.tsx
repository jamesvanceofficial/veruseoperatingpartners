import Link from "next/link";
import { requireMarketing } from "@/modules/marketingOps/load";
import { Panel, Screen } from "@/modules/marketingOps/ui/Screen";
import { LIST_STATUS, listOutreachLists } from "@/modules/outreach/lists";
import { listResults } from "@/modules/outreach/results";
import { LIST_TONE, listCounts } from "@/modules/outreach/ui/listLooks";
import { OutreachTabs } from "@/modules/outreach/ui/OutreachTabs";
import { ResultsTable } from "@/modules/outreach/ui/ResultsTable";
import { listParams, loadList, pageNumber } from "@/shared/paging";
import { getViewer } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { createClient } from "@/shared/supabase/server";
import { Badge } from "@/shared/ui/Badge";
import { ListScreen } from "@/shared/ui/ListScreen";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Table } from "@/shared/ui/Table";

const PATH = "/marketing/outreach/lists";

/** Stage 76 — every list of prospects, who built it, and what came of it. */
export default async function ListsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireMarketing();
  const params = await listParams(searchParams);
  const [supabase, { profile }] = [await createClient(), await getViewer()];
  const owner = profile?.role === "verus_admin";
  const [paged, results] = await Promise.all([
    loadList("lists", () => listOutreachLists(supabase, { q: params.q, status: params.status, page: pageNumber(params.page) })),
    listResults(createAdminClient(), owner).catch((err) => {
      console.error("[lists] results not loaded:", (err as { message?: string })?.message ?? "unknown error");
      return null;
    }),
  ]);
  const here = new Set(paged?.rows.map((l) => l.id));
  const names = new Map(results?.lists.flatMap((l) => (l.connectionId ? [[l.connectionId, l.builder] as const] : [])));
  return (
    <Screen title="Lists" subtitle="Named groups of prospects. Nobody on a list is written to until you attach it to a campaign and launch that." path={PATH}>
      <OutreachTabs now="lists" />
      <ListScreen path={PATH} params={params} paged={paged} search="Search by list or builder" filters={[{ name: "status", label: "Status", all: "All but archived", options: Object.entries(LIST_STATUS).map(([value, label]) => ({ value, label })) }]} empty={{ title: "No lists yet", description: "An import makes one by itself. An AI connected under Settings > Integrations can build them too.", actionLabel: "Import prospects", actionHref: "/marketing/outreach/import" }}>
        <Table
          label="Lists"
          partial
          rows={paged?.rows ?? []}
          columns={[
            { key: "name", header: "List", render: (l) => <div className="min-w-[160px]"><Link href={`${PATH}/${l.id}`} className="text-link font-semibold [overflow-wrap:anywhere]">{l.name}</Link>{l.can_call ? <Link href={`${PATH}/${l.id}/calls`} className="text-link flex min-h-11 items-center text-[14px]">Call list</Link> : null}{l.built_for ? <span className="block text-[14px] text-[var(--muted)] [overflow-wrap:anywhere]">{l.built_for}</span> : null}</div> },
            { key: "builder", header: "Built by", render: (l) => <div>{l.builder}<span className="block text-[14px] text-[var(--muted)]"><LocalTime value={l.created_at} /></span></div> },
            { key: "status", header: "Status", render: (l) => <Badge tone={LIST_TONE[l.status]}>{LIST_STATUS[l.status]}</Badge> },
            ...listCounts().filter((c) => c.key !== "new" && c.key !== "known").map((c) => ({ key: c.key, header: <span className="inline-block max-w-[9em] whitespace-normal">{c.label}</span>, align: "right" as const, render: (l: NonNullable<typeof paged>["rows"][number]) => l[c.key].toLocaleString("en-US") })),
          ]}
        />
      </ListScreen>
      {paged?.total && results ? (
        <Panel title="What came of them" note="The lists above, each AI in total, and everything together. People on two lists count once for their AI.">
          <ResultsTable
            owner={owner}
            rows={[
              ...results.lists.filter((l) => here.has(l.id)).map((l) => ({ id: l.id, name: l.name, href: `${PATH}/${l.id}`, campaigns: l.campaigns, r: l })),
              ...[...results.byConnection].map(([id, r]) => ({ id, name: `${names.get(id)}, all lists`, strong: true, r })),
              { id: "all", name: "All lists", strong: true, r: results.total },
            ]}
          />
        </Panel>
      ) : null}
    </Screen>
  );
}
