import { notFound } from "next/navigation";
import { isUuid } from "@/modules/automation/leads";
import { AiConnectionControls } from "@/modules/integrations/ai/AiConnectionsPanel";
import { getAiConnection, LIMITS, listAiCalls, WAYS } from "@/modules/integrations/ai/connections";
import { Heading } from "@/modules/integrations/ui/Heading";
import { listResults } from "@/modules/outreach/results";
import { ResultsTable } from "@/modules/outreach/ui/ResultsTable";
import { listParams, pageNumber } from "@/shared/paging";
import { requireAdminPage } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { Badge } from "@/shared/ui/Badge";
import { Card } from "@/shared/ui/Card";
import { LinkButton } from "@/shared/ui/LinkButton";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Pager } from "@/shared/ui/Pager";
import { PageShell } from "@/shared/ui/PageShell";
import { Table } from "@/shared/ui/Table";

export const metadata = { title: "AI connection | COMPASS", robots: { index: false } };

/** Stage 76 — one AI connection: switch, key, limits, results and the log. The owner only. */
export default async function AiConnectionPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const { id } = await params;
  const admin = createAdminClient();
  const c = isUuid(id) ? await getAiConnection(admin, id) : null;
  if (!c) notFound();
  const path = `/settings/integrations/ai/${id}`;
  const [log, results] = await Promise.all([listAiCalls(admin, id, pageNumber((await listParams(searchParams)).page)), listResults(admin, true)]);
  const total = results.byConnection.get(id);
  return (
    <PageShell title={c.name} subtitle={c.warm_leads ? "An AI that builds lists of prospects and may add warm leads. It can do nothing else." : "An AI that builds lists of prospects. It can do nothing else."} actions={<><LinkButton href="/settings/integrations?tab=ai" variant="ghost">All AI connections</LinkButton><LinkButton href={`${path}/connect`} variant="primary">Connect an AI</LinkButton></>}>
      <AiConnectionControls c={c} limits={LIMITS} />
      {total ? (
        <Card className="flex flex-col gap-4">
          <Heading title="What came of its lists" />
          <ResultsTable owner rows={[...results.lists.filter((l) => l.connectionId === id).map((l) => ({ id: l.id, name: l.name, href: `/marketing/outreach/lists/${l.id}`, campaigns: l.campaigns, r: l })), { id: "all", name: "All its lists", strong: true, r: total }]} />
        </Card>
      ) : null}
      <Card className="flex flex-col gap-4">
        <Heading title="Log" note={`Every call, latest first. Today: ${c.today.toLocaleString("en-US")} of ${c.per_day.toLocaleString("en-US")}.`} />
        {log.total ? (
          <>
            <Table
              label="Calls"
              partial
              rows={log.rows}
              columns={[
                { key: "at", header: "When", render: (x) => <LocalTime value={x.at} /> },
                { key: "way", header: "Through", render: (x) => WAYS[x.way] },
                { key: "ok", header: "Result", render: (x) => <Badge tone={x.ok ? "green" : "red"}>{x.ok ? "Done" : "Refused"}</Badge> },
                { key: "what", header: "What it did", render: (x) => <span className="[overflow-wrap:anywhere]">{x.what}</span> },
                { key: "people", header: "People", align: "right", render: (x) => x.people?.toLocaleString("en-US") ?? "—" },
                { key: "message", header: "Details", render: (x) => (
                  <div className="[overflow-wrap:anywhere]">
                    {x.message ?? (x.refusals.length ? null : "—")}
                    {x.refusals.length ? (
                      <details>
                        <summary className="cursor-pointer py-1">{x.refusals.length === 1 ? "One refused" : `${x.refusals.length} refused`}</summary>
                        <ul className="max-h-72 overflow-y-auto text-[14px] text-[var(--muted)]">{x.refusals.map((r, i) => <li key={i}>{r.who}: {r.why}</li>)}</ul>
                      </details>
                    ) : null}
                  </div>
                ) },
              ]}
            />
            <Pager paged={log} path={path} params={{}} />
          </>
        ) : (
          <p className="text-[14px] text-[var(--muted)]">It hasn&apos;t called yet.</p>
        )}
      </Card>
    </PageShell>
  );
}
