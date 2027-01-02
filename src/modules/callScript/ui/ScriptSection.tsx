import { callsNotReady } from "@/modules/calls/calls";
import { waysToReply } from "@/modules/thread/actions";
import { createAdminClient } from "@/shared/supabase/admin";
import { getScript } from "../data";
import { getTries } from "../outcomes";
import { known } from "./known";
import { ScriptPanel } from "./ScriptPanel";

/** Loads on its own, so the page never waits for the assistant to write two lines. */
export async function ScriptSection({ orgId, leadId, upcoming }: { orgId: string; leadId: string | null; upcoming: string | null }) {
  const admin = createAdminClient();
  const loaded = await Promise.all([getScript(admin, orgId), callsNotReady(admin), waysToReply(admin, { key: orgId, orgId, conversationId: null }), getTries(admin, orgId)]).catch((err) => {
    console.error("[call script] not loaded:", err instanceof Error ? err.message : JSON.stringify(err));
    return null;
  });
  if (!loaded) return <p className="text-[14px] text-[var(--muted)]">The script couldn&apos;t be loaded. Reload the page.</p>;
  const [s, callsOff, ways, { tries }] = loaded;
  return (
    <ScriptPanel
      at={{ url: `/api/call-script/${orgId}`, call: { orgId }, slots: leadId && `/api/leads/${leadId}/book`, text: `/api/threads/${orgId}`, print: `/organizations/${orgId}/script`, schedule: `/meetings/new?org_id=${orgId}` }} script={s.script} known={known(s.facts, new Date())} written={s.written} saved={s.sheet} savedAt={s.savedAt} heard={s.heard}
      phone={s.facts.phone} callsOff={callsOff} textOff={ways.text} tries={tries} upcoming={upcoming}
    />
  );
}
