/** Every Stage 42 route, in one plain module. src/proxy.ts (public paths), sitemap.ts and the dynamic pages all read it, so a new page can't be live in one and missing from another. */
export const AI_ROUTES = ["/ai", "/ai/ai-agents", "/ai/ai-office-staff", "/ai/ai-dispatch-and-scheduling", "/ai/ai-customer-assistants"] as const;

export const SERVICE_ROUTES = ["/services/advertising", "/services/social-media", "/services/seo", "/services/virtual-assistants"] as const;
