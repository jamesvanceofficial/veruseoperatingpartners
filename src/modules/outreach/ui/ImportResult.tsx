import type { ImportSummary } from "../importer";
import { REMOVED_LABELS, type RemovedReason } from "../rules";

/** What an import kept, what it left out, and why. */
export function ImportResult({ r }: { r: ImportSummary }) {
  const out = r.total - r.kept;
  return (
    <section role="status" className="flex flex-col gap-3 border-t border-[var(--hairline)] pt-5 text-[14.5px]">
      <h3 className="text-[16px] font-semibold">
        {r.kept} of {r.total} kept
      </h3>
      {out ? (
        <ul className="flex flex-col gap-1">
          {Object.entries(r.removed).map(([reason, n]) => (
            <li key={reason}>
              {n} left out: {REMOVED_LABELS[reason as RemovedReason]}
            </li>
          ))}
        </ul>
      ) : null}
      {r.unchecked ? <p className="text-[var(--muted)]">{r.unchecked} kept without checking their mail server, because it didn&apos;t answer just now.</p> : null}
      {r.examples.length ? (
        <details>
          <summary className="cursor-pointer py-1 font-medium">Show who was left out</summary>
          <ul className="mt-2 max-h-72 overflow-y-auto text-[14px] text-[var(--muted)]">
            {r.examples.map((e, i) => (
              <li key={i} className="break-all">
                {[e.name, e.email || "(no address)"].filter(Boolean).join(", ")}: {REMOVED_LABELS[e.reason]}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </section>
  );
}
