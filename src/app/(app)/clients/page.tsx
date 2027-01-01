import Link from "next/link";
import { loadFinance, payingByBusiness } from "@/modules/finance/data";
import { PLACE_LABELS } from "@/modules/opportunities/path";
import { StatusNote } from "@/modules/opportunities/StatusNote";
import { STAGE_LABELS, STAGE_TONE } from "@/modules/opportunities/labels";
import { listOrganizations } from "@/modules/organizations/data";
import { HEALTH_LABELS, ORG_TYPE_LABELS, ORG_TYPES, type OrganizationType } from "@/modules/organizations/labels";
import type { OrganizationListRow } from "@/modules/organizations/types";
import { formatMoney } from "@/shared/format";
import { listParams, loadList, pageNumber } from "@/shared/paging";
import { getViewer, requireStaffPage } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { createClient } from "@/shared/supabase/server";
import { Badge } from "@/shared/ui/Badge";
import { LinkButton } from "@/shared/ui/LinkButton";
import { ListScreen } from "@/shared/ui/ListScreen";
import { PageShell } from "@/shared/ui/PageShell";
import { Table, type TableColumn } from "@/shared/ui/Table";

export const metadata = { title: "All clients" };

/** The owner's figure, the same as in Finance. */
async function payingNow(): Promise<Map<string, number> | null> {
  try {
    return payingByBusiness(await loadFinance(createAdminClient()));
  } catch (err) {
    console.error("[finance] list figures not loaded:", (err as { message?: string })?.message ?? "unknown error");
    return null;
  }
}

/** Stage 70 — clients first; every other business VERUS knows is one choice away. */
export default async function ClientsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage();
  const params = await listParams(searchParams);
  const supabase = await createClient();
  const owner = (await getViewer()).profile?.role === "verus_admin";
  const type = ORG_TYPES.find((t) => t === params.type) as OrganizationType | undefined;
  const types = type ? [type] : params.type === "all" ? undefined : ["active_client"];
  const [paged, paying] = await Promise.all([loadList("clients", () => listOrganizations(supabase, { q: params.q, types, status: params.status, page: pageNumber(params.page) })), owner ? payingNow() : null]);

  const columns: TableColumn<OrganizationListRow>[] = [
    {
      key: "name",
      header: "Business",
      sort: (r) => r.name,
      render: (r) => (
        <span className="inline-flex flex-wrap items-center gap-2">
          <Link href={`/organizations/${r.id}`} className="text-link inline-flex min-h-11 items-center font-semibold">{r.name}</Link>
          {r.isDemo ? <Badge tone="yellow">Demo</Badge> : null}
          {r.status === "inactive" ? <Badge>{PLACE_LABELS.inactive}</Badge> : null}
        </span>
      ),
    },
    { key: "type", header: "Kind", sort: (r) => ORG_TYPE_LABELS[r.type], render: (r) => <Badge tone={r.type === "active_client" ? "green" : "neutral"}>{ORG_TYPE_LABELS[r.type]}</Badge> },
    {
      key: "stage",
      header: "Where they stand",
      render: (r) =>
        r.reason ? (
          <span className="flex flex-col items-start gap-1">
            <Badge tone={r.reason.tone}>{r.reason.label}</Badge>
            <StatusNote status={r.reason} />
          </span>
        ) : r.stage && r.type !== "active_client" ? (
          <Badge tone={STAGE_TONE[r.stage]}>{STAGE_LABELS[r.stage]}</Badge>
        ) : r.type === "active_client" ? (
          "Client"
        ) : (
          "—"
        ),
    },
    { key: "industry", header: "Industry", sort: (r) => r.industry, render: (r) => r.industry ?? "—" },
    { key: "owner", header: "Looked after by", sort: (r) => r.ownerName, render: (r) => r.ownerName ?? "—" },
    { key: "score", header: "Assessment score", align: "right", sort: (r) => r.latestScore, render: (r) => (r.latestScore !== null ? `${r.latestScore}, ${r.latestBand ?? "—"}` : "—") },
    { key: "health", header: "Client health", sort: (r) => r.healthStatus, render: (r) => (r.healthStatus ? <Badge tone={r.healthStatus}>{HEALTH_LABELS[r.healthStatus]}</Badge> : "—") },
    ...(paying ? [{ key: "paying", header: "Paying a month", align: "right" as const, sort: (r: OrganizationListRow) => paying.get(r.id) ?? 0, render: (r: OrganizationListRow) => (paying.has(r.id) ? formatMoney(paying.get(r.id)!) : "—") }] : []),
  ];
  return (
    <PageShell title="All clients" subtitle="Everyone you look after. Choose one to open its page." actions={<LinkButton href="/organizations/new" variant="primary">Add a business</LinkButton>}>
      <ListScreen
        path="/clients"
        params={params}
        filters={[
          { name: "type", label: "Kind of business", all: "Clients", options: [...ORG_TYPES.filter((t) => t !== "active_client").map((t) => ({ value: t, label: ORG_TYPE_LABELS[t] })), { value: "all", label: "Every business" }] },
          { name: "status", label: "Active or inactive", all: "Active", options: [{ value: "inactive", label: "Inactive" }, { value: "all", label: "Active and inactive" }] },
        ]}
        paged={paged}
        empty={{ title: "No clients yet", description: "A business becomes a client by itself when it accepts a proposal.", actionLabel: "Open the pipeline", actionHref: "/crm-pipeline" }}
      >
        <Table label="Clients" dense columns={columns} rows={paged?.rows ?? []} partial={(paged?.total ?? 0) > (paged?.rows.length ?? 0)} />
      </ListScreen>
    </PageShell>
  );
}
