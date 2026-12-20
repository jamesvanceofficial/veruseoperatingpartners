// Stage 42 — the locked VERUS identity, the single source for every public
// page. Pages import from here; they never retype or reframe it.
//
// VERUS is the operating partner for owner-run companies. It is not a
// software development shop, not coaching and not mentoring. Always say
// "systems and processes", both. No prices on any public page.

/** The mailing address: the footer and every automated email carry it. */
export const SITE_ADDRESS = "PO Box 237, Cambridge City, IN 47327";

export const IDENTITY = {
  name: "VERUS OPERATING PARTNERS LLC",
  role: "The operating partner for owner-run companies.",
  /** The one line. Reproduce exactly. */
  oneLine:
    "We build the AI, systems and processes your company runs on, then run your ads, social and staffing on top of it, as your operating partner.",
  /** What an operating partner is, in three short lines. */
  whatItIs: [
    "Large investor-owned companies get an operating partner who comes in, fixes how the company runs, and stays.",
    "Owner-run companies never get one.",
    "VERUS is that partner.",
  ],
  notThis: "VERUS is not a software development shop, and it is not coaching or mentoring. We do the work, inside your company, and we stay.",
  whoWeServe: "Owner-run companies, roughly $1M–$25M in revenue, in any industry.",
  delivery: "Nationwide, delivered remotely.",
} as const;

/** Stage 48 — the opening of Home, /start and the share image. Reproduce exactly. */
export const HERO = {
  label: "VERUS OPERATING PARTNERS",
  headline: "Your company should run on systems, not on you.",
  subline: "We build the AI, systems and processes, then run your advertising, social media and staffing. One operating partner for all of it.",
} as const;

export type MethodStep = { n: string; title: string; summary: string };

/** How it works, on every page, in this order. */
export const METHOD: MethodStep[] = [
  {
    n: "01",
    title: "Find it",
    summary: "We find the bottlenecks and learn what you want the company to become, before we fix anything.",
  },
  {
    n: "02",
    title: "Build it",
    summary: "We build the fix alongside you and your people, step by step, biggest bottleneck first.",
  },
  {
    n: "03",
    title: "Run it",
    summary: "We stay on every month, running what we built and improving it as the company changes.",
  },
];

export type BusinessLine = { n: string; title: string; short: string; href: string; linkLabel: string };

/** The six lines of business, in their fixed order. */
export const SIX_LINES: BusinessLine[] = [
  {
    n: "01",
    title: "AI",
    short: "We design and build AI that does real work inside the company: answering, scheduling, dispatching and handling the paperwork.",
    href: "/ai",
    linkLabel: "See the AI we build",
  },
  {
    n: "02",
    title: "Software and systems",
    short: "One place where the work is sold, scheduled, done and billed, built around how your company actually operates.",
    href: "/what-we-do",
    linkLabel: "See software and systems",
  },
  {
    n: "03",
    title: "Systems and processes",
    short: "How the work gets done, written down and built into the system, so it holds when you are not in the room.",
    href: "/systems-and-support",
    linkLabel: "See systems and processes",
  },
  {
    n: "04",
    title: "Advertising",
    short: "We run the ads, and every lead lands in the system where someone follows it up.",
    href: "/services/advertising",
    linkLabel: "See advertising",
  },
  {
    n: "05",
    title: "Social media and SEO",
    short: "We run the accounts and get the business found when people search for what you do.",
    href: "/services/social-media",
    linkLabel: "See social media and SEO",
  },
  {
    n: "06",
    title: "Virtual assistants",
    short: "Hired, trained on the system we built, and placed in your company.",
    href: "/services/virtual-assistants",
    linkLabel: "See virtual assistants",
  },
];
