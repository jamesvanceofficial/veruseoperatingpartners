export function Heading({ title, note }: { title: string; note?: React.ReactNode }) {
  return (
    <div>
      <h2 className="text-[18px] font-semibold text-[var(--text)]">{title}</h2>
      {note ? <p className="mt-1 max-w-[80ch] text-[14px] leading-relaxed text-[var(--muted)]">{note}</p> : null}
    </div>
  );
}
