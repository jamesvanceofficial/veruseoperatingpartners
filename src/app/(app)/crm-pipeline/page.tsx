import Link from "next/link";
import { CloseMeter } from "@/modules/opportunities/PathParts";
import { PLACE_LABELS, PLACE_TONE, STEPS, stepLabel } from "@/modules/opportunities/path";
import { countSteps, listBusinesses, listSources, PLACE_FILTERS, type Business, type PipelineFilters } from "@/modules/opportunities/pipeline";
import { formatDate } from "@/shared/format";
import { listParams, loadList, pageNumber } from "@/shared/paging";
import { requireStaffPage } from "@/shared/session";
import { createClient } from "@/shared/supabase/server";
import { Badge } from "@/shared/ui/Badge";
import { buttonClassName } from "@/shared/ui/buttonStyles";
import { LinkButton } from "@/shared/ui/LinkButton";
import { ListScreen } from "@/shared/ui/ListScreen";
import { PageShell } from "@/shared/ui/PageShell";
import { Table, type TableColumn } from "@/shared/ui/Table";

export const metadata = { title: "Pipeline" };

const COLUMNS: TableColumn<Business & { id: string }>[] = [
  {
    key: "name",
    header: "Business",
    render: (b) => (
      <span className="flex flex-col">
        <Link href={`/organizations/${b.org_id}`} className="text-link inline-flex min-h-11 items-center font-semibold">{b.name}</Link>
        {b.contact_name ? <span className="text-[13px] text-[var(--muted)]">{b.contact_name}</span> : null}
      </span>
    ),
  },
  { key: "meter", header: "Steps to a signed client", render: (b) => <CloseMeter step={b.step} compact /> },
  { key: "place", header: "Status", render: (b) => <Badge tone={PLACE_TONE[b.place]}>{PLACE_LABELS[b.place]}</Badge> },
  { key: "source", header: "Came from", render: (b) => b.source ?? "Not known" },
  { key: "since", header: "On this step since", render: (b) => formatDate(b.path_at) },
];

/** Stage 70 — every business, grouped by the seven steps. */
export default async function PipelinePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage();
  const params = await listParams(searchParams);
  const supabase = await createClient();
  const step = STEPS.find((s) => String(s.step) === params.step)?.step ?? null;
  const place = PLACE_FILTERS.find((p) => p === params.place);
  const filters: PipelineFilters = { q: params.q, step, source: params.source, place, page: pageNumber(params.page) };
  const [paged, counts, sources] = await Promise.all([loadList("pipeline", () => listBusinesses(supabase, filters)), countSteps(supabase, filters).catch(() => null), listSources(supabase).catch(() => [])]);
  const groups = STEPS.map((s) => ({ ...s, rows: (paged?.rows ?? []).filter((b) => b.step === s.step).map((b) => ({ ...b, id: b.org_id })) })).filter((g) => g.rows.length);
  const href = (n: number | null) => {
    const kept = Object.entries({ q: params.q, source: params.source, place, step: n ? String(n) : undefined }).filter((e): e is [string, string] => Boolean(e[1]));
    return `/crm-pipeline${kept.length ? `?${new URLSearchParams(kept)}` : ""}`;
  };
  return (
    <PageShell title="Pipeline" subtitle="Every business, from the first form to an active client. Choose one to see what to do next." actions={<LinkButton href="/crm-pipeline/new" variant="primary">Add a business</LinkButton>}>
      <nav aria-label="Step" className="flex flex-wrap gap-2">
        <Link href={href(null)} aria-current={step === null ? "page" : undefined} className={buttonClassName({ variant: step === null ? "primary" : "secondary" })}>
          All steps{counts ? ` (${Object.values(counts).reduce((a, b) => a + b, 0).toLocaleString("en-US")})` : ""}
        </Link>
        {STEPS.map((s) => (
          <Link key={s.step} href={href(s.step)} aria-current={step === s.step ? "page" : undefined} className={buttonClassName({ variant: step === s.step ? "primary" : "secondary" })}>
            {s.label}{counts ? ` (${counts[s.step].toLocaleString("en-US")})` : ""}
          </Link>
        ))}
      </nav>
      <ListScreen
        path="/crm-pipeline"
        params={{ ...params, step: step ? String(step) : undefined }}
        keep={["step"]}
        search="Search name, email or phone"
        filters={[
          { name: "source", label: "Came from", all: "Every source", options: sources.map((s) => ({ value: s, label: s })) },
          { name: "place", label: "Status", all: "Open businesses", options: PLACE_FILTERS.map((p) => ({ value: p, label: p === "all" ? "Every status" : PLACE_LABELS[p] })) },
        ]}
        paged={paged}
        empty={{ title: "No businesses yet", description: "Everyone who sends a form on the website shows here by themselves.", actionLabel: "Add a business", actionHref: "/crm-pipeline/new" }}
      >
        <div className="flex flex-col gap-8">
          {groups.map((g) => (
            <section key={g.step} aria-label={g.label} className="flex flex-col gap-3">
              <h2 className="flex items-center gap-2.5 text-[18px] text-[var(--text)]">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[var(--mark)] text-[12px] font-bold text-[var(--ground)]">{g.step}</span>
                {stepLabel(g.step)}
                {counts ? <span className="text-[14px] font-normal text-[var(--muted)]">{counts[g.step].toLocaleString("en-US")}</span> : null}
              </h2>
              <Table label={g.label} columns={COLUMNS} rows={g.rows} partial />
            </section>
          ))}
        </div>
      </ListScreen>
    </PageShell>
  );
}
