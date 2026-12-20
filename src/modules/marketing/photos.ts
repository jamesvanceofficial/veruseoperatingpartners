import type { ServicePagePath } from "./servicePages";

// Stage 46 — every photograph on the public site. Real people and real
// workplaces, from Unsplash (images.unsplash.com/photo-<id>, the free
// Unsplash licence, same source as Stage 27), self-hosted as
// public/images/photography/<key>-{640,1200}.webp. They show the kind of
// work a section is about; none of them is a VERUS client, and no alt text
// or caption may say or imply that one is. `id` records the source (null:
// a Stage 27 file whose id was not recorded then).
export const PHOTOS = {
  "open-office": { id: "1497215728101-856f4ea42174", alt: "A bright open-plan office with people working at their desks" },
  "meeting-room": { id: "1542744173-8e7e53415bb0", alt: "A team in a meeting room looking at a screen together" },
  "team-laptops": { id: "1522071820081-009f0129c71c", alt: "A group of colleagues working on laptops around one table" },
  "planning-wall": { id: "1552664730-d307ca884978", alt: "A woman arranging notes on a wall while her team looks on" },
  "drawing-plans": { id: "1503387762-592deb58ef4e", alt: "A man marking up building plans at a wooden table" },
  "site-crew": { id: "1504307651254-35680f356dfd", alt: "A construction crew in orange vests laying steel on a site" },
  electrician: { id: "1621905251189-08b45d6a269e", alt: "An electrician in a hard hat testing a panel" },
  cleaner: { id: "1581578731548-c64695cc6952", alt: "A cleaner in gloves working on a window" },
  "engineer-laptop": { id: "1581091226825-a6a2a5aee158", alt: "An engineer checking a laptop among machinery" },
  "dentist-patient": { id: "1606811841689-23dfddce3e95", alt: "A dentist showing a patient an X-ray on a screen" },
  "dental-room": { id: "1629909613654-28e377c37b09", alt: "A clean, empty dental treatment room" },
  "doctor-patient": { id: "1631217868264-e5b90bb7e133", alt: "A doctor talking with a patient in an exam room" },
  "doctor-phone": { id: "1576091160399-112ba8d25d1d", alt: "A doctor in a white coat using a phone" },
  "doctor-laptop": { id: "1576091160550-2173dba999ef", alt: "Hands typing on a laptop beside a stethoscope" },
  "practice-staff": { id: "1538108149393-fbbd81895907", alt: "Medical staff walking down a bright corridor" },
  "parcel-warehouse": { id: "1586528116311-ad8dd3c8310d", alt: "A busy warehouse floor stacked with parcels" },
  welder: { id: "1504328345606-18bbc8c9d7d1", alt: "A welder at work with sparks flying" },
  "truck-yard": { id: "1565793298595-6a879b1d9492", alt: "Trucks lined up in a freight yard, seen from above" },
  "truck-road": { id: "1519003722824-194d4455a60c", alt: "A freight truck on a mountain road" },
  "office-pair": { id: "1551836022-d5d88e9218df", alt: "Two women talking over a laptop at a meeting table" },
  "office-review": { id: "1551836022-4c4c79ecde51", alt: "Two colleagues looking at a tablet together" },
  "cafe-counter": { id: "1556740738-b6a63e27c4df", alt: "A customer paying at a cafe counter" },
  "shop-checkout": { id: "1556742049-0cfed4f6a45d", alt: "A shop owner serving a customer at the checkout" },
  "counter-service": { id: "1556745753-b2904692b3cd", alt: "A woman behind a counter smiling at a customer" },
  "phone-and-laptop": { id: "1423666639041-f56000c27a9a", alt: "Someone checking a phone beside an open laptop" },
  "desk-notes": { id: "1454165804606-c3d57bc86b40", alt: "Two people working through notes beside their laptops" },
  paperwork: { id: "1554224155-6726b3ff858f", alt: "Invoices, forms and a calculator spread on a table" },
  "office-call": { id: "1525182008055-f88b95ff7980", alt: "A man on the phone at his office desk" },
  "team-tablet": { id: "1543269865-cbf427effbad", alt: "Four colleagues gathered around a tablet" },
  "desk-help": { id: "1531482615713-2afd69097998", alt: "A woman helping a colleague at his screen" },
  "woman-laptop": { id: "1485217988980-11786ced9454", alt: "A woman smiling at her laptop in a cafe" },
  "two-screens": { id: "1542744094-3a31f272c490", alt: "A man working at a desk with two screens" },
  kitchen: { id: "1600565193348-f74bd3c7ccdf", alt: "A chef at the stove in a working kitchen" },
  workshop: { id: "1590496793929-36417d3117de", alt: "A craftsman finishing a tool in a workshop" },
  // The Stage 27 set, cut to the same two sizes.
  "construction-workers": { id: "1541888946425-d81bb19240f5", alt: "A row of construction workers looking over a building site" },
  handshake: { id: null, alt: "Two people shaking hands in an office" },
  "office-desk": { id: null, alt: "A man smiling at his laptop in an office" },
  "service-van": { id: null, alt: "A road crew worker directing traffic beside a service truck" },
  "warehouse-interior": { id: "1553413077-190dd305871c", alt: "A long warehouse aisle with full shelves" },
  "whiteboard-discussion": { id: null, alt: "Two colleagues working through a plan at a whiteboard" },
} as const;

export type PhotoKey = keyof typeof PHOTOS;

/** The photo on a card that links to a page. */
export const CARD_PHOTOS: Record<string, PhotoKey> = {
  "/ai": "two-screens",
  "/what-we-do": "engineer-laptop",
  "/systems-and-support": "meeting-room",
  "/ai/ai-agents": "two-screens",
  "/ai/ai-office-staff": "paperwork",
  "/ai/ai-dispatch-and-scheduling": "truck-yard",
  "/ai/ai-customer-assistants": "counter-service",
  "/ai/ai-office-assistant": "open-office",
  "/ai/ai-appointment-setter": "office-call",
  "/ai/ai-medical-scheduling": "doctor-patient",
  "/ai/ai-reminders-and-notifications": "phone-and-laptop",
  "/ai/ai-lead-follow-up": "desk-notes",
  "/ai/ai-advertising-automation": "team-laptops",
  "/ai/ai-social-media-automation": "kitchen",
  "/services/advertising": "planning-wall",
  "/services/social-media": "workshop",
  "/services/seo": "cafe-counter",
  "/services/virtual-assistants": "woman-laptop",
};

type PagePhotos = { problem: PhotoKey; steps?: PhotoKey; connects: PhotoKey; faq: PhotoKey };

/** The photos down each AI and service page. No photo repeats within a page, its related cards included. */
export const PAGE_PHOTOS: Record<ServicePagePath, PagePhotos> = {
  "/ai/ai-agents": { problem: "warehouse-interior", connects: "open-office", faq: "office-pair" },
  "/ai/ai-office-staff": { problem: "paperwork", connects: "desk-notes", faq: "office-pair" },
  "/ai/ai-dispatch-and-scheduling": { problem: "truck-road", connects: "electrician", faq: "site-crew" },
  "/ai/ai-customer-assistants": { problem: "shop-checkout", connects: "phone-and-laptop", faq: "cafe-counter" },
  "/ai/ai-office-assistant": { problem: "open-office", steps: "desk-notes", connects: "drawing-plans", faq: "office-pair" },
  "/ai/ai-appointment-setter": { problem: "office-call", steps: "electrician", connects: "cleaner", faq: "office-pair" },
  "/ai/ai-medical-scheduling": { problem: "dentist-patient", steps: "doctor-phone", connects: "doctor-laptop", faq: "practice-staff" },
  "/ai/ai-reminders-and-notifications": { problem: "dental-room", steps: "phone-and-laptop", connects: "truck-road", faq: "cleaner" },
  "/ai/ai-lead-follow-up": { problem: "desk-notes", steps: "drawing-plans", connects: "shop-checkout", faq: "office-pair" },
  "/ai/ai-advertising-automation": { problem: "team-laptops", steps: "two-screens", connects: "shop-checkout", faq: "cafe-counter" },
  "/ai/ai-social-media-automation": { problem: "kitchen", steps: "site-crew", connects: "welder", faq: "woman-laptop" },
  "/services/advertising": { problem: "shop-checkout", connects: "desk-notes", faq: "office-pair" },
  "/services/social-media": { problem: "welder", connects: "cleaner", faq: "electrician" },
  "/services/seo": { problem: "electrician", connects: "shop-checkout", faq: "cleaner" },
  "/services/virtual-assistants": { problem: "open-office", connects: "office-call", faq: "office-pair" },
};
