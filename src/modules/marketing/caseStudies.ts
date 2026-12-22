import { RBL_STAFFING, type Platform } from "./home/platforms";
import type { PhotoKey } from "./photos";
import type { CaseStudyPath } from "./routes";

// Stage 49 — one case study per platform, each in the same four parts: the
// problem, what we built, how it runs day to day, see it working.
//
// Every line here restates a fact from home/platforms.ts, from the two
// Stage 18 studies (RBL Safety, Radiant Moments) or supplied by James (the RBL
// staffing line and build list). Add nothing that is not stated in one of
// those: no numbers, results, client names or quotes. Only RBL has a staffing
// fact, so only its third part is titled "What we run and staff"; the others
// claim no staffing.

export type CaseStudy = {
  slug: Platform["slug"];
  path: CaseStudyPath;
  client: string;
  metaTitle: string;
  metaDescription: string;
  h1: string;
  lead: string;
  /** The card on /case-studies, and /start for the two it shows. */
  summary: string;
  problem: string[];
  builtIntro?: string;
  built: string[];
  run: string[];
  /** Only where VERUS staffing is a supplied fact: titles the `run` section "What we run and staff" instead of "How it runs day to day". */
  staffed?: true;
  /** The public website, only for a platform anyone can open without a login. */
  liveUrl?: string;
  /** Kinds of work, never the client. No photo repeats within a page. */
  photos: { hero: PhotoKey; problem: PhotoKey; built: PhotoKey; run: PhotoKey };
};

export const CASE_STUDIES: CaseStudy[] = [
  {
    slug: "w2d-leadflow",
    path: "/case-studies/w2d-leadflow",
    client: "W2D LeadFlow",
    metaTitle: "W2D LeadFlow Case Study: Lead to Invoice | VERUS",
    metaDescription: "Work was scheduled in one place, done in another and billed from memory. See the command center VERUS built to carry it from the lead to the invoice.",
    h1: "One command center, from lead to invoice.",
    lead: "Scheduling, field work and billing used to live in different places. W2D LeadFlow puts them on one screen.",
    summary: "Work was scheduled in one place, done in another and billed from memory. Now one command center carries it from the lead to the invoice.",
    problem: [
      "Work was scheduled in one place, done in another and billed from memory at month end.",
      "Rates changed by time of day, travel and equipment.",
      "Invoices were only as good as whoever remembered the rules.",
    ],
    built: [
      "One command center, from leads through to dispatch",
      "Multi-day jobs",
      "Field check-in",
      "Work orders signed on site",
      "A contractor roster with insurance and tax docs",
      "Payouts",
      "Invoicing that applies the rate card itself",
    ],
    run: ["Pipeline, schedule and open tickets sit on one screen.", "Every job carries its own cost and profit as it happens."],
    photos: { hero: "engineer-laptop", problem: "paperwork", built: "electrician", run: "team-tablet" },
  },
  {
    slug: "rbl-safety",
    path: "/case-studies/rbl-safety",
    client: "RBL Safety",
    metaTitle: "RBL Safety Case Study: Dispatch, Payroll, Billing | VERUS",
    metaDescription: "A Denver security company ran dispatch, scheduling and payroll by phone, text and spreadsheet. See the platform VERUS built and the dispatchers we trained.",
    h1: "A dispatch desk that doesn't need the owner's phone.",
    lead: "RBL Safety is a security services company in Denver, CO. Scheduling, dispatch, payroll and billing now run on one platform.",
    summary:
      "A security services company running dispatch, scheduling, and payroll by phone call, text, and spreadsheet — moved onto one real platform, with VAs trained to run it day to day.",
    problem: [
      "Dispatch ran by phone call and text, scheduling by spreadsheet, and payroll by reconciling hours after the fact.",
      "Every new guard, schedule change and payroll cycle went through the owner's phone.",
      "Shifts change all day, and each change has to land twice: what the officer is paid and what the client is billed.",
      "When those drift apart, the company bleeds where nobody can see.",
    ],
    builtIntro: "One platform in place of phone calls and spreadsheets, on documented processes an assistant can run without the owner.",
    built: [
      "Officer scheduling",
      "Dispatch desk",
      "AI auto-dispatch",
      "Payroll tied to approved shifts",
      "Client billing from the same approved shift",
      "Cancellation billing that reaches both the client invoice and the officer's pay",
      "Fleet tracking",
      "Vehicle maintenance, with a ticket page for the outside repair shop",
      "A client portal",
    ],
    run: [
      RBL_STAFFING,
      "The assistants were sourced, trained and handed over to run the new system day to day.",
      "Dispatch, scheduling and payroll run on documented processes, so the owner isn't needed in every shift.",
      "106 people work in it daily. It started at 75 users and bills monthly on headcount.",
      "Pay and billing come from one record, so they can't disagree.",
    ],
    staffed: true,
    photos: { hero: "two-screens", problem: "office-call", built: "service-van", run: "desk-help" },
  },
  {
    slug: "etrax",
    path: "/case-studies/etrax",
    client: "etrax",
    metaTitle: "etrax Case Study: An Overnight AI Agent | VERUS",
    metaDescription: "Thousands of small decisions a day across marketplaces, and nobody to watch them all. See the commerce system and overnight AI agent VERUS built.",
    h1: "An AI agent that works the night shift.",
    lead: "etrax is a commerce operating system. The agent works overnight, and the owner decides in the morning.",
    summary: "Thousands of small decisions a day across marketplaces. An AI agent works through them overnight and leaves the owner a short list.",
    problem: [
      "Thousands of small decisions a day across marketplaces: what to buy, what to reprice, what went out of stock, what you were quietly charged.",
      "Nobody can watch it all.",
      "The misses are the expensive ones.",
    ],
    built: [
      "A commerce operating system with an AI agent that works overnight",
      "Scanning and watchlists",
      "Pricing",
      "Purchase orders, receiving and inbound",
      "Customer orders",
      "Fee reconciliation and claims",
    ],
    run: ["The owner wakes to a written brief.", "A short list of decisions is waiting on a yes.", "Nothing moves money until somebody approves it."],
    photos: { hero: "parcel-warehouse", problem: "shop-checkout", built: "warehouse-interior", run: "desk-notes" },
  },
  {
    slug: "verus-trading",
    path: "/case-studies/verus-trading",
    client: "VERUS Trading",
    metaTitle: "VERUS Trading Case Study: A Graded Track Record | VERUS",
    metaDescription: "Claims are easy to make and almost impossible to check. See the scanner, analyzer and track record VERUS built to grade every call the system makes.",
    h1: "A track record that grades every call.",
    lead: "Every call VERUS Trading makes is scored and kept, win or lose.",
    summary: "Claims are easy to make and almost impossible to check. This system scores every call it makes and keeps it, win or lose.",
    problem: [
      "Claims are easy to make and almost impossible to check.",
      "One question is worth answering: does a method pay across hundreds of attempts, not whether it worked once.",
    ],
    built: ["A scanner", "An analyzer", "Backtesting", "Defined setups and strategies", "A track record that grades every call the system makes"],
    run: ["Every call is scored and kept, win or lose.", "Performance becomes a record instead of a story."],
    photos: { hero: "office-review", problem: "meeting-room", built: "two-screens", run: "whiteboard-discussion" },
  },
  {
    slug: "verus-trading-bot",
    path: "/case-studies/verus-trading-bot",
    client: "VERUS Trading Bot",
    metaTitle: "VERUS Trading Bot Case Study: Software That Sells | VERUS",
    metaDescription: "Software is only a business when a stranger can buy it without the founder in the room. See the site, checkout, licensing and accounts VERUS built.",
    h1: "Software that sells without a phone call.",
    lead: "A stranger can buy VERUS Trading Bot and run it without the founder in the room.",
    summary: "Software is only a business when a stranger can buy it and run it. This one sells and renews without a phone call.",
    problem: ["Software is only a business when a stranger can buy it.", "They also have to be able to run it without the founder in the room."],
    built: ["A product site", "Pricing and checkout", "Licensing", "Member accounts", "Signed agreements", "A referral program", "A members' community"],
    run: ["It sells and renews without a phone call.", "Subscribers pay monthly whether or not anyone worked that day."],
    liveUrl: "https://verustradingbot.com",
    photos: { hero: "woman-laptop", problem: "phone-and-laptop", built: "team-laptops", run: "open-office" },
  },
  {
    slug: "radiant-moments",
    path: "/case-studies/radiant-moments",
    client: "Radiant Moments",
    metaTitle: "Radiant Moments Case Study: Site, Booking, Ads | VERUS",
    metaDescription: "A local service business that depended on word of mouth. See the website, booking funnel, CRM and paid advertising VERUS built to bring in work.",
    h1: "From word of mouth to a booking system.",
    lead: "A local service business given the website, advertising and sales process it needed to grow.",
    summary:
      "A local service business with no real way to generate or close leads — given the website, advertising, lead generation, and sales process it needed to scale past word of mouth.",
    problem: [
      "Radiant Moments depended entirely on word of mouth and referrals, so it grew only as fast as the owner could talk to people.",
      "There was no website built to generate business, and no advertising.",
      "Inquiries came in and were handled ad hoc, with no way to know how many were being lost.",
    ],
    built: [
      "The brand",
      "A website built to convert visitors into inquiries",
      "A booking funnel and quote requests",
      "A CRM behind it",
      "Paid advertising pointed at all of it",
      "A lead generation process to capture and follow up on interest",
      "A documented closing process, so inquiries become booked business",
    ],
    run: [
      "Website, advertising, lead generation and closing work as one system.",
      "Customers find it, price it and request a date without a phone call ever happening.",
      "A team member can run the follow-up and closing, so it no longer depends on the owner handling every inquiry.",
    ],
    liveUrl: "https://myradiantmoments.com",
    photos: { hero: "counter-service", problem: "office-pair", built: "planning-wall", run: "office-desk" },
  },
];

export const caseStudyPath = (platformSlug: string): CaseStudyPath => {
  const study = CASE_STUDIES.find((c) => c.slug === platformSlug);
  if (!study) throw new Error(`caseStudies.ts: no case study for platform "${platformSlug}"`);
  return study.path;
};
