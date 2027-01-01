import Link from "next/link";
import { getAssistantSettings } from "@/modules/assistant/settings";
import { getModel } from "@/modules/assistant/model";
import { textNotReady } from "@/modules/assistant/texts";
import { getAutomationSettings } from "@/modules/automation/settings";
import { listPlans, listSteps, listWaiting, planResults } from "@/modules/followups/data";
import { Approval } from "@/modules/followups/ui/Approval";
import { PlanEditor } from "@/modules/followups/ui/PlanEditor";
import { KIND_LABELS } from "@/modules/followups/rules";
import { requireMarketing } from "@/modules/marketingOps/load";
import { businessUrl } from "@/modules/organizations/tabs";
import { listParams, loadList, pageNumber } from "@/shared/paging";
import { createAdminClient } from "@/shared/supabase/admin";
import { createClient } from "@/shared/supabase/server";
import { Card } from "@/shared/ui/Card";
import { Pager } from "@/shared/ui/Pager";
import { PageShell } from "@/shared/ui/PageShell";

export const metadata = { title: "Follow-ups" };

const clock = (h: number) => (h < 12 ? `${h} AM` : h === 12 ? "12 PM" : `${h - 12} PM`);
const NONE = { active: 0, waiting: 0, sent: 0, replied: 0, booked: 0 };

/** Stage 70 — the plans that follow up with leads, and the messages that wait for a yes. */
export default async function FollowUpsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireMarketing();
  const params = await listParams(searchParams);
  const [supabase, admin] = [await createClient(), createAdminClient()];
  const [plans, results, waiting, settings, hours, model] = await Promise.all([listPlans(supabase), planResults(supabase), loadList("messages waiting for approval", () => listWaiting(supabase, pageNumber(params.page))), getAssistantSettings(admin), getAutomationSettings(supabase), getModel(admin)]);
  const steps = await listSteps(supabase, plans.map((p) => p.id));
  const textOff = (await textNotReady(admin, settings)) ? "Text steps are skipped until Twilio is connected and your registration is approved." : settings.text_on ? null : "Text steps are skipped while texts are switched off in Settings > Assistant.";
  const notes = (planId: string) => {
    const mine = steps.filter((s) => s.plan_id === planId);
    const unwritten = !model && mine.some((s) => s.kind === "email" && !s.template);
    return [...(unwritten ? [mine.some((s) => s.template) ? "The AI model isn't connected. Steps you haven't changed use the emails COMPASS sent before; the others are skipped." : "The AI model isn't connected, so the emails in this plan are skipped until it is."] : !model && mine.some((s) => s.template) ? ["The AI model isn't connected, so the email steps use the emails COMPASS sent before."] : []), ...(textOff && mine.some((s) => s.kind === "text") ? [textOff] : [])];
  };
  return (
    <PageShell title="Follow-ups" subtitle="Messages to leads who agreed to hear from us. A plan stops for a lead the moment they reply, book a call, opt out or aren't a fit.">
      <p className="text-[14px] text-[var(--muted)]">
        Messages go out between {clock(hours.followup_from_hour)} and {clock(hours.followup_until_hour)} where the lead lives, or Eastern time when we don&apos;t know. Change the hours in <Link href="/settings" className="text-link">Settings</Link>.
      </p>
      {waiting?.total ? (
        <Card className="flex flex-col gap-4">
          <h2 id="waiting" className="scroll-mt-24 text-[20px] leading-tight text-[var(--text)]">Waiting for your approval</h2>
          <ul className="flex flex-col divide-y divide-[var(--hairline)]">
            {waiting.rows.map((m) => (
              <li key={m.id} className="flex flex-col gap-3 py-4">
                <p className="text-[14.5px] text-[var(--text)]">
                  <Link href={businessUrl(m.org_id, "follow-up")} className="text-link font-semibold">{m.business?.name ?? "A business"}</Link>
                  <span className="text-[var(--muted)]">. {KIND_LABELS[m.kind]}, day {m.step?.day}. {m.step?.brief}</span>
                </p>
                <Approval id={m.id} enrollmentId={m.enrollment_id} stepId={m.step_id} kind={m.kind} subject={m.subject} body={m.body} />
              </li>
            ))}
          </ul>
          <Pager paged={waiting} path="/marketing/follow-ups" />
        </Card>
      ) : waiting ? null : (
        <p className="text-[14px] text-[var(--muted)]">The messages waiting for approval couldn&apos;t be loaded. Reload the page in a minute.</p>
      )}
      {plans.map((p) => (
        <PlanEditor key={p.id} plan={p} steps={steps.filter((s) => s.plan_id === p.id)} results={results.get(p.id) ?? NONE} notes={notes(p.id)} />
      ))}
    </PageShell>
  );
}
