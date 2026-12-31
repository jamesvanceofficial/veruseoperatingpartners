import { notFound } from "next/navigation";
import { isUuid } from "@/modules/automation/leads";
import { requireMarketing } from "@/modules/marketingOps/load";
import { Screen } from "@/modules/marketingOps/ui/Screen";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { getCampaign, launchProblems } from "@/modules/outreach/campaigns";
import { listLists, listProspects } from "@/modules/outreach/data";
import { outreachProvider } from "@/modules/outreach/provider";
import { prospectName } from "@/modules/outreach/rules";
import { CampaignControls } from "@/modules/outreach/ui/CampaignControls";
import { CampaignEditor } from "@/modules/outreach/ui/CampaignEditor";
import { getViewer } from "@/shared/session";
import { createClient } from "@/shared/supabase/server";
import { LinkButton } from "@/shared/ui/LinkButton";

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  await requireMarketing();
  const { id } = await params;
  const supabase = await createClient();
  const found = isUuid(id) ? await getCampaign(supabase, id) : null;
  if (!found) notFound();
  const { campaign, steps } = found;
  const all = { q: "", list: "", tag: "", state: "", page: 1 };
  const count = (table: string, status?: string) => {
    const q = supabase.from(table).select("id", { count: "exact", head: true }).eq("campaign_id", id);
    return status ? q.eq("status", status) : q;
  };
  const [lists, problems, inIt, anyone, waiting, sent, { profile }] = await Promise.all([listLists(supabase), launchProblems(supabase, id, outreachProvider()), listProspects(supabase, { ...all, campaign: id }, []), listProspects(supabase, { ...all, campaign: "" }, []), count("outreach_enrollments", "active"), count("outreach_messages"), getViewer()]);
  const people = (inIt.rows.length ? inIt.rows : anyone.rows).map((p) => ({ id: p.id, label: [prospectName(p), p.company].filter(Boolean).join(", "), first_name: p.first_name, company: p.company }));
  const status = campaign.status === "running" ? "Running." : campaign.status === "paused" ? (campaign.pause_reason ?? "Paused.") : "Draft. Nothing goes out until you launch it.";
  return (
    <Screen title={campaign.name} subtitle={`${status} ${inIt.total} ${inIt.total === 1 ? "prospect" : "prospects"} in it.`} path="" back={{ href: "/marketing/outreach", label: "Outreach" }}>
      {inIt.total ? <LinkButton href={`/marketing/outreach/prospects?campaign=${id}`} className="self-start">See who is in it</LinkButton> : null}
      <CampaignControls campaign={campaign} waiting={waiting.count ?? 0} lists={lists} problems={campaign.status === "running" ? [] : problems} isOwner={profile?.role === "verus_admin"} />
      <CampaignEditor id={id} name={campaign.name} steps={steps} people={people} site={SITE_URL} sent={Boolean(sent.count)} />
    </Screen>
  );
}
