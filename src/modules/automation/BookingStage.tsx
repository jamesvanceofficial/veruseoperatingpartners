import { HeroCompass } from "@/modules/marketing/HeroCompass";

/** The one layout for /book, /call and /stop: words on the left, the thing to do on the right. */
export function BookingStage({ title, lead, facts, children }: { title: string; lead: string; facts?: { label: string; detail: string }[]; children: React.ReactNode }) {
  return (
    <section className="relative overflow-hidden">
      <HeroCompass place="booking" />
      <div className="page-container relative grid grid-cols-1 items-start gap-10 pb-16 pt-10 sm:pb-24 sm:pt-16 lg:grid-cols-2 lg:gap-16">
        <div className="flex flex-col gap-7">
          <h1 className="text-balance text-[clamp(40px,5.4vw,72px)] leading-[0.98]">{title}</h1>
          <p className="max-w-[46ch] text-[17px] leading-relaxed text-[var(--white)] sm:text-[19px]">{lead}</p>
          {facts ? (
            <dl className="hidden flex-col sm:flex">
              {facts.map((f) => (
                <div key={f.label} className="grid grid-cols-[9.5rem_1fr] gap-6 border-t border-[var(--hairline-strong)] py-4">
                  <dt className="text-[16px] font-semibold">{f.label}</dt>
                  <dd className="text-[16px] leading-relaxed text-[var(--white)]">{f.detail}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
        {children}
      </div>
    </section>
  );
}

export const CALL_FACTS = [
  { label: "How", detail: "Phone or video, whichever you prefer." },
  { label: "How long", detail: "About 30 minutes." },
  { label: "What we cover", detail: "Your company, what is slowing it down, and what we'd build first." },
  { label: "If it isn't a fit", detail: "We'll say so on the call." },
];
