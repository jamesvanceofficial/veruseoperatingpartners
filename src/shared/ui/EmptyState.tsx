import { LinkButton } from "./LinkButton";

/** Nothing here yet: one line saying so, and the one useful next step when there is one. */
export function EmptyState({ title, description, actionLabel, actionHref }: { title: string; description?: string; actionLabel?: string; actionHref?: string }) {
  return (
    <div className="glass-panel flex flex-col items-start gap-2 px-6 py-8">
      <h3 className="text-[18px] text-[var(--text)]">{title}</h3>
      {description ? <p className="max-w-[70ch] text-[14px] text-[var(--muted)]">{description}</p> : null}
      {actionLabel && actionHref ? (
        <LinkButton href={actionHref} variant="primary" className="mt-3">
          {actionLabel}
        </LinkButton>
      ) : null}
    </div>
  );
}
