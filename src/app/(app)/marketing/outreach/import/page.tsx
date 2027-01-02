import Link from "next/link";
import { listConnections } from "@/modules/integrations/connections";
import { requireMarketing } from "@/modules/marketingOps/load";
import { Panel, Quiet, Screen } from "@/modules/marketingOps/ui/Screen";
import { listImports, listLists } from "@/modules/outreach/data";
import { REMOVED_LABELS, type RemovedReason } from "@/modules/outreach/rules";
import { ApolloPull } from "@/modules/outreach/ui/ApolloPull";
import { ImportForm } from "@/modules/outreach/ui/ImportForm";
import { OutreachTabs } from "@/modules/outreach/ui/OutreachTabs";
import { getViewer } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { createClient } from "@/shared/supabase/server";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Table } from "@/shared/ui/Table";

const SOURCES: Record<string, string> = { csv: "CSV file", apollo: "Apollo", webhook: "Webhook", api: "API key" };

export default async function ImportPage() {
  await requireMarketing();
  const supabase = await createClient();
  const [lists, imports, { profile }] = await Promise.all([listLists(supabase), listImports(supabase), getViewer()]);
  const isOwner = profile?.role === "verus_admin";
  const apollo = isOwner ? (await listConnections(createAdminClient())).builtIn.find((c) => c.kind === "apollo") : undefined;
  const names = lists.map((l) => l.name);
  const listName = new Map(lists.map((l) => [l.id, l.name]));
  return (
    <Screen title="Import prospects" subtitle="Importing emails nobody. You add people to a campaign afterwards." path="/marketing/outreach/import">
      <OutreachTabs now="import" />
      <ImportForm lists={names} />
      {isOwner ? (
        apollo?.connected ? (
          <ApolloPull lists={names} />
        ) : (
          <Panel title="Pull from Apollo">
            <Quiet>
              Apollo isn&apos;t connected. Add its key under <Link href="/settings/integrations?tab=connections" className="text-link">Integrations</Link>, or import a CSV export from Apollo above.
            </Quiet>
          </Panel>
        )
      ) : null}
      {imports.length ? (
        <Panel title="Imports">
          <Table
            label="Imports"
            rows={imports}
            columns={[
              { key: "created_at", header: "When", sort: (i) => i.created_at, render: (i) => <LocalTime value={i.created_at} /> },
              { key: "source", header: "From", render: (i) => [SOURCES[i.source] ?? i.source, i.file_name].filter(Boolean).join(": ") },
              { key: "list_id", header: "List", render: (i) => (i.list_id ? <Link href={`/marketing/outreach/lists/${i.list_id}`} className="text-link">{listName.get(i.list_id) ?? "Open the list"}</Link> : "—") },
              { key: "kept", header: "New", sort: (i) => i.kept, render: (i) => `${i.kept} of ${i.total}` },
              { key: "known", header: "Already known", sort: (i) => i.known },
              { key: "removed", header: "Left out", render: (i) => Object.entries(i.removed).map(([why, n]) => `${n} ${REMOVED_LABELS[why as RemovedReason]?.toLowerCase() ?? why}`).join("; ") || "—" },
            ]}
          />
        </Panel>
      ) : null}
    </Screen>
  );
}
