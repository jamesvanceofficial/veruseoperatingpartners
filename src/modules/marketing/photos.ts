import type { ServicePagePath } from "./servicePages";

// Stage 56 — every image on the public site. Site imagery is generated for
// VERUS to illustrate the text beside it. It shows no real person, client or
// workplace, and no alt text, caption or copy may say or imply that it does.
// Real proof is only the product videos, the platform screenshots and the
// facts in home/platforms.ts and caseStudies.ts. New images are supplied by
// the owner; do not add stock photos.
//
// Each is self-hosted as public/images/photography/<key>-{640,1200}.webp at
// 16:9; `focus` is the object-position that keeps the subject in frame when
// a slot crops it to another shape. `files` overrides the two paths (the
// office at night reuses the Stage 53 background files).
type PhotoEntry = { alt: string; focus?: string; files?: { small: [string, number]; large: [string, number] } };

export const PHOTOS = {
  "ai-front-desk": { alt: "A screen answering a customer, filling a calendar and taking a call at an empty front desk" },
  "one-system": { alt: "A woman at one wide screen showing a pipeline, a schedule and paid invoices", focus: "42% 50%" },
  "follow-the-steps": { alt: "A worker ticking off a checklist on a tablet while the owner's office sits empty", focus: "40% 50%" },
  "ads-to-leads": { alt: "A video ad on a phone with new leads arriving on a laptop behind it" },
  "found-in-search": { alt: "A phone showing a business at the top of a local search, outside its storefront", focus: "40% 50%" },
  "virtual-assistant": { alt: "An assistant on a headset working in a business system, with the owner on a video call", focus: "55% 50%" },
  "after-hours-call": { alt: "A desk phone answering a call by itself in a dark office while a booking appears on screen" },
  "appointment-confirmed": { alt: "A phone showing a confirmed appointment", focus: "60% 50%" },
  "clinic-schedule": { alt: "A receptionist greeting a patient beside a full appointment schedule", focus: "45% 50%" },
  reminder: { alt: "A phone on a table showing an appointment reminder", focus: "60% 50%" },
  "follow-up-sequence": { alt: "A laptop showing follow-up messages leading to a booked appointment", focus: "45% 50%" },
  "dispatch-map": { alt: "A dispatch screen with routes on a map and jobs assigned, with service vans outside", focus: "60% 50%" },
  "paperwork-handled": { alt: "A stack of paper forms beside a screen where the same documents are processed" },
  "customer-chat": { alt: "A customer chatting with a business assistant on her phone outside a shop", focus: "50% 40%" },
  "social-calendar": { alt: "A content calendar of scheduled posts with one published on a phone", focus: "40% 50%" },
  "owner-night": { alt: "A business owner alone at a cluttered desk late at night" },
  "owner-chaos": { alt: "A business owner on the phone while two employees wait with paperwork" },
  "partner-meeting": { alt: "A business owner meeting two advisers at a screen of rising charts", focus: "40% 50%" },
  "owner-in-control": { alt: "A business owner watching his numbers on a screen while his team works", focus: "45% 50%" },
  "owner-leaving": { alt: "A business owner leaving the office at sunset while the team keeps working", focus: "55% 50%" },
  "office-night": {
    alt: "A dark executive office at night overlooking the city",
    focus: "48% 50%",
    files: { small: ["/images/backgrounds/office-night-1280.webp", 1280], large: ["/images/backgrounds/office-night-2560.webp", 2560] },
  },
} as const satisfies Record<string, PhotoEntry>;

export type PhotoKey = keyof typeof PHOTOS;

export function photoEntry(key: PhotoKey): PhotoEntry {
  return PHOTOS[key];
}

/** The photo on a card that links to a page. */
export const CARD_PHOTOS: Record<string, PhotoKey> = {
  "/ai": "ai-front-desk",
  "/what-we-do": "one-system",
  "/systems-and-support": "follow-the-steps",
  "/services/advertising": "ads-to-leads",
  "/services/social-media": "social-calendar",
  "/services/seo": "found-in-search",
  "/services/virtual-assistants": "virtual-assistant",
  "/ai/ai-agents": "ai-front-desk",
  "/ai/ai-office-staff": "paperwork-handled",
  "/ai/ai-dispatch-and-scheduling": "dispatch-map",
  "/ai/ai-customer-assistants": "customer-chat",
  "/ai/ai-office-assistant": "paperwork-handled",
  "/ai/ai-appointment-setter": "after-hours-call",
  "/ai/ai-medical-scheduling": "clinic-schedule",
  "/ai/ai-reminders-and-notifications": "reminder",
  "/ai/ai-lead-follow-up": "follow-up-sequence",
  "/ai/ai-advertising-automation": "ads-to-leads",
  "/ai/ai-social-media-automation": "social-calendar",
};

/** The six-lines cards (Home, Services) differ from CARD_PHOTOS in one place: "Social media and SEO" shows being found in search. */
export const SIX_LINE_CARD_PHOTOS: Record<string, PhotoKey> = { ...CARD_PHOTOS, "/services/social-media": "found-in-search" };

/** We build it / We fix it / You run it. */
export const METHOD_PHOTOS: readonly [PhotoKey, PhotoKey, PhotoKey] = ["partner-meeting", "owner-chaos", "owner-in-control"];

// A slot with no photo had none of the approved images that honestly shows
// what its text says: it stays empty until the owner supplies one.
type PagePhotos = { problem?: PhotoKey; steps?: PhotoKey; connects: PhotoKey; faq: PhotoKey };

/**
 * The photos down each AI and service page. No photo repeats within a page:
 * the method photos (METHOD_PHOTOS) and the related cards (CARD_PHOTOS)
 * count too, which is why every FAQ here is the office at night.
 */
export const PAGE_PHOTOS: Record<ServicePagePath, PagePhotos> = {
  "/ai/ai-agents": { problem: "owner-night", connects: "ai-front-desk", faq: "office-night" },
  "/ai/ai-office-staff": { problem: "paperwork-handled", connects: "one-system", faq: "office-night" },
  "/ai/ai-dispatch-and-scheduling": { problem: "owner-night", connects: "dispatch-map", faq: "office-night" },
  "/ai/ai-customer-assistants": { problem: "after-hours-call", connects: "one-system", faq: "office-night" },
  "/ai/ai-office-assistant": { problem: "owner-night", steps: "ai-front-desk", connects: "one-system", faq: "office-night" },
  "/ai/ai-appointment-setter": { problem: "owner-night", steps: "after-hours-call", connects: "one-system", faq: "office-night" },
  "/ai/ai-medical-scheduling": { problem: "clinic-schedule", steps: "ai-front-desk", connects: "one-system", faq: "office-night" },
  "/ai/ai-reminders-and-notifications": { steps: "reminder", connects: "one-system", faq: "office-night" },
  "/ai/ai-lead-follow-up": { problem: "owner-night", steps: "follow-up-sequence", connects: "one-system", faq: "office-night" },
  "/ai/ai-advertising-automation": { problem: "owner-night", connects: "one-system", faq: "office-night" },
  "/ai/ai-social-media-automation": { problem: "owner-night", connects: "one-system", faq: "office-night" },
  "/services/advertising": { problem: "follow-up-sequence", connects: "one-system", faq: "office-night" },
  "/services/social-media": { problem: "owner-night", connects: "one-system", faq: "office-night" },
  "/services/seo": { connects: "found-in-search", faq: "office-night" },
  "/services/virtual-assistants": { problem: "owner-night", connects: "one-system", faq: "office-night" },
};
