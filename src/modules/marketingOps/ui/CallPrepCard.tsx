import type { SupabaseClient } from "@supabase/supabase-js";
import { Badge } from "@/shared/ui/Badge";
import { Card } from "@/shared/ui/Card";
import { LocalTime } from "@/shared/ui/LocalTime";
import { getAssessmentReport } from "@/modules/assessments/data";
import { FIRST_FIX, weakestAreas } from "@/modules/assessments/freeAssessment";
import { categoryScoreTone } from "@/modules/assessments/scoreTone";
import { DealProposal } from "@/modules/proposals/DealProposal";
import { getAutomationSettings } from "@/modules/automation/settings";
import { businessTypeLabel, roleLabel, teamSizeLabel } from "@/modules/qualify/rules";
import { getLead, listAnswers } from "../data";
import { currentStep, nextAction, revenueRange } from "../leadStatus";
import type { RepeatForm } from "../types";
import { Website } from "./Website";

/** What a repeat form said, in one line. */
const said = (f: RepeatForm) => [f.name, f.company, roleLabel(f.role), teamSizeLabel(f.teamSize), businessTypeLabel(f.businessType, f.businessTypeOther), f.website, f.email, f.phone].filter(Boolean).join(", ");

async function load(supabase: SupabaseClient, leadId: string) {
  const [lead, settings] = await Promise.all([getLead(supabase, leadId), getAutomationSettings(supabase)]);
  if (!lead) return null;
  const [report, answers] = lead.assessment ? await Promise.all([getAssessmentReport(supabase, lead.assessment.id), listAnswers(supabase, lead.assessment.id)]) : [null, []];
  return { lead, report, answers, next: nextAction(lead, settings, new Date().getTime()) };
}

/**
 * Everything to read before the call, on one card. Used on the Marketing
 * lead page and on the lead's CRM records; it takes its colors from the
 * page it is on. Staff only: every table behind it is.
 */
export async function CallPrepCard({ supabase, leadId, hideProposal }: { supabase: SupabaseClient; leadId: string; /** The page already has the button. */ hideProposal?: boolean }) {
  const prep = await load(supabase, leadId).catch((err) => {
    console.error("[marketing] call prep failed:", err instanceof Error ? err.message : JSON.stringify(err));
    return undefined;
  });
  if (prep === null) return null;
  if (!prep) {
    return (
      <Card>
        <p className="text-[14px] text-[var(--muted)]">The call prep couldn&apos;t be loaded. Reload the page.</p>
      </Card>
    );
  }
  const { lead, report, answers, next } = prep;
  const call = lead.bookings.find((b) => b.status === "booked");
  const sent = lead.emails.filter((e) => e.audience === "visitor" && e.status === "sent");
  const facts: [string, React.ReactNode][] = [
    ["Role", roleLabel(lead.role) ?? "Not asked"],
    ["Team size", teamSizeLabel(lead.teamSize) ?? (lead.role === "none" ? "No business" : "Not asked")],
    ["Business type", businessTypeLabel(lead.businessType, lead.businessTypeOther) ?? (lead.role === "none" ? "No business" : "Not asked")],
    ["Website", lead.website ? <Website value={lead.website} /> : "Not given"],
    ["Score", lead.assessment ? `${lead.assessment.score ?? "—"} of 100` : "Assessment not finished"],
    ["Band", lead.assessment?.band ?? "—"],
    ["Booked call", call ? <><LocalTime value={call.startsAt} />{call.missedAt ? " (no-show)" : call.heldAt ? " (held)" : ""}</> : "Not booked"],
    ["Revenue range", revenueRange(lead.orgNotes) ?? "Not given"],
    ["Phone", lead.phone ?? "Not given"],
    ["Email", lead.email],
    ["Current step", currentStep(lead)],
    ["Next automatic action", <>{next.label}{next.at ? <>, <LocalTime value={next.at} /></> : null}</>],
  ];
  return (
    <Card className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[17px] font-semibold text-[var(--text)]">Call prep</h2>
        {lead.opportunityId && !hideProposal ? <DealProposal supabase={supabase} opportunityId={lead.opportunityId} /> : null}
      </div>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {facts.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="section-label">{label}</dt>
            <dd className="mt-0.5 break-words text-[14px] text-[var(--text)]">{value}</dd>
          </div>
        ))}
      </dl>

      {report?.categoryScores.length ? (
        <div className="flex flex-col gap-3">
          <h3 className="text-[14.5px] font-semibold text-[var(--text)]">Three weakest areas, and what we would fix first</h3>
          <ol className="flex flex-col gap-3">
            {weakestAreas(report.categoryScores).map((c) => (
              <li key={c.categoryId} className="flex flex-col gap-1">
                <span className="flex items-center gap-2.5 text-[14px] font-semibold text-[var(--text)]">
                  {c.categoryName} <Badge tone={categoryScoreTone(c.rawScore)}>{c.rawScore.toFixed(1)} / 10</Badge>
                </span>
                <span className="text-[14px] leading-relaxed text-[var(--muted)]">{FIRST_FIX[c.categoryName] ?? ""}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {answers.length ? (
        <details>
          <summary className="min-h-11 cursor-pointer py-2.5 text-[14.5px] font-semibold text-[var(--text)]">Every question and answer ({answers.length})</summary>
          <ol className="mt-2 flex flex-col">
            {answers.map((a) => (
              <li key={a.number} className="grid grid-cols-1 gap-1 border-t border-[var(--hairline)] py-3 text-[14px] leading-relaxed md:grid-cols-2 md:gap-6">
                <span className="text-[var(--muted)]">
                  {a.number}. {a.question}
                </span>
                <span className="text-[var(--text)]">{a.answer}</span>
              </li>
            ))}
          </ol>
        </details>
      ) : null}

      {lead.again.length ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-[14.5px] font-semibold text-[var(--text)]">Forms they sent again</h3>
          <ul className="flex flex-col gap-3 text-[14px] leading-relaxed text-[var(--muted)]">
            {lead.again.map((f) => (
              <li key={f.id} className="break-words">
                <span className="text-[var(--text)]"><LocalTime value={f.createdAt} /></span>: {said(f)}
                {f.message ? <span className="block whitespace-pre-wrap">{f.message}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-col gap-2">
        <h3 className="text-[14.5px] font-semibold text-[var(--text)]">Emails already sent to them</h3>
        {sent.length ? (
          <ul className="flex flex-col gap-1.5 text-[14px] text-[var(--muted)]">
            {sent.map((e) => (
              <li key={e.id}>
                <span className="text-[var(--text)]">{e.subject}</span>, <LocalTime value={e.sentAt} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[14px] text-[var(--muted)]">None yet.</p>
        )}
      </div>
    </Card>
  );
}
