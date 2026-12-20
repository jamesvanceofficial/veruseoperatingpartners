import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SERVICE_ROUTES } from "@/modules/marketing/routes";
import { pageMetadata } from "@/modules/marketing/seo";
import { getServicePage, type ServicePagePath } from "@/modules/marketing/servicePages";
import { ServicePageView } from "@/modules/marketing/ServicePageView";
import { VaRules } from "@/modules/marketing/VaRules";

export function generateStaticParams() {
  return SERVICE_ROUTES.filter((r) => r !== "/services" as string).map((r) => ({ slug: r.slice("/services/".length) }));
}

type Props = { params: Promise<{ slug: string }> };
/** Only the paths in routes.ts exist; anything else is a 404. (notFound() rather than `dynamicParams = false`, which logs a NoFallbackError for every unknown URL a bot tries.) */
async function load({ params }: Props) {
  const path = `/services/${(await params).slug}`;
  if (!(SERVICE_ROUTES as readonly string[]).includes(path)) notFound();
  return getServicePage(path as ServicePagePath);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const page = await load(props);
  return pageMetadata({ title: page.metaTitle, description: page.metaDescription, path: page.path });
}

export default async function ServiceDetailPage(props: Props) {
  const page = await load(props);
  return <ServicePageView page={page} hub={{ href: "/services", label: "Services" }} extra={page.path === "/services/virtual-assistants" ? <VaRules /> : undefined} />;
}
