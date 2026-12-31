/** The seven AI use-case pages (Stage 44). */
export const AI_USE_CASE_ROUTES = [
  "/ai/ai-office-assistant",
  "/ai/ai-appointment-setter",
  "/ai/ai-medical-scheduling",
  "/ai/ai-reminders-and-notifications",
  "/ai/ai-lead-follow-up",
  "/ai/ai-advertising-automation",
  "/ai/ai-social-media-automation",
] as const;

/** Every Stage 42 and 44 route, in one plain module. src/proxy.ts (public paths), sitemap.ts and the dynamic pages all read it, so a new page can't be live in one and missing from another. */
export const AI_ROUTES = ["/ai", "/ai/ai-agents", "/ai/ai-office-staff", "/ai/ai-dispatch-and-scheduling", "/ai/ai-customer-assistants", ...AI_USE_CASE_ROUTES] as const;

export const SERVICE_ROUTES = ["/services/advertising", "/services/social-media", "/services/seo", "/services/virtual-assistants"] as const;

/** One case study per platform in home/platforms.ts (Stage 49). The last segment is the platform's slug. */
export const CASE_STUDY_ROUTES = [
  "/case-studies/w2d-leadflow",
  "/case-studies/rbl-safety",
  "/case-studies/etrax",
  "/case-studies/verus-trading",
  "/case-studies/verus-trading-bot",
  "/case-studies/radiant-moments",
] as const;

export type CaseStudyPath = (typeof CASE_STUDY_ROUTES)[number];

/** Every public page search engines should list (the sitemap). Page-view tracking accepts these plus a few unlisted ones (tracking/paths.ts). */
export const INDEXED_ROUTES: readonly string[] = [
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
  "/book",
  "/contact",
  "/the-assessment",
  "/scan",
  "/terms",
  "/privacy",
];
