import { liveParts, type Sheet } from "../script";

/** A line of the script. What is typed in during the call fills its blanks. */
export function Say({ say, sheet }: { say: string; sheet: Sheet }) {
  return (
    <>
      {liveParts(say, sheet).map((p, i) => (p.blank ? <span key={i} className="rounded-[6px] border border-dashed border-[var(--hairline-strong)] px-1.5 text-[var(--muted)]">{p.text}</span> : <span key={i}>{p.text}</span>))}
    </>
  );
}
