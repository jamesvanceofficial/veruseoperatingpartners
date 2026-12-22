import Link from "next/link";
import { SixLinesBand, Split } from "@/modules/marketing/blocks";
import { ContactForm } from "@/modules/marketing/ContactForm";
import { FREE_SCAN_HREF } from "@/modules/marketing/links";
import { HeroCompass } from "@/modules/marketing/HeroCompass";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = pageMetadata({
  title: "Book a Call With Your Operating Partner | VERUS",
  description: "Tell us what is slowing your company down. We'll set up a 30-minute call and tell you what we'd fix first, or tell you plainly if it isn't a fit.",
  path: "/contact",
});

const CALL_FACTS = [
  { label: "How", detail: "Phone or video, whichever you prefer." },
  { label: "How long", detail: "About 30 minutes." },
  { label: "What we cover", detail: "Your company, what is slowing it down, and where you want it to go." },
  { label: "If it isn't a fit", detail: "We'll say so on the call." },
];

const NEXT_STEPS = [
  { title: "A person reads it", body: "We look at what you wrote and who you are before we reply." },
  { title: "We set up the call", body: "You describe what's breaking. We ask questions and tell you what we'd build first." },
  { title: "You get a written proposal", body: "If it's a fit, we put the first build in writing: what it is, how long it takes and what changes for you." },
];

export default function ContactPage() {
  return (
    <div className="flex flex-col">
      <section className="relative overflow-hidden">
        <HeroCompass />
        <div className="page-container relative grid grid-cols-1 items-start gap-12 pb-16 pt-10 sm:pb-24 sm:pt-16 lg:grid-cols-[1fr_1.15fr] lg:gap-16">
        <div className="flex flex-col gap-8">
          <h1 className="text-balance text-[clamp(40px,5.4vw,72px)] leading-[0.98]">Tell us what&apos;s slowing the company down.</h1>
          <p className="max-w-[52ch] text-[17px] leading-relaxed text-[var(--muted)] sm:text-[19px]">
            You&apos;ll be talking to an operating partner. We&apos;ll ask how the company runs today, and tell you what we&apos;d fix first.
          </p>
          <dl className="flex flex-col">
            {CALL_FACTS.map((f) => (
              <div key={f.label} className="grid grid-cols-1 gap-1 border-t border-[var(--hairline-strong)] py-4 sm:grid-cols-[9.5rem_1fr] sm:gap-6">
                <dt className="text-[16px] font-semibold">{f.label}</dt>
                <dd className="text-[16px] leading-relaxed text-[var(--muted)]">{f.detail}</dd>
              </div>
            ))}
          </dl>
          <p className="text-[16px] text-[var(--muted)]">
            Not ready to talk?{" "}
            <Link href={FREE_SCAN_HREF} className="font-semibold text-[var(--white)] underline underline-offset-4">
              Get your free assessment
            </Link>
          </p>
        </div>
        <ContactForm />
        </div>
      </section>

      <Split tone="light" photo="partner-meeting" title="After you press submit" items={NEXT_STEPS} />

      <SixLinesBand tone="dark" title="What we can take on." />
    </div>
  );
}
