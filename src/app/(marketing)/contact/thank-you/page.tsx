import { LinkButton } from "@/shared/ui/LinkButton";
import { Card } from "@/shared/ui/Card";
import { HeroCompass } from "@/modules/marketing/HeroCompass";
import { Photo } from "@/modules/marketing/Photo";
import { pageMetadata } from "@/modules/marketing/seo";

export const metadata = pageMetadata({
  title: "Thank You, We Have Your Message | VERUS",
  description: "We've received your message and will follow up to schedule a call.",
  path: "/contact/thank-you",
  noindex: true,
});

export default function ContactThankYouPage() {
  return (
    <section className="relative overflow-hidden">
      <HeroCompass />
      <div className="page-container relative grid grid-cols-1 items-center gap-10 py-16 sm:py-24 lg:grid-cols-2 lg:gap-16">
      <Card strong className="fade-scale-in flex flex-col items-start gap-5 px-8 py-12">
        <h1 className="text-[36px] leading-tight text-[var(--cream)]">We&apos;ve got it.</h1>
        <p className="text-[17px] leading-relaxed text-[var(--muted)]">
          We&apos;ll follow up to set up a call. Until then, the free scan takes about four minutes and shows you your top three
          bottlenecks.
        </p>
        <LinkButton href="/scan" variant="primary" className="btn-lg">
          Take the free scan
        </LinkButton>
      </Card>
      <Photo name="office-review" priority />
      </div>
    </section>
  );
}
