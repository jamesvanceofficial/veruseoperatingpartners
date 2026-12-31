import type { MetadataRoute } from "next";
import { SITE_URL } from "@/modules/marketing/seo";

/** Everything public is crawlable. Private share links and the app's own API stay out of search. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/assessment/", "/proposal/", "/book/", "/call/", "/stop/", "/answer/", "/go/", "/unsubscribe/"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
