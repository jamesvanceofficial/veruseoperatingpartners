"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { applyAdTags, type AdTagIds } from "./adTags";
import { isPrivateLink, publicPath } from "./paths";
import { getVisitId } from "./visit";

/**
 * Records one page view per public page (first-party: our own endpoint, our
 * own database) and loads the optional ad tags. Renders nothing.
 */
export function SiteTracker() {
  const pathname = usePathname();
  const last = useRef<string | null>(null);

  useEffect(() => {
    const page = publicPath(pathname);
    const query = new URLSearchParams(window.location.search);
    const first = last.current === null;
    // A private link losing its token from the address bar is still the same page.
    const newPage = page !== last.current;
    last.current = page ?? pathname;
    let cancelled = false;
    fetch("/api/public/track", {
      method: "POST",
      keepalive: true,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        page: newPage ? page : null,
        visitId: getVisitId(),
        referrer: first ? document.referrer : window.location.origin,
        utm: first ? { source: query.get("utm_source"), medium: query.get("utm_medium"), campaign: query.get("utm_campaign"), term: query.get("utm_term"), content: query.get("utm_content") } : null,
        fbclid: first ? query.get("fbclid") : null,
      }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload: { tags?: AdTagIds } | null) => {
        if (!cancelled && payload?.tags && !isPrivateLink(pathname)) applyAdTags(payload.tags, newPage);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return null;
}
