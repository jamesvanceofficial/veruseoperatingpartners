import { BUILD_TIER_INFO, STABILIZATION_PERIOD_DAYS, SUPPORT_TIER_INFO } from "@/modules/assessments/buildTiers";
import { BrowserShot } from "@/modules/marketing/home/BrowserShot";
import { IDENTITY, SITE_ADDRESS, THE_LINE } from "@/modules/marketing/positioning";
import { CompassRose } from "@/shared/ui/CompassRose";
import { formatCurrency, formatDate, formatLongDate, formatMoney } from "@/shared/format";
import { canBeAdded, docPhasesFrom, linesOf, nextStepsFrom, totalWeeksOf, weakAreasFrom, type DocPhase, type WeakArea } from "./documentText";
import { validUntil } from "./data";
import { investmentNoteFor } from "./generate";
import { dueWords, planLines, planOf } from "./paymentPlan";
import { platformProof } from "./platformProof";
import type { ClientPayment } from "./schedule";
import type { Proposal } from "./types";

/** A section of the document: a small label, one large headline, then its blocks. */
function Section({ label, title, lead, breakBefore, id, children }: { label: string; title: React.ReactNode; lead?: React.ReactNode; breakBefore?: boolean; id?: string; children?: React.ReactNode }) {
  return (
    <section id={id} className={`pd-section ${breakBefore ? "cr-page-break" : ""}`}>
      <div className="pd-wrap">
        <div className="pd-head">
          <p className="pd-label">{label}</p>
          <h2 className="pd-title">{title}</h2>
          {lead ? <div className="pd-lead">{lead}</div> : null}
        </div>
        {children}
      </div>
    </section>
  );
}

function Ticks({ items, columns }: { items: string[]; columns?: boolean }) {
  return (
    <ul className={`pd-ticks ${columns ? "pd-ticks-columns" : ""}`}>
      {items.map((item, i) => (
        <li key={i}>
          <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
            <path d="M4 10.5l4 4 8-9" fill="none" stroke="var(--mark)" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

const Paragraphs = ({ text }: { text: string }) => text.split(/\n\s*\n/).map((p, i) => <p key={i} className="whitespace-pre-wrap">{p}</p>);

function ScoreRing({ score }: { score: number }) {
  const r = 88;
  const around = 2 * Math.PI * r;
  const share = Math.max(0, Math.min(100, score)) / 100;
  return (
    <svg viewBox="0 0 200 200" className="pd-ring" role="img" aria-label={`Score: ${score} out of 100`}>
      <circle cx="100" cy="100" r={r} fill="none" stroke="var(--hairline-strong)" strokeWidth="13" />
      <circle cx="100" cy="100" r={r} fill="none" stroke="var(--mark)" strokeWidth="13" strokeLinecap="round" strokeDasharray={`${around * share} ${around}`} transform="rotate(-90 100 100)" />
      <text x="100" y="112" textAnchor="middle" fill="var(--text)" fontSize="62" fontWeight="700" letterSpacing="-3">{score}</text>
      <text x="100" y="136" textAnchor="middle" fill="var(--muted)" fontSize="13">out of 100</text>
    </svg>
  );
}

function AreaCard({ area }: { area: WeakArea }) {
  return (
    <li className="pd-card cr-avoid-break flex flex-col gap-5">
      {area.name ? (
        <div className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="pd-card-title">{area.name}</h3>
            {area.score !== null ? <p className="shrink-0 text-[15px] text-[var(--muted)]"><span className="text-[22px] font-bold text-[var(--text)]">{area.score}</span> out of 10</p> : null}
          </div>
          {area.score !== null ? <div className="pd-bar" aria-hidden="true"><span style={{ width: `${area.score * 10}%` }} /></div> : null}
        </div>
      ) : null}
      {area.intro.length ? <p>{area.intro.join(" ")}</p> : null}
      {area.cost ? <div><h4 className="pd-label">What it costs you</h4><p className="mt-1.5">{area.cost}</p></div> : null}
      {area.fix ? <div><h4 className="pd-label">What we fix</h4><p className="mt-1.5">{area.fix}</p></div> : null}
    </li>
  );
}

const weeksLabel = (w: { from: number; to: number }) => (w.from === w.to ? `Week ${w.from}` : `Weeks ${w.from} to ${w.to}`);

function Timeline({ phases }: { phases: DocPhase[] }) {
  return (
    <ol className="pd-timeline cr-avoid-break" aria-label="Timeline">
      {phases.map((p, i) => (
        <li key={i} style={{ flexGrow: p.weeks!.to - p.weeks!.from + 1 }}>
          <span className="pd-timeline-bar">{i + 1}</span>
          <span className="pd-timeline-name">{p.name}</span>
          <span className="pd-timeline-weeks">{weeksLabel(p.weeks!)}</span>
        </li>
      ))}
    </ol>
  );
}

function PhaseCard({ phase, number }: { phase: DocPhase; number: number }) {
  return (
    <li className="pd-card cr-avoid-break flex flex-col gap-5">
      <div className="flex items-start gap-4">
        <span className="pd-number" aria-hidden="true">{number}</span>
        <div>
          <h3 className="pd-card-title">{phase.name}</h3>
          {phase.weeks ? <p className="mt-1 text-[15px] text-[var(--muted)]">{weeksLabel(phase.weeks)}</p> : null}
        </div>
      </div>
      {phase.notes.length ? <p className="whitespace-pre-wrap">{phase.notes.join("\n")}</p> : null}
      {phase.items.length ? <Ticks items={phase.items} /> : null}
      {phase.youGet ? <p className="mt-auto border-t border-[var(--hairline)] pt-4"><strong className="text-[var(--accent-text)]">You get:</strong> {phase.youGet}</p> : null}
    </li>
  );
}

const Fact = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div>
    <dt className="pd-label">{label}</dt>
    <dd className="mt-1.5 text-[17px] font-semibold text-[var(--text)]">{children}</dd>
  </div>
);

/**
 * The one proposal document (Stage 60): what staff see on the proposal page is
 * exactly what the client sees on the private link, and prints as a light
 * document. Every section reads the proposal's own text, so edits show. Sizes
 * follow the document's own width (container queries, .pd in globals.css).
 * `response` is the signing block; `payments` the real schedule once signed.
 */
export function ProposalDocument({ proposal: p, preparedByName, payments = [], response }: { proposal: Proposal; preparedByName: string | null; payments?: Pick<ClientPayment, "number" | "label" | "amount" | "due_date" | "due_note" | "paid_on">[]; response: React.ReactNode }) {
  const free = p.source === "free_assessment";
  const build = p.build_tier ? BUILD_TIER_INFO[p.build_tier].label : "Your build";
  const until = validUntil(p);
  const areas = weakAreasFrom(p.constraints_text);
  const phases = docPhasesFrom(p.scope_of_work_text);
  const weeks = totalWeeksOf(phases);
  const extras = canBeAdded(p.excluded_text);
  const proof = platformProof(p.platforms);
  const steps = nextStepsFrom(p.next_steps_text);
  const price = p.build_price === null ? null : Number(p.build_price);
  const owed = payments.length
    ? payments.map((l) => ({ ...l, amount: Number(l.amount), when: l.paid_on ? `Paid ${formatDate(l.paid_on)}` : l.due_date ? `Due ${formatLongDate(l.due_date)}` : l.due_note }))
    : planLines(price, planOf(p)).map((l) => ({ ...l, when: dueWords(p.payment_terms, l.number) }));
  const [first, ...later] = owed;
  // The three facts beside the price already say what the standard note says; an edited one is shown.
  const note = p.investment_notes?.trim() && p.investment_notes.trim() !== investmentNoteFor(p.support_tier).trim() ? p.investment_notes : null;
  const areaCount = areas.filter((a) => a.name).length;

  return (
    <article className="pd">
      <section className="pd-cover cr-avoid-break">
        <picture>
          <source media="(max-width: 767px)" srcSet="/images/backgrounds/office-night-1280.webp" />
          <img src="/images/backgrounds/office-night-2560.webp" alt="" className="pd-cover-photo" />
        </picture>
        <div className="pd-cover-shade" aria-hidden="true" />
        <CompassRose className="pd-cover-rose" litOpacity={0.9} shadowOpacity={0.45} ringOpacity={0.45} />
        <div className="pd-wrap pd-cover-body">
          <div className="flex items-center gap-4">
            <CompassRose className="pd-cover-mark" litOpacity={1} shadowOpacity={0.6} ringOpacity={0.6} />
            <span className="text-[14px] font-bold tracking-[0.16em] text-[var(--text)]">VERUS OPERATING PARTNERS</span>
          </div>
          <div className="flex flex-col gap-5">
            <p className="pd-label">Proposal · Confidential</p>
            <h1 className="pd-company">{p.company_name}</h1>
            <p className="pd-cover-line">{THE_LINE}</p>
          </div>
          <dl className="pd-cover-facts">
            <Fact label="Prepared for">{p.client_name || p.company_name}</Fact>
            <Fact label="Prepared by">{preparedByName ?? "VERUS Operating Partners"}</Fact>
            <Fact label="Date">{formatLongDate(p.proposal_date)}</Fact>
            <Fact label="Valid until">{until ? formatLongDate(until) : "30 days after it is sent"}</Fact>
          </dl>
        </div>
      </section>

      <Section
        breakBefore
        label="Where you are today"
        title={p.enterprise_score === null ? "Where the business stands." : <>You scored {p.enterprise_score} out of 100.</>}
      >
        {p.enterprise_score !== null ? (
          <div className="pd-score cr-avoid-break">
            <ScoreRing score={p.enterprise_score} />
            <div className="flex max-w-[620px] flex-col gap-3">
              {p.band_label ? <><p className="pd-label">Your band</p><p className="pd-band">{p.band_label}</p></> : null}
              <p className="pd-lead">
                Your {free ? "free assessment" : "full Business Assessment"} looked at ten areas of the business. {areaCount === 3 ? "These three" : "The ones below"} are holding it back the most, so this is where the work starts.
              </p>
            </div>
          </div>
        ) : null}
        {areas.length ? <ul className="pd-grid-3">{areas.map((a, i) => <AreaCard key={i} area={a} />)}</ul> : null}
        {p.call_notes_text ? <div className="pd-card cr-avoid-break pd-note"><h3 className="pd-label">From our call</h3><Paragraphs text={p.call_notes_text} /></div> : null}
      </Section>

      <Section
        breakBefore
        label="What we build for you"
        title={<>{build}.{weeks ? ` ${weeks} week${weeks === 1 ? "" : "s"}, ${phases.length} phase${phases.length === 1 ? "" : "s"}.` : ""}</>}
        lead={p.recommendation_text ? <Paragraphs text={p.recommendation_text} /> : undefined}
      >
        {weeks ? <Timeline phases={phases} /> : null}
        {p.timeline_text ? <p className="pd-timeline-note">{p.timeline_text}</p> : null}
        {phases.length ? <ol className={phases.length === 3 ? "pd-grid-3" : "pd-grid-2"}>{phases.map((phase, i) => <PhaseCard key={i} phase={phase} number={i + 1} />)}</ol> : null}
      </Section>

      <Section label="What's included" title="Everything in your build.">
        <div className="pd-card pd-card-large cr-avoid-break"><Ticks items={linesOf(p.included_text)} columns /></div>
        {extras.length ? (
          <div className="pd-added cr-avoid-break">
            <h3 className="pd-label">Can be added</h3>
            <ul>{extras.map((e, i) => <li key={i}>{e}</li>)}</ul>
          </div>
        ) : null}
      </Section>

      {proof.length ? (
        <Section label="Work we've built" title="Systems we built and put live.">
          <ul className="flex flex-col gap-10">
            {proof.map((w) => (
              <li key={w.slug} className="pd-proof cr-avoid-break">
                <BrowserShot src={w.shot.file} alt={w.shot.alt} label={w.shot.label} width={w.shot.width} height={w.shot.height} priority />
                <div className="flex flex-col gap-3">
                  <h3 className="pd-proof-name">{w.name}</h3>
                  <p className="pd-lead">{w.line}</p>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section breakBefore label="Your investment" title={build}>
        <div className="pd-money">
          <div className="flex flex-col gap-8">
            <p className="pd-price">{price === null ? "Quoted separately" : formatMoney(price)}</p>
            <dl className="pd-money-facts">
              <div><dt>First {STABILIZATION_PERIOD_DAYS} days of support</dt><dd>Included</dd></div>
              {p.support_price_label ? <div><dt>Monthly support after day {STABILIZATION_PERIOD_DAYS}{p.support_tier ? ` (${SUPPORT_TIER_INFO[p.support_tier].label})` : ""}</dt><dd>{p.support_price_label}</dd></div> : null}
              {p.first_year_value !== null ? <div><dt>Combined first-year value</dt><dd>{formatCurrency(p.first_year_value)}</dd></div> : null}
            </dl>
          </div>
          {first ? (
            <div className="pd-card pd-card-large cr-avoid-break pd-plan">
              <h3 className="pd-label">To get started</h3>
              <p className="pd-plan-first">{formatMoney(first.amount)}</p>
              <p className="text-[15px] text-[var(--muted)]">{first.label}. {first.when}.</p>
              {later.length ? (
                <ul>
                  {later.map((l) => (
                    <li key={l.number}>
                      <span><strong>{l.label}</strong><span className="block text-[15px] text-[var(--muted)]">{l.when}</span></span>
                      <strong className="font-tabular">{formatMoney(l.amount)}</strong>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
        {note ? <div className="pd-note max-w-[820px]"><Paragraphs text={note} /></div> : null}
      </Section>

      <Section label="Who does what" title="What we do, and what we need from you.">
        <div className="pd-grid-2">
          <div className="pd-card pd-card-large cr-avoid-break flex flex-col gap-6"><h3 className="pd-card-title">VERUS</h3><Ticks items={linesOf(p.verus_responsibilities_text)} /></div>
          <div className="pd-card pd-card-large cr-avoid-break flex flex-col gap-6"><h3 className="pd-card-title">{p.company_name}</h3><Ticks items={linesOf(p.client_responsibilities_text)} /></div>
        </div>
      </Section>

      <Section label="What happens next" title={steps.length === 3 ? "Three steps to get going." : "From yes to week 1."}>
        <ol className="pd-grid-3">
          {steps.map((s, i) => (
            <li key={i} className="pd-card cr-avoid-break flex flex-col gap-5"><span className="pd-number" aria-hidden="true">{i + 1}</span><p className="text-[19px] font-semibold leading-snug text-[var(--text)]">{s}</p></li>
          ))}
        </ol>
        <div id="respond" className="pd-respond cr-avoid-break">
          {p.status === "accepted" && p.signed_name ? (
            <div className="pd-card pd-card-large">
              <h3 className="pd-label">Signed</h3>
              <p className="mt-2 text-[22px] font-bold text-[var(--text)]">{[p.signed_name, p.signed_title].filter(Boolean).join(", ")}</p>
              <p className="mt-1 text-[15px] text-[var(--muted)]">{formatLongDate(p.accepted_at)}</p>
            </div>
          ) : (
            // On paper only: somewhere to sign.
            <div className="pd-sign" aria-hidden="true">{["Signature", "Full name", "Title", "Date"].map((l) => <span key={l}>{l}</span>)}</div>
          )}
          {response}
        </div>
      </Section>

      <footer className="pd-foot">
        <div className="pd-wrap">
          <p className="font-semibold text-[var(--text)]">{IDENTITY.name.replace("OPERATING PARTNERS", "Operating Partners")}</p>
          <p>{SITE_ADDRESS}</p>
          <p>verusoperatingpartners.com</p>
        </div>
      </footer>
    </article>
  );
}
