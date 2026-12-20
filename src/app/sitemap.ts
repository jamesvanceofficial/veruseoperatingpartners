import type { MetadataRoute } from "next";
import { INDEXED_ROUTES } from "@/modules/marketing/routes";
import { SITE_URL } from "@/modules/marketing/seo";


export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return INDEXED_ROUTES.map((route) => ({
    url: `${SITE_URL}${route}`,
    lastModified: now,
    changeFrequency: "monthly" as const,
    priority: route === "" ? 1 : 0.7,
  }));
}
