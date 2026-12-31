import Link from "next/link";
import { PageShell } from "@/shared/ui/PageShell";
import { LinkButton } from "@/shared/ui/LinkButton";
import { Table, type TableColumn } from "@/shared/ui/Table";
import { Badge } from "@/shared/ui/Badge";
import { EmptyState } from "@/shared/ui/EmptyState";
import { Input, Select } from "@/shared/ui/FormField";
import { Button } from "@/shared/ui/Button";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { getSessionUser, getMyProfile, requireStaffPage } from "@/shared/session";
import { isVerusStaff } from "@/shared/roles";
import { listOrganizations } from "@/modules/organizations/data";
import { ORG_TYPES, ORG_TYPE_LABELS, HEALTH_LABELS } from "@/modules/organizations/labels";
import { formatCurrency } from "@/shared/format";
import { loadFinance, payingByBusiness } from "@/modules/finance/data";
import { PIPELINE_STAGES, STAGE_LABELS, STAGE_TONE } from "@/modules/opportunities/labels";
import { StatusNote } from "@/modules/opportunities/StatusNote";
import { createAdminClient } from "@/shared/supabase/admin";
import type { OrganizationListRow } from "@/modules/organizations/types";

export default async function OrganizationsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; type?: string; status?: string }>;
}) {
  await requireStaffPage();
  const params = await searchParams;

  const user = await getSessionUser();
  const profileResult = user ? await getMyProfile(user.id) : ({ status: "not_configured" } as const);
  const canCreate = profileResult.status === "ok" && isVerusStaff(profileResult.profile.role);

  let rows: OrganizationListRow[] = [];
  let loadError = false;
  try {
    const supabase = await createServerSupabase();
    rows = await listOrganizations(supabase, { q: params.q, type: params.type, status: params.status });
  } catch {
    loadError = true;
  }

  // The owner's figure, the same as in Finance.
  let paying: Map<string, number> | null = null;
  if (profileResult.status === "ok" && profileResult.profile.role === "verus_admin") {
    try {
      paying = payingByBusiness(await loadFinance(createAdminClient()));
    } catch (err) {
      console.error("[finance] list figures not loaded:", (err as { message?: string })?.message ?? "unknown error");
    }
  }

  const hasFilters = Boolean(params.q || params.type || params.status);

  const columns: TableColumn<OrganizationListRow>[] = [
    {
      key: "name",
      header: "Name",
      sort: (row) => row.name,
      render: (row) => (
        <Link href={`/organizations/${row.id}`} className="font-medium text-[var(--text)] hover:text-[var(--accent-text)]">
          {row.name}
          {row.isDemo ? <span className="ml-2"><Badge tone="yellow">Demo</Badge></span> : null}
          {row.status === "inactive" ? <span className="ml-2"><Badge>Inactive</Badge></span> : null}
        </Link>
      ),
    },
    { key: "type", header: "Type", sort: (row) => ORG_TYPE_LABELS[row.type], render: (row) => <Badge tone="accent">{ORG_TYPE_LABELS[row.type]}</Badge> },
    {
      key: "stage",
      header: "Stage",
      sort: (row) => (row.stage ? PIPELINE_STAGES.indexOf(row.stage) : null),
      render: (row) =>
        row.stage ? (
          <span className="flex flex-col items-start gap-1">
            <Badge tone={row.reason?.tone ?? STAGE_TONE[row.stage]}>{row.reason?.label ?? STAGE_LABELS[row.stage]}</Badge>
            {row.reason ? <StatusNote status={row.reason} /> : null}
          </span>
        ) : row.type === "active_client" ? (
          <Badge tone="green">Client</Badge>
        ) : (
          "—"
        ),
    },
    { key: "industry", header: "Industry", sort: (row) => row.industry, render: (row) => row.industry ?? "—" },
    { key: "ownerName", header: "Owner", sort: (row) => row.ownerName, render: (row) => row.ownerName ?? "—" },
    {
      key: "latestScore",
      header: "Enterprise Score",
      sort: (row) => row.latestScore,
      render: (row) => (row.latestScore !== null ? `${row.latestScore} · ${row.latestBand ?? "—"}` : "—"),
    },
    {
      key: "healthStatus",
      header: "Client Health",
      sort: (row) => row.healthStatus,
      render: (row) => (row.healthStatus ? <Badge tone={row.healthStatus}>{HEALTH_LABELS[row.healthStatus]}</Badge> : "—"),
    },
    ...(paying ? [{ key: "paying", header: "Paying a month", align: "right" as const, sort: (row: OrganizationListRow) => paying.get(row.id) ?? 0, render: (row: OrganizationListRow) => formatCurrency(paying.get(row.id) ?? 0) }] : []),
  ];

  return (
    <PageShell title="Organizations" subtitle="Every company VERUS does business with — prospects, clients, vendors, and partners.">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <form method="GET" className="flex flex-wrap items-center gap-3">
          <Input name="q" placeholder="Search by name…" defaultValue={params.q ?? ""} className="w-56" />
          <Select name="type" defaultValue={params.type ?? ""}>
            <option value="">All types</option>
            {ORG_TYPES.map((t) => (
              <option key={t} value={t}>
                {ORG_TYPE_LABELS[t]}
              </option>
            ))}
          </Select>
          <Select name="status" defaultValue={params.status ?? ""}>
            <option value="">Active companies</option>
            <option value="inactive">Inactive companies</option>
            <option value="all">Active and inactive</option>
          </Select>
          <Button type="submit" variant="secondary">
            Filter
          </Button>
          {hasFilters ? (
            <Link href="/organizations" className="text-[14px] text-[var(--muted)] hover:text-[var(--text)]">
              Clear
            </Link>
          ) : null}
        </form>
        {canCreate ? (
          <LinkButton href="/organizations/new" variant="primary">
            New organization
          </LinkButton>
        ) : null}
      </div>

      {loadError ? (
        <EmptyState
          title="Organizations aren't available yet"
          description="The database migrations may not have been run yet — check back once they are."
        />
      ) : rows.length === 0 ? (
        <EmptyState
          title={hasFilters ? "No organizations match your filters" : "No active organizations"}
          description={hasFilters ? "Try a different search or clear your filters." : "Add the first company VERUS is working with."}
          actionLabel={!hasFilters && canCreate ? "Add a company" : undefined}
          actionHref="/organizations/new"
        />
      ) : (
        <Table columns={columns} rows={rows} />
      )}
    </PageShell>
  );
}
