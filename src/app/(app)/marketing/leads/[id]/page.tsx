import { notFound } from "next/navigation";
import { isUuid } from "@/modules/automation/leads";
import { getLead } from "@/modules/marketingOps/data";
import { requireMarketing } from "@/modules/marketingOps/load";
import { CallPrepCard } from "@/modules/marketingOps/ui/CallPrepCard";
import { Panel, Screen } from "@/modules/marketingOps/ui/Screen";
import { DisqualifyButton } from "@/modules/opportunities/DisqualifyButton";
import { ReviewPanel } from "@/modules/opportunities/ReviewPanel";
import { Badge } from "@/shared/ui/Badge";
import { createClient } from "@/shared/supabase/server";
import { LinkButton } from "@/shared/ui/LinkButton";
import { LocalTime } from "@/shared/ui/LocalTime";

/** One lead: the call-prep card, and where they came from. */
export default async function MarketingLeadPage({ params }: { params: Promise<{ id: string }> }) {
  await requireMarketing();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const lead = await getLead(supabase, id);
  if (!lead) notFound();
  const tags = [lead.utmSource, lead.utmCampaign, lead.utmContent].filter(Boolean).join(" / ");

  return (
    <Screen title={lead.name} subtitle={lead.company} path="" back={{ href: "/marketing/leads", label: "Leads" }}>
      <div className="flex flex-wrap gap-3">
        {lead.opportunityId ? <LinkButton href={`/crm-pipeline/${lead.opportunityId}`}>Open the deal</LinkButton> : null}
        <LinkButton href={`/organizations/${lead.orgId}`}>Open the company</LinkButton>
        {lead.disqualified || lead.reviewReason || lead.stage === "client" ? null : <DisqualifyButton target={{ leadId: id }} />}
      </div>
      {lead.disqualified ? <p className="text-[14px] text-[var(--muted)]"><Badge tone="red">Disqualified</Badge> <span className="ml-2">{lead.lostReason?.replace(/^disqualified:?\s*/i, "") || "No reason given."}</span></p> : null}
      {lead.reviewReason ? <ReviewPanel leadId={id} reason={lead.reviewReason} /> : null}
      <CallPrepCard supabase={supabase} leadId={id} />
      <Panel title="Where they came from">
        <dl className="grid grid-cols-1 gap-4 text-[14px] sm:grid-cols-3">
          <div><dt className="text-[14px] text-[var(--muted)]">Source</dt><dd>{lead.source ?? "Not recorded"}</dd></div>
          <div className="min-w-0"><dt className="text-[14px] text-[var(--muted)]">Campaign tags</dt><dd className="break-words">{tags || "None"}</dd></div>
          <div><dt className="text-[14px] text-[var(--muted)]">Became a lead</dt><dd><LocalTime value={lead.createdAt} /></dd></div>
        </dl>
      </Panel>
    </Screen>
  );
}
