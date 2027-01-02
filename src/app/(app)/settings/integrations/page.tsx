import type { Metadata } from "next";
import Link from "next/link";
import { TWILIO_HOOK } from "@/modules/assistant/texts";
import { callsNotReady, getCallSettings } from "@/modules/calls/calls";
import { CallSettingsForm } from "@/modules/calls/ui/CallSettingsForm";
import { KEY_PER_MINUTE, listApiKeys, PERMISSIONS, type Permission } from "@/modules/integrations/apiKeys";
import { listAiConnections } from "@/modules/integrations/ai/connections";
import { AiConnectionsPanel } from "@/modules/integrations/ai/AiConnectionsPanel";
import { listAudit } from "@/modules/integrations/audit";
import { listConnections } from "@/modules/integrations/connections";
import { eventLabel } from "@/modules/integrations/events";
import { lastPayload, listCalls, type InboundWebhook } from "@/modules/integrations/inbound";
import { pathsIn, suggestMapping } from "@/modules/integrations/mapping";
import { OPERATIONS } from "@/modules/integrations/operations";
import { ApiKeysPanel } from "@/modules/integrations/ui/ApiKeysPanel";
import { BuiltInCard } from "@/modules/integrations/ui/BuiltInCard";
import { ConnectionsPanel } from "@/modules/integrations/ui/ConnectionsPanel";
import { Heading } from "@/modules/integrations/ui/Heading";
import { WebhooksInPanel, type InboundView } from "@/modules/integrations/ui/WebhooksInPanel";
import { WebhooksOutPanel, type EndpointView } from "@/modules/integrations/ui/WebhooksOutPanel";
import { deliveryResult, listDeliveries } from "@/modules/integrations/webhooksOut";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { NOT_SET_UP, outreachProvider } from "@/modules/outreach/provider";
import { requireAdminPage } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { buttonClassName } from "@/shared/ui/buttonStyles";
import { Card } from "@/shared/ui/Card";
import { LocalTime } from "@/shared/ui/LocalTime";
import { listParams, pageNumber } from "@/shared/paging";
import { Pager } from "@/shared/ui/Pager";
import { PageShell } from "@/shared/ui/PageShell";
import { Table } from "@/shared/ui/Table";

export const metadata: Metadata = { title: "Integrations | COMPASS", robots: { index: false } };

const needs = (p: Permission) => (p === "lists" ? "" : PERMISSIONS[p]);

const TABS = [
  { key: "connections", label: "Connections" },
  { key: "webhooks-out", label: "Webhooks out" },
  { key: "webhooks-in", label: "Webhooks in" },
  { key: "api-keys", label: "API keys" },
  { key: "mcp", label: "MCP" },
  { key: "ai", label: "AI connections" },
] as const;

/** Stage 64 — the owner only. Its tables have no database policy at all, so every read here is the server's, made after this check. */
export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireAdminPage();
  const params = await listParams(searchParams);
  const asked = params.tab;
  const logPage = pageNumber(params.log);
  const tab = TABS.find((t) => t.key === asked)?.key ?? "connections";
  const admin = createAdminClient();
  const log = await listAudit(admin, pageNumber(params.history));

  return (
    <PageShell title="Integrations" subtitle="What COMPASS is connected to, and what may connect to it. Only you can open this screen.">
      <nav aria-label="Integrations" className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <Link key={t.key} href={`/settings/integrations?tab=${t.key}`} aria-current={t.key === tab ? "page" : undefined} className={buttonClassName({ variant: t.key === tab ? "primary" : "secondary" })}>
            {t.label}
          </Link>
        ))}
      </nav>
      {tab === "connections" ? <Connections /> : tab === "webhooks-out" ? <WebhooksOut page={logPage} /> : tab === "webhooks-in" ? <WebhooksIn page={logPage} /> : tab === "api-keys" ? <ApiKeys /> : tab === "ai" ? <AiConnections /> : <Mcp />}
      <div id="history" />
      <Card className="flex flex-col gap-4">
        <Heading title="History" note="Every change, test and use of a key to write, latest first." />
        {log.total ? (
          <>
          <Table
            label="History"
            partial
            rows={log.rows.map((r) => ({ ...r, id: String(r.id) }))}
            columns={[
              { key: "at", header: "When", sort: (r) => r.at, render: (r) => <LocalTime value={r.at} /> },
              { key: "actor_label", header: "Who" },
              { key: "action", header: "What" },
              { key: "target", header: "On" },
              { key: "detail", header: "Detail", render: (r) => <span className="break-all">{r.detail || "—"}</span> },
            ]}
          />
          <Pager paged={log} path="/settings/integrations" params={{ tab }} name="history" hash="#history" />
          </>
        ) : (
          <p className="text-[14px] text-[var(--muted)]">Nothing yet.</p>
        )}
      </Card>
    </PageShell>
  );
}

async function Connections() {
  const admin = createAdminClient();
  const [{ builtIn, custom }, calls, callsOff] = await Promise.all([listConnections(admin), getCallSettings(admin), callsNotReady(admin)]);
  const outreach = outreachProvider();
  return (
    <>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {builtIn.map((c) => (
          <BuiltInCard key={c.kind} c={c} />
        ))}
      </div>
      <CallSettingsForm settings={calls} problem={callsOff} address={TWILIO_HOOK} />
      <Card className="flex flex-col gap-2">
        <Heading title="Outreach email" note={outreach ? `Sending is ready, through ${outreach.name}. Emails go out from ${outreach.from}.` : NOT_SET_UP} />
      </Card>
      <ConnectionsPanel kind="custom" connections={custom} />
    </>
  );
}

async function WebhooksOut({ page }: { page: number }) {
  const admin = createAdminClient();
  const [{ data, error }, deliveries] = await Promise.all([admin.from("webhook_endpoints").select("id, name, url, events, secret_last4, active, failures_in_row, off_reason, last_ok_at").order("created_at"), listDeliveries(admin, page)]);
  if (error) throw error;
  const endpoints = (data ?? []) as EndpointView[];
  const names = new Map(endpoints.map((e) => [e.id, e.name]));
  return (
    <>
      <WebhooksOutPanel endpoints={endpoints} />
      <Card className="flex flex-col gap-4">
        <Heading title="Log" note="Every call, latest first." />
        {deliveries.total ? (
          <>
          <Table
            label="Webhooks sent"
            partial
            rows={deliveries.rows}
            columns={[
              { key: "created_at", header: "When", sort: (d) => d.created_at, render: (d) => <LocalTime value={d.attempted_at ?? d.created_at} /> },
              { key: "endpoint_id", header: "Destination", sort: (d) => names.get(d.endpoint_id) ?? "", render: (d) => names.get(d.endpoint_id) ?? "—" },
              { key: "event", header: "Event", sort: (d) => eventLabel(d.event), render: (d) => eventLabel(d.event) },
              { key: "status", header: "Result", sort: (d) => d.status, render: (d) => deliveryResult(d) },
              { key: "response_code", header: "Code", render: (d) => d.response_code ?? "—", sort: (d) => d.response_code },
            ]}
          />
          <Pager paged={deliveries} path="/settings/integrations" params={{ tab: "webhooks-out" }} name="log" />
          </>
        ) : (
          <p className="text-[14px] text-[var(--muted)]">Nothing has been sent yet.</p>
        )}
      </Card>
    </>
  );
}

async function WebhooksIn({ page }: { page: number }) {
  const admin = createAdminClient();
  const [{ data, error }, calls] = await Promise.all([admin.from("inbound_webhooks").select("id, name, address_token, purpose, secret_last4, mapping, active, last_used_at").order("created_at"), listCalls(admin, page)]);
  if (error) throw error;
  const rows = (data ?? []) as Omit<InboundWebhook, "secret_ciphertext">[];
  const hooks: InboundView[] = await Promise.all(
    rows.map(async ({ address_token, ...h }) => {
      const payload = await lastPayload(admin, h.id);
      return { ...h, address: `${SITE_URL}/api/hooks/in/${address_token}`, paths: pathsIn(payload), suggested: suggestMapping(payload, h.purpose) };
    })
  );
  const names = new Map(hooks.map((h) => [h.id, h.name]));
  return (
    <>
      <WebhooksInPanel hooks={hooks} />
      <Card className="flex flex-col gap-4">
        <Heading title="Log" note="Every call, latest first." />
        {calls.total ? (
          <>
          <Table
            label="Webhooks received"
            partial
            rows={calls.rows}
            columns={[
              { key: "received_at", header: "When", sort: (c) => c.received_at, render: (c) => <LocalTime value={c.received_at} /> },
              { key: "webhook_id", header: "Address", sort: (c) => names.get(c.webhook_id) ?? "", render: (c) => names.get(c.webhook_id) ?? "—" },
              { key: "result", header: "Result", sort: (c) => c.result, render: (c) => <span className="capitalize">{c.result}</span> },
              { key: "message", header: "What happened", render: (c) => (c.record ? <Link href={c.record} className="text-link">{c.message}</Link> : (c.message ?? "—")) },
              { key: "response_code", header: "Code" },
            ]}
          />
          <Pager paged={calls} path="/settings/integrations" params={{ tab: "webhooks-in" }} name="log" />
          </>
        ) : (
          <p className="text-[14px] text-[var(--muted)]">Nothing has been received yet.</p>
        )}
      </Card>
    </>
  );
}

async function ApiKeys() {
  const keys = await listApiKeys(createAdminClient());
  return (
    <>
      <ApiKeysPanel keys={keys} permissions={Object.entries(PERMISSIONS).map(([key, label]) => ({ key, label }))} perMinute={KEY_PER_MINUTE} />
      <Card className="flex flex-col gap-4">
        <Heading
          title="Endpoints"
          note={
            <>
              Send requests to <code>{SITE_URL}/api/v1</code> with the header <code>Authorization: Bearer</code> and your key. GET fields go in the address, the others as JSON. Answers are JSON: <code>data</code>, or <code>error</code> with a sentence.
            </>
          }
        />
        <Table
          label="Endpoints"
          rows={OPERATIONS.map((o) => ({ ...o, id: o.name }))}
          columns={[
            { key: "path", header: "Request", render: (o) => <code className="whitespace-nowrap">{`${o.method} ${o.path}`}</code> },
            { key: "description", header: "What it does", render: (o) => o.description },
            { key: "fields", header: "Fields", render: (o) => <span className="break-words">{Object.keys(o.fields).filter((f) => f !== "id" || !o.path.includes("{id}")).map((f) => (o.required?.includes(f) ? `${f} (needed)` : f)).join(", ") || "—"}</span> },
            { key: "permission", header: "Needs", sort: (o) => needs(o.permission), render: (o) => needs(o.permission) },
          ]}
        />
      </Card>
    </>
  );
}

async function AiConnections() {
  return <AiConnectionsPanel connections={await listAiConnections(createAdminClient())} />;
}

async function Mcp() {
  const { mcp } = await listConnections(createAdminClient());
  const address = `${SITE_URL}/api/mcp`;
  return (
    <>
      <Card className="flex flex-col gap-4">
        <Heading title="COMPASS as an MCP server" note="Lets an AI assistant read COMPASS, and add to it if its key allows. It can't send email, launch a campaign, change Stripe or Meta, or delete anything." />
        <code className="break-all rounded-[10px] bg-[var(--ground)] px-3 py-2 text-[14px]">{address}</code>
        <ol className="flex max-w-[80ch] list-decimal flex-col gap-2 pl-5 text-[14px] leading-relaxed">
          <li>
            Make a key on the <Link href="/settings/integrations?tab=api-keys" className="text-link">API keys</Link> tab. &ldquo;Read&rdquo; alone is enough for questions.
          </li>
          <li>In your assistant&apos;s settings, add a remote MCP server (also called HTTP) with the address above.</li>
          <li>
            Give it the header <code>Authorization</code> with the value <code>Bearer</code>, a space, and your key.
          </li>
          <li>
            For Claude Code: <code className="break-all">{`claude mcp add --transport http compass ${address} --header "Authorization: Bearer YOUR_KEY"`}</code>
          </li>
        </ol>
        <details>
          <summary className="cursor-pointer py-1 text-[14px] font-medium">The {OPERATIONS.length} tools</summary>
          <ul className="mt-2 flex flex-col gap-1.5 text-[14px]">
            {OPERATIONS.map((o) => (
              <li key={o.name}>
                <code>{o.name}</code> <span className="text-[var(--muted)]">{o.description}{o.permission === "read" ? "" : ` Needs: ${needs(o.permission)}.`}</span>
              </li>
            ))}
          </ul>
        </details>
      </Card>
      <ConnectionsPanel kind="mcp" connections={mcp} />
    </>
  );
}
