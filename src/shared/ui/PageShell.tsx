export function PageShell({ title, subtitle, actions, children }: { title: string; subtitle?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="page-container flex flex-1 flex-col gap-6 py-7 sm:py-9">
      <PageHeading title={title} subtitle={subtitle} actions={actions} />
      {children}
    </div>
  );
}

/** The one page heading in COMPASS: title, a line under it, buttons on the right (below on a phone). */
export function PageHeading({ title, subtitle, actions }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        <h1 className="text-[28px] leading-tight text-[var(--text)] sm:text-[34px]">{title}</h1>
        {subtitle ? <p className="mt-1 max-w-[80ch] text-[15px] text-[var(--muted)]">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-3">{actions}</div> : null}
    </div>
  );
}
