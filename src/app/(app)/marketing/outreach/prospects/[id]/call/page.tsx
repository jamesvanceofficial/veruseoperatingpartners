import { notFound, redirect } from "next/navigation";
import { isUuid } from "@/modules/automation/leads";
import { callsNotReady } from "@/modules/calls/calls";
import { coldName, getColdScript } from "@/modules/callScript/cold";
import { known } from "@/modules/callScript/ui/known";
import { ScriptPanel } from "@/modules/callScript/ui/ScriptPanel";
import { requireMarketing } from "@/modules/marketingOps/load";
import { oneParam } from "@/modules/marketingOps/period";
import { Panel, Quiet, Screen } from "@/modules/marketingOps/ui/Screen";
import { businessUrl } from "@/modules/organizations/tabs";
import { createAdminClient } from "@/shared/supabase/admin";

/** Stage 77 — the call script for somebody on a list. */
export default async function ColdCallPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireMarketing();
  const { id } = await params;
  const asked = oneParam((await searchParams).list);
  const admin = createAdminClient();
  const [s, callsOff] = await Promise.all([isUuid(id) ? getColdScript(admin, id, isUuid(asked) ? asked : null) : null, callsNotReady(admin)]);
  if (!s) notFound();
  const { prospect: p } = s;
  if (p.lead_id) {
    const { data, error } = await admin.from("leads").select("org_id").eq("id", p.lead_id).maybeSingle();
    if (error) throw error;
    if (data) redirect(businessUrl(data.org_id as string, "script"));
  }
  const { title, ...cold } = coldName(p);
  const abroad = p.phone && !p.phone.startsWith("+1") ? "COMPASS places calls to US and Canadian numbers only." : null;
  const back = s.list ? { href: `/marketing/outreach/lists/${s.list.id}/calls`, label: "Call list" } : { href: `/marketing/outreach/prospects/${p.id}`, label: title };
  return (
    <Screen title={title} subtitle={[p.title, p.company].filter(Boolean).join(", ")} path="" back={back}>
      <Panel title="Call script">
        {s.stopped ? (
          <Quiet>{s.stopped} {p.phone ? "So there is no script for them." : ""}</Quiet>
        ) : (
          <ScriptPanel
            at={{ url: `/api/outreach/prospects/${p.id}/call${s.list ? `?list=${s.list.id}` : ""}`, call: { prospectId: p.id, ...(s.list ? { listId: s.list.id } : {}) }, slots: `/api/outreach/prospects/${p.id}/call`, text: s.textOrg && `/api/threads/${s.textOrg}` }}
            cold={cold} script={s.script} known={known(s.facts, new Date())} written={false} saved={s.sheet} savedAt={s.savedAt} heard={s.heard} phone={p.phone} callsOff={callsOff ?? abroad} textOff={s.textOff} tries={s.tries} upcoming={null}
          />
        )}
      </Panel>
    </Screen>
  );
}
