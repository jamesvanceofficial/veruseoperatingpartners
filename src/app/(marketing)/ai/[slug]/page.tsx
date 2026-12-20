import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AI_ROUTES } from "@/modules/marketing/routes";
import { pageMetadata } from "@/modules/marketing/seo";
import { getServicePage, type ServicePagePath } from "@/modules/marketing/servicePages";
import { ServicePageView } from "@/modules/marketing/ServicePageView";

export function generateStaticParams() {
  return AI_ROUTES.filter((r) => r !== "/ai" as string).map((r) => ({ slug: r.slice("/ai/".length) }));
}

type Props = { params: Promise<{ slug: string }> };
/** Only the paths in routes.ts exist; anything else is a 404. (notFound() rather than `dynamicParams = false`, which logs a NoFallbackError for every unknown URL a bot tries.) */
async function load({ params }: Props) {
  const path = `/ai/${(await params).slug}`;
  if (!(AI_ROUTES as readonly string[]).includes(path)) notFound();
  return getServicePage(path as ServicePagePath);
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const page = await load(props);
  return pageMetadata({ title: page.metaTitle, description: page.metaDescription, path: page.path });
}

export default async function AiDetailPage(props: Props) {
  const page = await load(props);
  return <ServicePageView page={page} hub={{ href: "/ai", label: "AI" }} />;
}
