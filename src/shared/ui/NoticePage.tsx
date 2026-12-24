import { CompassMark } from "./CompassMark";

/** "Not found" and "something broke": one plain message and the way back. */
export function NoticePage({ title, children, actions }: { title: string; children: React.ReactNode; actions: React.ReactNode }) {
  return (
    <div className="app flex min-h-[70dvh] flex-1 flex-col items-center justify-center gap-5 px-5 py-16 text-center">
      <CompassMark className="h-12 w-12" />
      <h1 className="text-[30px] leading-tight text-[var(--text)]">{title}</h1>
      <p className="max-w-[52ch] text-[15px] text-[var(--muted)]">{children}</p>
      <div className="flex flex-wrap justify-center gap-3">{actions}</div>
    </div>
  );
}
