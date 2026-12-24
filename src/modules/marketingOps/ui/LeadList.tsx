import Link from "next/link";
import { LocalTime } from "@/shared/ui/LocalTime";
import type { Catalog, Match } from "../attribution";
import { currentStep, type NextAction } from "../leadStatus";
import type { MarketingLead } from "../types";

const COLS = "lg:grid-cols-[1.4fr_1.5fr_1fr_0.9fr_1fr_1.4fr]";
const HEADS = ["Lead", "Source and ad", "Date", "Score", "Step", "Next automatic action"];

/** One lead per row on a computer, one per card on a phone. */
export function LeadList({ leads, catalog, match, next }: { leads: MarketingLead[]; catalog: Catalog; match: (l: MarketingLead) => Match | null; next: (l: MarketingLead) => NextAction }) {
  const campaigns = new Map(catalog.campaigns.map((c) => [c.id, c.name]));
  const ads = new Map(catalog.ads.map((a) => [a.id, a.name]));
  return (
    <div className="glass-panel overflow-hidden">
      <div className={`hidden gap-4 border-b border-[var(--hairline)] px-5 py-3 text-[13px] font-semibold text-[var(--muted)] lg:grid ${COLS}`} aria-hidden="true">
        {HEADS.map((h) => (
          <span key={h}>{h}</span>
        ))}
      </div>
      <ul>
        {leads.map((l) => {
          const m = match(l);
          const action = next(l);
          const cells: React.ReactNode[] = [
            <>
              <Link href={`/marketing/leads/${l.id}`} className="font-semibold underline decoration-[var(--hairline-strong)] underline-offset-4 hover:decoration-[var(--gold)]">
                {l.name}
              </Link>
              <span className="block text-[var(--muted)]">{l.company}</span>
            </>,
            <>
              {l.source ?? "Not recorded"}
              <span className="block text-[13px] text-[var(--muted)]">{m ? [campaigns.get(m.campaignId), m.adId ? ads.get(m.adId) : null].filter(Boolean).join(" / ") : "Unattributed"}</span>
            </>,
            <LocalTime key="d" value={l.createdAt} />,
            l.assessment ? (
              <>
                <strong className="font-semibold">{l.assessment.score ?? "—"}</strong> of 100<span className="block text-[13px] text-[var(--muted)]">{l.assessment.band}</span>
              </>
            ) : (
              <span className="text-[var(--muted)]">Not finished</span>
            ),
            currentStep(l),
            <>
              {action.label}
              {action.at ? <span className="block text-[13px] text-[var(--muted)]"><LocalTime value={action.at} /></span> : null}
            </>,
          ];
          return (
            <li key={l.id} className={`grid grid-cols-1 gap-x-4 gap-y-3 border-b border-[var(--hairline)] px-5 py-4 text-[14px] leading-snug last:border-0 sm:max-lg:grid-cols-2 ${COLS}`}>
              {cells.map((cell, i) => (
                <div key={HEADS[i]} className="min-w-0 break-words">
                  {i ? <span className="block text-[12.5px] text-[var(--muted)] lg:sr-only">{HEADS[i]}</span> : null}
                  {cell}
                </div>
              ))}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
