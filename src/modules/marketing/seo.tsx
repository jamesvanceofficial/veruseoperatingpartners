import type { Metadata } from "next";
import { HERO, IDENTITY, SIX_LINES } from "./positioning";

export const SITE_URL = "https://verusoperatingpartners.com";
const ORG_ID = `${SITE_URL}/#organization`;

/**
 * Title, description, canonical URL and full Open Graph/Twitter data for one
 * public page. The image is always named explicitly: a page that sets its
 * own `openGraph` REPLACES its parent's, so an inherited share image is
 * silently lost (every page but Home had none before Stage 42).
 */
export function pageMetadata({ title, description, path, noindex }: { title: string; description: string; path: string; noindex?: boolean }): Metadata {
  const image = { url: "/og", width: 1200, height: 630, alt: `${HERO.label}. ${HERO.headline}` };
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title, description, url: path, siteName: IDENTITY.name, type: "website", locale: "en_US", images: [image] },
    twitter: { card: "summary_large_image", title, description, images: [image.url] },
    ...(noindex ? { robots: { index: false, follow: false } } : {}),
  };
}

/** Structured data as a script tag; `<` is escaped so copy can never close the tag. */
export function JsonLd({ data }: { data: object }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c") }} />;
}

export function OrganizationJsonLd() {
  return (
    <JsonLd
      data={{
        "@type": "Organization",
        "@id": ORG_ID,
        name: IDENTITY.name,
        url: SITE_URL,
        description: `${IDENTITY.role} ${IDENTITY.oneLine}`,
        address: {
          "@type": "PostalAddress",
          postOfficeBoxNumber: "237",
          addressLocality: "Cambridge City",
          addressRegion: "IN",
          postalCode: "47327",
          addressCountry: "US",
        },
        areaServed: { "@type": "Country", name: "United States" },
        knowsAbout: SIX_LINES.map((l) => l.title),
      }}
    />
  );
}

export function ServiceJsonLd({ name, serviceType, description, path }: { name: string; serviceType: string; description: string; path: string }) {
  return (
    <JsonLd
      data={{
        "@type": "Service",
        name,
        serviceType,
        description,
        url: `${SITE_URL}${path}`,
        provider: { "@type": "Organization", "@id": ORG_ID, name: IDENTITY.name, url: SITE_URL },
        areaServed: { "@type": "Country", name: "United States" },
      }}
    />
  );
}

export function FaqJsonLd({ items }: { items: readonly { question: string; answer: string }[] }) {
  return (
    <JsonLd
      data={{
        "@type": "FAQPage",
        mainEntity: items.map((i) => ({ "@type": "Question", name: i.question, acceptedAnswer: { "@type": "Answer", text: i.answer } })),
      }}
    />
  );
}
