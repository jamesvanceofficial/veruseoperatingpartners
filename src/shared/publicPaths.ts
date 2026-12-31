import { AI_ROUTES, CASE_STUDY_ROUTES, SERVICE_ROUTES } from "@/modules/marketing/routes";

/** Every address that opens without signing in. Each entry covers itself and the pages under it, nothing that merely starts with the same letters. */
const PUBLIC_PATHS = [
  "/login",
  "/reset-password",
  "/update-password",
  "/scan",
  "/start",
  // The share links sent to clients.
  "/assessment",
  "/proposal",
  // The public site.
  "/what-we-do",
  "/the-assessment",
  "/builds",
  "/systems-and-support",
  "/services",
  ...AI_ROUTES,
  ...SERVICE_ROUTES,
  "/case-studies",
  ...CASE_STUDY_ROUTES,
  "/about",
  "/contact",
  "/terms",
  "/privacy",
  // Booking a call, changing one, the stop-email link, and the "did the call happen?" buttons.
  "/book",
  "/call",
  "/stop",
  "/answer",
  // An outreach email's private link, and its unsubscribe link (Stage 64).
  "/go",
  "/unsubscribe",
  // Files under public/, which the matcher in proxy.ts doesn't skip.
  "/images",
  "/videos",
  // Read by crawlers and browsers with no session.
  "/sitemap.xml",
  "/robots.txt",
  "/og",
  "/icon",
];

export function isPublicPath(pathname: string): boolean {
  return pathname === "/" || PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

const RECORD = /^\/(organizations|crm-pipeline|business-assessments|proposals|build-packages|projects|tasks|meetings|subscriptions|support-tickets|conversations)\/([^/]+)/;
const NAMED = new Set(["new", "stripe"]);
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** A record address whose id can't be one, such as /projects/abc: "not found", never a database error. */
export function isBrokenRecordPath(pathname: string): boolean {
  const id = RECORD.exec(pathname)?.[2];
  return id !== undefined && !NAMED.has(id) && !UUID.test(id);
}
