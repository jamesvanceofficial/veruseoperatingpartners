import { getBands, getQuestionsForType } from "@/modules/assessments/data";
import { buildCatalog, bySource, choices, filterReport } from "@/modules/marketingOps/attribution";
import { getReport } from "@/modules/marketingOps/data";
import { percent } from "@/modules/marketingOps/format";
import { countSteps, funnelRows, questionRows, resultStats } from "@/modules/marketingOps/funnel";
import { loadMarketing, logFailure, type SearchParams } from "@/modules/marketingOps/load";
import { inPeriod, oneParam } from "@/modules/marketingOps/period";
import { AutoSubmitFilters } from "@/modules/marketingOps/ui/AutoSubmitFilters";
import { formByAd, formCounts } from "@/modules/marketingOps/formFunnel";
import { FormFunnel } from "@/modules/marketingOps/ui/FormFunnel";
import { FunnelBars } from "@/modules/marketingOps/ui/FunnelBars";
import { LoadFailed, Panel, Quiet, Screen, TrackingNote } from "@/modules/marketingOps/ui/Screen";

const HEAD = { title: "Funnels", subtitle: "Where people stop on the way from the first page to becoming a client. Each person counts once per step, on the day they reached it.", path: "/marketing/funnels" };
/** One hue, light to dark, from nothing in place (0) to running well (3). */
const SHADES = [28, 50, 74, 100].map((p) => `color-mix(in srgb, var(--mark) ${p}%, var(--ground))`);

async function load(searchParams: SearchParams) {
  const ctx = await loadMarketing(searchParams);
  try {
    const [report, questions, bands] = await Promise.all([getReport(ctx.supabase, ctx.range, ctx.timeZone), getQuestionsForType(ctx.supabase, "quick_scan"), getBands(ctx.supabase)]);
    return { ctx, data: { report, questions, bands } };
  } catch (err) {
    logFailure("funnels", err);
    return { ctx, data: null };
  }
}

export default async function FunnelsPage({ searchParams }: { searchParams: SearchParams }) {
  const { ctx, data } = await load(searchParams);
  if (!data) return <Screen {...HEAD} period={ctx.period}><LoadFailed /></Screen>;
  const { report: all, questions, bands } = data;
  const catalog = buildCatalog(all);
  const campaign = oneParam(ctx.params.campaign) ?? "";
  const ad = oneParam(ctx.params.ad) ?? "";
  const source = ({ outreach: "outreach", ads: "ads" } as const)[oneParam(ctx.params.source) ?? ""] ?? null;
  const report = filterReport(bySource(all, source, catalog), catalog, { campaign: campaign || null, ad: ad || null });

  const form = formCounts(report.people);
  const asked = questionRows(report.people, questions.length);
  const started = asked[0]?.reached ?? 0;
  const results = resultStats(report.people, bands.map((b) => b.label));
  const mostBands = Math.max(1, ...results.bands.map((b) => b.count));
  const mostWeak = Math.max(1, ...results.weakest.map((w) => w.count));

  return (
    <Screen {...HEAD} period={ctx.period} keep={{ source: source ?? "", campaign, ad }}>
      <AutoSubmitFilters
        path={HEAD.path}
        keep={{ days: ctx.period }}
        clears={{ campaign: "ad" }}
        filters={[
          { name: "source", label: "Source", all: "Every source", value: source ?? "", options: [{ value: "ads", label: "Facebook and other ads" }, { value: "outreach", label: "Outreach" }] },
          { name: "campaign", label: "Campaign", all: "Everyone, from ads or not", value: campaign, options: choices(catalog.campaigns) },
          { name: "ad", label: "Ad", all: "All ads", value: ad, options: choices(catalog.ads.filter((a) => !campaign || a.campaignId === campaign)) },
        ]}
      />

      <Panel title="The form, step by step" note="How many people reached each question, and how many left before the next one. Someone without a business skips three of them and still counts as having come that far. Counted from the day the form became step by step.">
        {form.reached[0] ? <FormFunnel all={form} ads={formByAd(report.people, catalog)} /> : <Quiet>Nobody has seen the form {inPeriod(ctx.period)}{campaign || ad ? " from this campaign or ad" : ""}.</Quiet>}
      </Panel>

      <Panel title="The free assessment funnel" note="Some people skip a step, for example by booking a call without the assessment, so a step can be larger than the one before it.">
        <FunnelBars rows={funnelRows(countSteps(report))} />
      </Panel>

      <Panel title="Question by question" note="How many people reached each question, how many quit there, and what the others answered.">
        {started ? (
          <>
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-[14px] text-[var(--muted)]" aria-label="What the shades mean">
              {["0, nothing in place", "1", "2", "3, documented and running well"].map((label, i) => (
                <li key={label} className="flex items-center gap-2">
                  <span className="h-3 w-3 rounded-[3px]" style={{ background: SHADES[i] }} aria-hidden="true" />
                  {label}
                </li>
              ))}
            </ul>
            <ol className="flex flex-col">
              {asked.map((q) => {
                const answered = q.answers.reduce((a, b) => a + b, 0);
                return (
                  <li key={q.number} className="grid grid-cols-1 gap-x-6 gap-y-2 border-t border-[var(--hairline)] py-3.5 text-[14px] leading-snug lg:grid-cols-[1fr_9.5rem_minmax(0,22rem)]">
                    <span>
                      <strong className="font-semibold">{q.number}.</strong> {questions[q.number - 1]?.question_text}
                    </span>
                    <span className="tabular-nums">
                      {q.reached} reached
                      <span className={`block ${q.quit ? "" : "text-[var(--muted)]"}`}>{q.quit ? `${q.quit} quit here (${percent(q.quit / q.reached)})` : "0 quit here"}</span>
                    </span>
                    <span className="flex flex-col gap-1.5">
                      {answered ? (
                        <span className="flex h-3 gap-[2px] overflow-hidden rounded-[4px]" aria-hidden="true">
                          {q.answers.map((n, value) => (n ? <span key={value} style={{ flexGrow: n, background: SHADES[value] }} /> : null))}
                        </span>
                      ) : null}
                      <span className="text-[14px] text-[var(--muted)] tabular-nums">
                        {answered || q.notApplicable ? (
                          <span className="flex flex-wrap gap-x-4 gap-y-1">
                            {q.answers.map((n, value) => (
                              <span key={value} className="flex items-center gap-1.5">
                                <span className="h-2.5 w-2.5 rounded-[2px]" style={{ background: SHADES[value] }} aria-hidden="true" />
                                <span className="sr-only">Answer {value}:</span> {n}
                              </span>
                            ))}
                            {q.notApplicable ? <span>{q.notApplicable} doesn&apos;t apply</span> : null}
                          </span>
                        ) : (
                          "No answers yet"
                        )}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </>
        ) : (
          <Quiet>Nobody has started the free assessment {inPeriod(ctx.period)}{campaign || ad ? " from this campaign or ad" : ""}.</Quiet>
        )}
      </Panel>

      <Panel title="Results" note={results.finished ? "Of everyone who finished the assessment." : undefined}>
        {results.finished ? (
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-[auto_1fr_1fr] lg:gap-12">
            <div className="flex flex-col gap-1">
              <h3 className="text-[14.5px]">Average score</h3>
              <p className="text-[44px] font-bold leading-none tracking-[-0.03em] tabular-nums">{results.average === null ? "—" : Math.round(results.average)}</p>
              <p className="text-[14px] text-[var(--muted)]">out of 100, from {results.finished} finished</p>
            </div>
            <Bars title="Bands" rows={results.bands.map((b) => ({ label: b.band, count: b.count }))} top={mostBands} />
            <Bars title="Most often in the three weakest" rows={results.weakest.map((w) => ({ label: w.category, count: w.count }))} top={mostWeak} />
          </div>
        ) : (
          <Quiet>Scores, bands and weakest areas appear once someone finishes the assessment.</Quiet>
        )}
      </Panel>
      <TrackingNote ctx={ctx} />
    </Screen>
  );
}

function Bars({ title, rows, top }: { title: string; rows: { label: string; count: number }[]; top: number }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-[14.5px]">{title}</h3>
      <ul className="flex flex-col gap-2.5">
        {rows.map((r) => (
          <li key={r.label} className="flex flex-col gap-1 text-[14px]">
            <span className="flex justify-between gap-3">
              {r.label} <span className="tabular-nums">{r.count}</span>
            </span>
            <span className="h-2 overflow-hidden rounded-full bg-[var(--ground)]" aria-hidden="true">
              <span className="block h-full rounded-full bg-[var(--mark)]" style={{ width: `${(r.count / top) * 100}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
