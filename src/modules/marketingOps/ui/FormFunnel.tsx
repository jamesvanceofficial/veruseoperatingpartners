import { STEP_NAMES, type StepNumber } from "@/modules/leadForm/steps";
import { formatNumber } from "@/shared/format";
import { formRows, type FormByAd, type FormCounts } from "../formFunnel";
import { FunnelBars } from "./FunnelBars";

/** The lead form step by step, for everyone in the filters, and then the same numbers for each ad. */
export function FormFunnel({ all, ads }: { all: FormCounts; ads: FormByAd[] }) {
  const line = (c: FormCounts) => [...c.reached, c.finished];
  const cell = "px-3 py-2.5 text-right align-top tabular-nums";
  const row = (name: string, c: FormCounts, strong = false) => (
    <tr key={name} className={`border-t border-[var(--hairline)] ${strong ? "font-semibold" : ""}`}>
      <th scope="row" className="min-w-[10rem] py-2.5 pr-3 text-left align-top font-medium text-[var(--text)]">{name}</th>
      {line(c).map((n, i, list) => (
        <td key={i} className={cell}>
          {formatNumber(n)}
          {i && list[i - 1] > n ? <span className="block whitespace-nowrap text-[13px] font-normal text-[var(--muted)]">{formatNumber(list[i - 1] - n)} left</span> : null}
        </td>
      ))}
      <td className={cell}>{formatNumber(c.assessment)}</td>
      <td className={cell}>{formatNumber(c.booking)}</td>
    </tr>
  );
  return (
    <>
      <FunnelBars rows={formRows(all)} />
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {([["Then chose the assessment", all.assessment], ["Then chose to book a call", all.booking]] as const).map(([label, n]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 rounded-[12px] border border-[var(--hairline)] px-4 py-3">
            <dt className="text-[14.5px]">{label}</dt>
            <dd className="text-[20px] font-bold tabular-nums">{formatNumber(n)}</dd>
          </div>
        ))}
      </dl>
      <div className="flex flex-col gap-2">
        <h3 className="text-[16px]">By ad</h3>
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="The form by ad">
          <table className="w-full min-w-[860px] text-[14px]">
            <thead>
              <tr className="align-bottom text-[13px] text-[var(--muted)]">
                <th scope="col" className="py-2 pr-3 text-left font-semibold">Ad</th>
                {line(all).map((_, i) => <th key={i} scope="col" className="px-3 py-2 text-right font-semibold">{STEP_NAMES[(i + 1) as StepNumber] ?? "Sent"}</th>)}
                <th scope="col" className="px-3 py-2 text-right font-semibold">Chose assessment</th>
                <th scope="col" className="px-3 py-2 text-right font-semibold">Chose a call</th>
              </tr>
            </thead>
            <tbody>
              {ads.map((a) => row(a.name, a.counts))}
              {row("All traffic", all, true)}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
