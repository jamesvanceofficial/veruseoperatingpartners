import { LinkButton } from "@/shared/ui/LinkButton";
import { Card } from "@/shared/ui/Card";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = pageMetadata({
  title: "Thank You, We Have Your Message | VERUS",
  description: "We've received your message and will follow up to schedule a call.",
  path: "/contact/thank-you",
  noindex: true,
});

export default function ContactThankYouPage() {
  return (
    <section className="page-container flex flex-col items-center gap-6 py-24 text-center">
      <Card strong className="fade-scale-in flex max-w-lg flex-col items-center gap-5 px-8 py-12">
        <h1 className="text-[36px] leading-tight text-[var(--cream)]">We&apos;ve got it.</h1>
        <p className="text-[17px] leading-relaxed text-[var(--muted)]">
          We&apos;ll follow up to set up a call. Until then, the free scan takes about four minutes and shows you your top three
          bottlenecks.
        </p>
        <LinkButton href="/scan" variant="primary" className="px-6 py-3 text-[14px]">
          Take the free scan
        </LinkButton>
      </Card>
    </section>
  );
}
