import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CASE_STUDIES } from "@/modules/marketing/caseStudies";
import { CaseStudyView } from "@/modules/marketing/CaseStudyView";
import { pageMetadata } from "@/modules/marketing/seo";

export function generateStaticParams() {
  return CASE_STUDIES.map((c) => ({ slug: c.slug }));
}

type Props = { params: Promise<{ slug: string }> };
async function load({ params }: Props) {
  const { slug } = await params;
  return CASE_STUDIES.find((c) => c.slug === slug) ?? notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const study = await load(props);
  return pageMetadata({ title: study.metaTitle, description: study.metaDescription, path: study.path });
}

export default async function CaseStudyPage(props: Props) {
  return <CaseStudyView study={await load(props)} />;
}
