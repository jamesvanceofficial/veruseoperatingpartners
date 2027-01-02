import { formatPhone } from "@/shared/phone";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/modules/automation/leads";
import { requireMarketing } from "@/modules/marketingOps/load";
import { Panel, Quiet, Screen } from "@/modules/marketingOps/ui/Screen";
import { listCampaigns } from "@/modules/outreach/campaigns";
import { getProspectPage } from "@/modules/outreach/data";
import { plainLabel, prospectName, prospectStatus } from "@/modules/outreach/rules";
import { ProspectActions } from "@/modules/outreach/ui/ProspectActions";
import { isWebAddress, tidyWebsite } from "@/modules/qualify/rules";
import { createClient } from "@/shared/supabase/server";
import { OUTCOME_WORDS } from "@/modules/callScript/script";
import { LinkButton } from "@/shared/ui/LinkButton";
import { Badge } from "@/shared/ui/Badge";
import { LocalTime } from "@/shared/ui/LocalTime";

const HAPPENED: Record<string, string> = { called: "Called", do_not_call: "Marked do not call", not_a_fit: "Marked as not a fit", merged: "Two records became one", added: "Added", enrolled: "Put in the campaign", removed: "Taken out of the campaign", replied: "Replied", opted_in: "Sent a form from their link", unsubscribed: "Unsubscribed", note: "Note", bounced: "Their address bounced", complained: "Reported the email as spam" };

function Web({ value }: { value: string | null }) {
  const address = tidyWebsite(value);
  if (!address) return "—";
  return isWebAddress(address) ? <a href={address} target="_blank" rel="noopener noreferrer nofollow" className="text-link break-all">{address.replace(/^https?:\/\/(www\.)?/, "")}</a> : address;
}

export default async function ProspectPage({ params }: { params: Promise<{ id: string }> }) {
  await requireMarketing();
  const { id } = await params;
  const supabase = await createClient();
  const [found, campaigns] = await Promise.all([isUuid(id) ? getProspectPage(supabase, id) : null, listCampaigns(supabase)]);
  if (!found) notFound();
  const { sharesPhone, callStop, calls, prospect: p, messages, events, enrollments, lists } = found;
  const names = new Map(campaigns.map((c) => [c.id, c.name]));
  const now = enrollments.find((e) => e.status === "active");
  const status = prospectStatus(p, now ? (names.get(now.campaign_id) ?? null) : null);
  const facts: [string, React.ReactNode][] = [
    ["Email", p.email ? <a key="e" href={`mailto:${p.email}`} className="text-link break-all">{p.email}</a> : "—"],
    ["Phone", callStop && p.phone ? `${formatPhone(p.phone)}${callStop === "do_not_call" ? ". Do not call" : ""}` : p.phone ? <a key="p" href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className="text-link">{formatPhone(p.phone)}</a> : "—"],
    ["Business type", p.industry ?? "—"],
    ["Team size", p.team_size ?? p.employee_count ?? "—"],
    ["Place", [p.city, p.state].filter(Boolean).join(", ") || "—"],
    ["Website", <Web key="w" value={p.website} />],
    ["LinkedIn", <Web key="l" value={p.linkedin} />],
    ["Facebook page", <Web key="f" value={p.facebook} />],
    ["Where they were found", <Web key="a" value={p.found_at} />],
    ["Why they fit", p.why_fit ?? "—"],
    ["Lists", lists.length ? <span key="o" className="flex flex-wrap gap-x-3">{lists.map((l) => <Link key={l.id} href={`/marketing/outreach/lists/${l.id}`} className="text-link">{l.name}</Link>)}</span> : "—"],
  ];
  return (
    <Screen title={prospectName(p)} subtitle={[p.title, p.company].filter(Boolean).join(", ")} path="" back={{ href: "/marketing/outreach/prospects", label: "Prospects" }}>
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={status.tone}>{status.label}</Badge>
        {p.lead_id ? <Link href={`/marketing/leads/${p.lead_id}`} className="text-link text-[14px]">Open the business</Link> : null}
      </div>
      {p.phone && !callStop && !p.lead_id && !p.unsubscribed_at && !p.complained_at && !p.not_a_fit_at ? <LinkButton href={`/marketing/outreach/prospects/${p.id}/call`} className="min-h-11 self-start">Open the call script</LinkButton> : null}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Panel title="Details">
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[14.5px]">
            {facts.map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-[var(--muted)]">{label}</dt>
                <dd className="min-w-0">{value}</dd>
              </div>
            ))}
          </dl>
          {Object.keys(p.extra).length ? (
            <>
              <h3 className="text-[16px] font-semibold">Other details</h3>
              <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-[14.5px]">
                {Object.entries(p.extra).map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-[var(--muted)]">{plainLabel(label)}</dt>
                    <dd className="min-w-0 [overflow-wrap:anywhere]">{value}</dd>
                  </div>
                ))}
              </dl>
            </>
          ) : null}
          {p.notes ? <p className="whitespace-pre-wrap text-[14.5px]">{p.notes}</p> : null}
        </Panel>
        <ProspectActions sharesPhone={sharesPhone && { id: sharesPhone.id, name: prospectName(sharesPhone) }} id={p.id} tags={p.tags} replied={Boolean(p.replied_at)} unsubscribed={Boolean(p.unsubscribed_at)} inCampaign={Boolean(now)} />
      </div>
      <Panel title="Calls">
        {calls.length ? (
          <ul className="flex flex-col gap-3 text-[14.5px]">
            {calls.map((c) => (
              <li key={c.id}>
                {c.outcome ? OUTCOME_WORDS[c.outcome] : c.status === "completed" ? "Talked" : "Didn't connect"}
                {c.call_back_at ? <>, <LocalTime value={c.call_back_at} /></> : null} <span className="text-[var(--muted)]">Called <LocalTime value={c.started_at} /></span>
                {c.breakdown ? <p className="mt-1 max-w-[80ch] whitespace-pre-wrap text-[var(--muted)]">{c.breakdown}</p> : null}
              </li>
            ))}
          </ul>
        ) : (
          <Quiet>Nobody has called them.</Quiet>
        )}
      </Panel>
      <Panel title="Emails">
        {messages.length ? (
          <ul className="flex flex-col divide-y divide-[var(--hairline)]">
            {messages.map((m) => (
              <li key={m.id} className="py-3 text-[14.5px]">
                <details>
                  <summary className="cursor-pointer">
                    <span className="font-medium">{m.subject}</span>{" "}
                    <span className="text-[var(--muted)]">
                      {names.get(m.campaign_id)}, email {m.step}.{" "}
                      {m.complained_at ? "Reported as spam" : m.bounced_at ? "Bounced" : m.delivered_at ? "Delivered" : m.status === "sent" ? "Sent" : m.status === "failed" ? `Not sent: ${m.error ?? "no reason given"}` : "Sending"} <LocalTime value={m.sent_at ?? m.attempted_at} />
                    </span>
                  </summary>
                  <p className="mt-3 whitespace-pre-wrap break-words rounded-[14px] bg-[var(--ground)] p-4">{m.body}</p>
                </details>
              </li>
            ))}
          </ul>
        ) : (
          <Quiet>No email has been sent to them.</Quiet>
        )}
      </Panel>
      <Panel title="What happened">
        <ul className="flex flex-col gap-3 text-[14.5px]">
          {events.map((e) => (
            <li key={e.id}>
              {HAPPENED[e.kind] ?? e.kind}
              {e.campaign_id && names.has(e.campaign_id) ? `: ${names.get(e.campaign_id)}` : ""} <span className="text-[var(--muted)]"><LocalTime value={e.at} /></span>
              {e.detail ? <p className="mt-1 max-w-[80ch] whitespace-pre-wrap text-[var(--muted)]">{e.detail}</p> : null}
            </li>
          ))}
        </ul>
      </Panel>
    </Screen>
  );
}
