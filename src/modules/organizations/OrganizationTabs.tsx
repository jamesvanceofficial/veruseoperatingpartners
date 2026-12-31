import { SECTIONS } from "./tabs";

/** Jumps to a section of the business page. */
export function OrganizationTabs() {
  return (
    <nav aria-label="On this page" className="-mx-1 flex gap-1 overflow-x-auto border-b border-[var(--hairline)] px-1">
      {SECTIONS.map((s) => (
        <a key={s.id} href={`#${s.id}`} className="focus-ring flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-[8px] px-3 text-[14px] font-medium text-[var(--muted)] hover:text-[var(--text)]">
          {s.label}
        </a>
      ))}
    </nav>
  );
}
