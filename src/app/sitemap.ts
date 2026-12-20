import type { MetadataRoute } from "next";
import { AI_ROUTES, CASE_STUDY_ROUTES, SERVICE_ROUTES } from "@/modules/marketing/routes";
import { SITE_URL } from "@/modules/marketing/seo";

const MARKETING_ROUTES = [
  "",
  ...AI_ROUTES,
  "/what-we-do",
  "/systems-and-support",
  "/services",
  ...SERVICE_ROUTES,
  "/builds",
  "/case-studies",
  ...CASE_STUDY_ROUTES,
  "/about",
  "/contact",
  "/the-assessment",
  "/scan",
];

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return MARKETING_ROUTES.map((route) => ({
    url: `${SITE_URL}${route}`,
    lastModified: now,
    changeFrequency: "monthly" as const,
    priority: route === "" ? 1 : 0.7,
  }));
}
