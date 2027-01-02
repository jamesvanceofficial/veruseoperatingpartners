import Link from "next/link";
import { requireMarketing } from "@/modules/marketingOps/load";
import { oneParam } from "@/modules/marketingOps/period";
import { withQuery } from "@/modules/marketingOps/query";
import { Screen } from "@/modules/marketingOps/ui/Screen";
import { listCampaigns } from "@/modules/outreach/campaigns";
import { listLists, listProspects, listTags, STATES } from "@/modules/outreach/data";
import { isUuid } from "@/modules/automation/leads";
import { prospectName, prospectStatus } from "@/modules/outreach/rules";
import { OutreachTabs } from "@/modules/outreach/ui/OutreachTabs";
import { ProspectBulk } from "@/modules/outreach/ui/ProspectBulk";
import { PER_PAGE } from "@/shared/paging";
import { createClient } from "@/shared/supabase/server";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { EmptyState } from "@/shared/ui/EmptyState";
import { FormField, Input, Select } from "@/shared/ui/FormField";
import { LinkButton } from "@/shared/ui/LinkButton";
import { formatPhone } from "@/shared/phone";
import { Table } from "@/shared/ui/Table";

const PATH = "/marketing/outreach/prospects";

export default async function ProspectsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireMarketing();
  const params = await searchParams;
  const id = (key: string) => (isUuid(params[key]) ? (params[key] as string) : "");
  const f = { q: (oneParam(params.q) ?? "").slice(0, 80), list: id("list"), tag: oneParam(params.tag) ?? "", campaign: id("campaign"), state: STATES.find((s) => s.key === params.state)?.key ?? "", page: Math.max(1, Math.min(10_000, Number.parseInt(oneParam(params.page) ?? "1", 10) || 1)) };
  const supabase = await createClient();
  const campaigns = await listCampaigns(supabase);
  const [lists, tags, { rows, total }] = await Promise.all([listLists(supabase), listTags(supabase), listProspects(supabase, f, campaigns)]);
  const filtered = Boolean(f.q || f.list || f.tag || f.campaign || f.state);
  const { page, ...keep } = f;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const filters = [
    { name: "list", label: "List", value: f.list, options: lists.map((l) => [l.id, l.name]) },
    { name: "tag", label: "Tag", value: f.tag, options: tags.map((t) => [t, t]) },
    { name: "campaign", label: "Campaign", value: f.campaign, options: campaigns.map((c) => [c.id, c.name]) },
    { name: "state", label: "Status", value: f.state, options: STATES.map((s) => [s.key, s.label]) },
  ];
  return (
    <Screen title="Prospects" subtitle="People who haven't written to us yet. They are kept apart from leads and the pipeline." path={PATH}>
      <OutreachTabs now="prospects" />
      <LinkButton href={`${PATH}/new`} className="min-h-11 self-start">Add one by hand</LinkButton>
      {total || filtered ? (
        <form action={PATH} className="grid grid-cols-1 items-end gap-4 sm:grid-cols-3 xl:grid-cols-6">
          <FormField label="Search" htmlFor="q">
            <Input id="q" name="q" type="search" defaultValue={f.q} placeholder="Name, company, email, phone or city" />
          </FormField>
          {filters.map((x) => (
            <FormField key={x.name} label={x.label} htmlFor={x.name}>
              <Select id={x.name} name={x.name} defaultValue={x.value}>
                <option value="">All</option>
                {x.options.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </FormField>
          ))}
          <div className="flex gap-2">
            <Button type="submit">Show</Button>
            {filtered ? <LinkButton href={PATH} variant="ghost">Clear</LinkButton> : null}
          </div>
        </form>
      ) : null}
      {rows.length ? (
        <ProspectBulk campaigns={campaigns.map(({ id: key, name }) => ({ id: key, name }))} lists={lists.map((l) => l.name)}>
          <Table
            label="Prospects"
            rows={rows}
            columns={[
              { key: "tick", header: <span className="sr-only">Tick</span>, render: (p) => <input type="checkbox" name="prospect" value={p.id} aria-label={`Tick ${prospectName(p)}`} className="h-5 w-5 accent-[var(--mark)]" /> },
              { key: "name", header: "Name", sort: (p) => prospectName(p), render: (p) => <Link href={`${PATH}/${p.id}`} className="text-link font-semibold">{prospectName(p)}</Link> },
              { key: "title", header: "Job title", sort: (p) => p.title, render: (p) => p.title ?? "—" },
              { key: "company", header: "Company", sort: (p) => p.company, render: (p) => p.company ?? "—" },
              { key: "email", header: "Email", sort: (p) => p.email, render: (p) => <span className="break-all">{p.email ?? "—"}</span> },
              { key: "phone", header: "Phone", render: (p) => (p.phone ? <span className="whitespace-nowrap">{formatPhone(p.phone)}</span> : "—") },
              { key: "place", header: "Place", sort: (p) => p.state, render: (p) => [p.city, p.state].filter(Boolean).join(", ") || "—" },
              { key: "list", header: "Lists", sort: (p) => p.lists[0] ?? null, render: (p) => p.lists.join(", ") || "—" },
              { key: "tags", header: "Tags", render: (p) => p.tags.join(", ") || "—" },
              { key: "status", header: "Status", sort: (p) => prospectStatus(p, p.campaign).label, render: (p) => { const s = prospectStatus(p, p.campaign); return <Badge tone={s.tone}>{s.label}</Badge>; } },
            ]}
          />
        </ProspectBulk>
      ) : filtered ? (
        <EmptyState title="Nobody matches" description="Change or clear the filters." />
      ) : (
        <EmptyState title="No prospects yet" description="Import a CSV export from Apollo, or any other list." actionLabel="Import prospects" actionHref="/marketing/outreach/import" />
      )}
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center gap-3 text-[14px]">
          {page > 1 ? <LinkButton href={withQuery(PATH, { ...keep, page: String(page - 1) })}>Previous</LinkButton> : null}
          Page {page} of {pages}
          {page < pages ? <LinkButton href={withQuery(PATH, { ...keep, page: String(page + 1) })}>Next</LinkButton> : null}
        </nav>
      ) : null}
    </Screen>
  );
}
