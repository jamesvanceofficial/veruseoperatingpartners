import { Card } from "@/shared/ui/Card";
import { Badge } from "@/shared/ui/Badge";
import { buttonClassName } from "@/shared/ui/buttonStyles";
import { THE_LINE } from "@/modules/marketing/positioning";
import { cn } from "@/shared/ui/cn";
import { ScoreGauge } from "./ScoreGauge";
import { categoryScoreTone } from "./scoreTone";
import { FIRST_FIX, RESULTS_CALL_LABEL, RESULTS_CALL_NOTE, weakestAreas } from "./freeAssessment";
import type { CategoryScoreDetail } from "./types";

const TONE_BAR: Record<"green" | "yellow" | "red", string> = {
  green: "bg-[var(--green)]",
  yellow: "bg-[var(--yellow)]",
  red: "bg-[var(--red)]",
};

function CategoryBars({ categoryScores }: { categoryScores: CategoryScoreDetail[] }) {
  const byWeight = [...categoryScores].sort((a, b) => b.weight - a.weight);
  return (
    <div className="flex flex-col gap-3.5">
      {byWeight.map((c) => {
        const tone = categoryScoreTone(c.rawScore);
        return (
          <div key={c.categoryId} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="flex items-center gap-2 text-[12.5px] font-medium text-[var(--text)]">
                {c.categoryName}
                {c.lowConfidence ? <Badge tone="yellow">Low confidence</Badge> : null}
              </span>
              <Badge tone={tone}>{c.rawScore.toFixed(1)} / 10</Badge>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--ground)]">
              <div
                className={cn("h-full rounded-full transition-[width] duration-500 ease-out", TONE_BAR[tone])}
                style={{ width: `${Math.min(100, (c.rawScore / 10) * 100)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function WeakestAreas({ categoryScores }: { categoryScores: CategoryScoreDetail[] }) {
  return (
    <div className="flex flex-col gap-3">
      {weakestAreas(categoryScores).map((c, i) => (
        <Card key={c.categoryId} className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="font-tabular text-[13px] text-[var(--accent-text)]">{i + 1}</span>
            <span className="text-[15px] font-semibold text-[var(--text)]">{c.categoryName}</span>
            <Badge tone={categoryScoreTone(c.rawScore)}>{c.rawScore.toFixed(1)} / 10</Badge>
          </div>
          <p className="text-[13.5px] leading-relaxed text-[var(--muted)]">{FIRST_FIX[c.categoryName] ?? ""}</p>
        </Card>
      ))}
    </div>
  );
}

/**
 * The free assessment's result (Stage 53 order): score and band, the three
 * weakest areas with what VERUS would fix first, the line and the
 * results-call button, then every category. Shown on /scan right after
 * submit, on /assessment/[token] and inside COMPASS for a completed
 * quick_scan assessment; only callers that pass `bookHref` get the button
 * (COMPASS doesn't). The button is a plain link, a full page load, so the
 * ad tags on /scan never see a private booking link.
 */
export function QuickScanResult({
  score,
  bandLabel,
  bandDescription,
  categoryScores,
  notApplicableCount = 0,
  bookHref,
  onBook,
  thanks,
}: {
  score: number;
  bandLabel: string | null;
  bandDescription: string | null;
  categoryScores: CategoryScoreDetail[];
  notApplicableCount?: number;
  bookHref?: string;
  /** Stage 54 — told when the results-call button is used. /scan only. */
  onBook?: () => void;
  /** Stage 61: a thank-you in place of the results call. /scan only. */
  thanks?: "not-qualified" | "review";
}) {
  return (
    <div className="flex flex-col gap-6">
      <Card strong className="flex flex-col items-center gap-4 py-8 text-center sm:py-10">
        <ScoreGauge score={score} />
        <div className="flex flex-col items-center gap-1.5">
          <span className="section-label">Your Band</span>
          <p className="text-[20px] font-semibold text-[var(--accent-text)]">{bandLabel ?? "—"}</p>
          {bandDescription ? <p className="mx-auto max-w-md text-[13px] leading-relaxed text-[var(--muted)]">{bandDescription}</p> : null}
        </div>
      </Card>

      {notApplicableCount > 0 ? (
        <p className="text-center text-[11.5px] text-[var(--muted)]">
          {notApplicableCount} question{notApplicableCount === 1 ? "" : "s"} marked not applicable to your business — excluded from your score, not counted as a zero.
        </p>
      ) : null}

      <div className="flex flex-col gap-3">
        <p className="section-label px-0.5">Your three weakest areas</p>
        <WeakestAreas categoryScores={categoryScores} />
      </div>

      {bookHref ? (
        <Card strong className="flex flex-col items-center gap-4 px-6 py-9 text-center">
          <p className="text-[22px] font-semibold leading-tight text-[var(--text)] sm:text-[26px]">{THE_LINE}</p>
          <a href={bookHref} onClick={onBook} className={buttonClassName({ variant: "primary", className: "btn-lg w-full max-w-sm px-8 py-4 text-[16px]" })}>
            {RESULTS_CALL_LABEL}
          </a>
          <p className="text-[12.5px] text-[var(--muted)]">{RESULTS_CALL_NOTE}</p>
        </Card>
      ) : null}

      {thanks ? (
        <Card strong className="flex flex-col items-center gap-3 px-6 py-9 text-center">
          <p className="text-[22px] font-semibold leading-tight text-[var(--text)] sm:text-[26px]">Thank you for taking the assessment.</p>
          <p className="max-w-md text-[15px] leading-relaxed text-[var(--muted)]">{thanks === "review" ? "We've got your details. This result is yours to keep. Start with the three areas above." : "This result is yours to keep. Share it with whoever runs the business, and start with the three areas above."}</p>
        </Card>
      ) : null}

      <Card className="flex flex-col gap-4">
        <div>
          <p className="section-label">All Ten Categories</p>
          <p className="mt-1 text-[12px] text-[var(--muted)]">Every category, scored out of 10. The weakest ones are colored to stand out.</p>
        </div>
        <CategoryBars categoryScores={categoryScores} />
      </Card>
    </div>
  );
}
