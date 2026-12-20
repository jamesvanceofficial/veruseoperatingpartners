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
