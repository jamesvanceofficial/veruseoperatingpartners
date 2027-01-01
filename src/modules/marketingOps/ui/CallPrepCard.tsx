import { formatPhone } from "@/shared/phone";
import type { SupabaseClient } from "@supabase/supabase-js";
import { Badge } from "@/shared/ui/Badge";
import { Card } from "@/shared/ui/Card";
import { LocalTime } from "@/shared/ui/LocalTime";
import { getAssessmentReport } from "@/modules/assessments/data";
import { FIRST_FIX, weakestAreas } from "@/modules/assessments/freeAssessment";
import { categoryScoreTone } from "@/modules/assessments/scoreTone";
import { businessTypeLabel, roleLabel, teamSizeLabel } from "@/modules/qualify/rules";
import { listAnswers } from "../data";
import type { MarketingLead, RepeatForm } from "../types";

/** What a repeat form said, in one line. */
const said = (f: RepeatForm) => [f.name, f.company, roleLabel(f.role), teamSizeLabel(f.teamSize), businessTypeLabel(f.businessType, f.businessTypeOther), f.website, f.email, f.phone && formatPhone(f.phone)].filter(Boolean).join(", ");

/** The free assessment to read before the call: score, band, the three weakest areas, and every answer folded away. Staff only. */
export async function CallPrepCard({ supabase, assessmentId }: { supabase: SupabaseClient; assessmentId: string }) {
  const [report, answers] = await Promise.all([getAssessmentReport(supabase, assessmentId), listAnswers(supabase, assessmentId)]);
  if (!report) return null;
  return (
    <Card className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="text-[28px] font-bold leading-none text-[var(--text)]">
          {report.assessment.enterprise_score ?? "—"} <span className="text-[14px] font-normal text-[var(--muted)]">of 100</span>
        </p>
        {report.bandLabel ? <Badge tone="accent">{report.bandLabel}</Badge> : null}
        <span className="text-[14px] text-[var(--muted)]">Finished <LocalTime value={report.assessment.completed_at} /></span>
      </div>

      {report.categoryScores.length ? (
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
    </Card>
  );
}

export function RepeatForms({ lead }: { lead: MarketingLead }) {
  if (!lead.again.length) return null;
  return (
    <Card>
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
    </Card>
  );
}
