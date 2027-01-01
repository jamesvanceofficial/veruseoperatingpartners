import type { ServicePagePath } from "./servicePages";

// Stage 56/57 — every image on the public site. Site imagery is generated for
// VERUS to illustrate the text beside it. It shows no real person, client or
// workplace, and no alt text, caption or copy may say or imply that it does.
// Real proof is only the product videos, the platform screenshots and the
// facts in home/platforms.ts and caseStudies.ts. Case studies show only real
// platform screens (caseStudies.ts `shots`), never these, in the hero. New images are supplied by
// the owner; do not add stock photos.
//
// Each is self-hosted as public/images/photography/<key>-{640,1200}.webp at
// 16:9; `focus` is the object-position that keeps the subject in frame when
// a slot crops it to another shape. `files` overrides the two paths (the
// office at night reuses the Stage 53 background files).
type PhotoEntry = { alt: string; focus?: string; files?: { small: [string, number]; large: [string, number] } };

export const PHOTOS = {
  "ai-front-desk": { alt: "A screen answering a customer, filling a calendar and taking a call at an empty front desk" },
  "one-system": { alt: "A man at one wide screen showing a pipeline, a schedule and a checked-off list", focus: "25% 50%" },
  "follow-the-steps": { alt: "A worker in safety glasses ticking off a checklist on a tablet beside an empty glass office", focus: "48% 50%" },
  "ads-to-leads": { alt: "A video ad on a phone with new leads arriving on a laptop behind it" },
  "found-in-search": { alt: "A phone showing a business at the top of a local search, outside its storefront", focus: "40% 50%" },
  "virtual-assistant": { alt: "An assistant on a headset with a business system open and a video call beside it", focus: "35% 50%" },
  "after-hours-call": { alt: "A desk phone answering a call by itself in a dark office while a booking appears on screen" },
  "appointment-confirmed": { alt: "A phone showing a confirmed appointment", focus: "60% 50%" },
  "clinic-schedule": { alt: "A man in scrubs at a front desk greeting an older patient beside a full schedule", focus: "52% 50%" },
  reminder: { alt: "A phone on a table showing an appointment reminder", focus: "60% 50%" },
  "follow-up-sequence": { alt: "A laptop showing follow-up messages leading to a booked appointment", focus: "45% 50%" },
  "dispatch-map": { alt: "A dispatch screen with routes on a map and jobs assigned, with service vans outside", focus: "60% 50%" },
  "paperwork-handled": { alt: "A stack of paper forms beside a screen where the same documents are processed" },
  "customer-chat": { alt: "A smiling man messaging on his phone outside a hardware store at dusk", focus: "55% 50%" },
  "social-calendar": { alt: "A content calendar of scheduled posts with one published on a phone", focus: "40% 50%" },
  "owner-night": { alt: "A tired business owner at her desk late at night, with trucks parked outside the window", focus: "40% 50%" },
  "owner-chaos": { alt: "A business owner on the phone with his hand on his head while two employees wait with paperwork", focus: "52% 50%" },
  "partner-meeting": { alt: "A man pointing two colleagues to a screen of rising charts across a meeting table", focus: "45% 50%" },
  "owner-in-control": { alt: "A business owner with a coffee, looking at his numbers on a wall screen while his team works", focus: "52% 50%" },
  "owner-leaving": { alt: "A business owner walking out of the office at sunset with her keys while the team keeps working", focus: "45% 50%" },
  "missed-calls": { alt: "A phone showing a stack of missed calls beside an unattended desk phone" },
  "leads-waiting": { alt: "A laptop showing customer inquiries that have waited days without a reply" },
  "schedule-chaos": { alt: "A scheduling whiteboard covered in crossed-out jobs and sticky notes beside a ringing phone" },
  "ad-spend-unknown": { alt: "A laptop showing ad spend rising while leads stay flat" },
  "quiet-profile": { alt: "A phone showing a business profile with almost no posts", focus: "35% 50%" },
  "quiet-storefront": { alt: "A well-kept shop front at dusk on an empty street" },
  "no-show": { alt: "An empty client chair beside a calendar showing a missed appointment" },
  "inbox-overload": { alt: "A screen showing an overflowing inbox beside a stack of unopened mail" },
  "manual-entry": { alt: "An office worker copying figures onto paper by hand between a stack of forms and an old computer", focus: "55% 50%" },
  "ad-testing": { alt: "A screen comparing four ad versions with the best one highlighted" },
  "post-approval": { alt: "A laptop showing a drafted social post waiting for approval", focus: "40% 50%" },
  "six-lines-hub": { alt: "A wall screen showing six services feeding into one central system", focus: "50% 45%" },
  "assistant-team": { alt: "A video call with four remote assistants wearing headsets", focus: "60% 50%" },
  "ai-office-assistant": { alt: "A screen where an inbox, a calendar and a to-do list are being handled automatically" },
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
  "/ai/ai-office-assistant": "ai-office-assistant",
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
  "/ai/ai-agents": { problem: "manual-entry", connects: "ai-front-desk", faq: "office-night" },
  "/ai/ai-office-staff": { problem: "paperwork-handled", connects: "six-lines-hub", faq: "office-night" },
  "/ai/ai-dispatch-and-scheduling": { problem: "schedule-chaos", connects: "dispatch-map", faq: "office-night" },
  "/ai/ai-customer-assistants": { problem: "after-hours-call", connects: "six-lines-hub", faq: "office-night" },
  "/ai/ai-office-assistant": { problem: "inbox-overload", steps: "ai-office-assistant", connects: "six-lines-hub", faq: "office-night" },
  "/ai/ai-appointment-setter": { problem: "missed-calls", steps: "after-hours-call", connects: "six-lines-hub", faq: "office-night" },
  "/ai/ai-medical-scheduling": { problem: "clinic-schedule", steps: "ai-front-desk", connects: "six-lines-hub", faq: "office-night" },
  "/ai/ai-reminders-and-notifications": { problem: "no-show", steps: "reminder", connects: "six-lines-hub", faq: "office-night" },
  "/ai/ai-lead-follow-up": { problem: "leads-waiting", steps: "follow-up-sequence", connects: "six-lines-hub", faq: "office-night" },
  "/ai/ai-advertising-automation": { problem: "ad-spend-unknown", steps: "ad-testing", connects: "six-lines-hub", faq: "office-night" },
  "/ai/ai-social-media-automation": { problem: "quiet-profile", steps: "post-approval", connects: "six-lines-hub", faq: "office-night" },
  "/services/advertising": { problem: "ad-spend-unknown", connects: "six-lines-hub", faq: "office-night" },
  "/services/social-media": { problem: "quiet-profile", connects: "six-lines-hub", faq: "office-night" },
  "/services/seo": { problem: "quiet-storefront", connects: "found-in-search", faq: "office-night" },
  "/services/virtual-assistants": { problem: "inbox-overload", connects: "six-lines-hub", faq: "office-night" },
};
