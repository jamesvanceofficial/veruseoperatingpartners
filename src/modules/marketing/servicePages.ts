// Content for the eleven AI pages and four service pages (Stages 42 and 44). One
// shape, rendered by ServicePageView. Rules for editing:
//  - Proof names a platform in home/platforms.ts and renders its supplied
//    copy as-is. If there is no real proof for a page, leave `proof` out.
//  - No prices, no promised results, no invented clients or numbers.
//  - Systems and processes, always both.

import { VA_MINIMUM_HOURS_PER_WEEK } from "@/modules/assessments/supportAddOns";
import type { ScenarioKey } from "./motion/scenarios";
import { AI_USE_CASE_ROUTES, type AI_ROUTES, type SERVICE_ROUTES } from "./routes";

export type ServicePagePath = Exclude<(typeof AI_ROUTES)[number], "/ai"> | (typeof SERVICE_ROUTES)[number];

export type ServicePage = {
  path: ServicePagePath;
  /** Short name: links, breadcrumb, structured data. */
  name: string;
  /** One line for cards that link here. */
  short: string;
  metaTitle: string;
  metaDescription: string;
  serviceType: string;
  scenario: ScenarioKey;
  h1: string;
  lead: string;
  plain: { title: string; body: string[] };
  problem: { title: string; items: { title: string; body: string }[] };
  /** Use-case pages only: what the AI does, in order. */
  steps?: { title: string; items: { title: string; body: string }[] };
  build: { title: string; find: string; build: string; run: string };
  connects: { title: string; intro: string; items: string[] };
  /** platformSlug must exist in PLATFORMS; note says plainly how the proof relates to this page. */
  proof?: { platformSlug: string; title: string; note: string };
  faq: { question: string; answer: string }[];
  related: { href: string; label: string; short: string }[];
  cta: { heading: string; line: string };
};

const REL = {
  agents: { href: "/ai/ai-agents", label: "AI agents", short: "AI that does a whole job, by your rules." },
  office: { href: "/ai/ai-office-staff", label: "AI office staff", short: "AI that reads, files and prepares the office paperwork." },
  dispatch: { href: "/ai/ai-dispatch-and-scheduling", label: "AI dispatch and scheduling", short: "AI that matches the work to the right available person." },
  customers: { href: "/ai/ai-customer-assistants", label: "AI customer assistants", short: "AI that answers customers at any hour, from your own facts." },
  assistant: { href: "/ai/ai-office-assistant", label: "AI office assistant", short: "AI your people can ask for an answer, a file or a draft." },
  setter: { href: "/ai/ai-appointment-setter", label: "AI appointment setter", short: "AI that turns inquiries into appointments on your calendar." },
  medical: { href: "/ai/ai-medical-scheduling", label: "AI medical scheduling", short: "AI that books and moves visits for medical and dental practices." },
  reminders: { href: "/ai/ai-reminders-and-notifications", label: "AI reminders and notifications", short: "AI that reminds, reads the reply and updates the schedule." },
  followUp: { href: "/ai/ai-lead-follow-up", label: "AI lead follow-up", short: "AI that stays with every lead until it books or closes." },
  adAutomation: { href: "/ai/ai-advertising-automation", label: "AI advertising automation", short: "AI that builds, watches and adjusts ads inside your limits." },
  socialAutomation: { href: "/ai/ai-social-media-automation", label: "AI social media automation", short: "AI that plans, writes, schedules and answers for you." },
  ads: { href: "/services/advertising", label: "Advertising", short: "We run the ads and track which ones become work." },
  social: { href: "/services/social-media", label: "Social media", short: "We run the accounts, from the post to the reply." },
  seo: { href: "/services/seo", label: "SEO", short: "We get the business found when people search for what you do." },
  va: { href: "/services/virtual-assistants", label: "Virtual assistants", short: "Hired, trained on the system we built, and placed." },
  software: { href: "/what-we-do", label: "Software and systems", short: "One place where work is sold, scheduled, done and billed." },
  processes: { href: "/systems-and-support", label: "Systems and processes", short: "How the work gets done, written down and kept current." },
};

const AI_COST = {
  question: "What does it cost?",
  answer:
    "It depends on the work the AI takes on and what it has to connect to. We talk it through on the call, then put the scope and the cost in a written proposal before anything is built.",
};

export const SERVICE_PAGES: ServicePage[] = [
  {
    path: "/ai/ai-agents",
    name: "AI agents",
    short: "AI that does a whole job, step by step, and brings you the decisions you want to make.",
    metaTitle: "AI Agents for Owner-Run Companies | VERUS",
    metaDescription:
      "An AI agent does a whole job, checks its own list and brings the owner the decisions. VERUS designs, builds and runs AI agents for owner-run companies.",
    serviceType: "AI agent design, development and operation",
    scenario: "agents",
    h1: "AI agents that finish the job.",
    lead: "An agent works through a job the way a good employee would: it checks, sorts, prepares and follows up. You choose which decisions it makes itself and which come to you.",
    plain: {
      title: "A chatbot answers questions. An agent does the work.",
      body: [
        "You give an agent a job, the information it needs, and the rules it must follow. It runs on a schedule or whenever something happens, and works through the steps in order.",
        "It writes down everything it did. Where you want to decide, it stops and lays out the choice. Everywhere else, it carries on.",
      ],
    },
    problem: {
      title: "The work nobody has time to watch.",
      items: [
        { title: "Small decisions pile up", body: "Reorders, follow-ups, late replies, price changes. Each one is minor. Together they take a person's whole day, or they don't get done." },
        { title: "Misses surface late", body: "You learn about the missed order or the wrong charge weeks later, when it costs more to fix." },
        { title: "The owner is the alarm", body: "If you aren't checking, nobody is. The company is only as alert as you are that day." },
      ],
    },
    build: {
      title: "How we build an agent",
      find: "We pick one job worth handing over: repeated often, easy to check, expensive when it slips. You decide what the agent does alone and what comes to you first.",
      build: "We connect it to your systems and run it beside the person who does the job today. We compare its work with theirs until you trust it.",
      run: "We watch its work every month, correct it when your business changes, and hand it the next job when you want to.",
    },
    connects: {
      title: "What it connects to",
      intro: "An agent is only as useful as what it can see and do. We connect it to the tools you already run on, or to the system we build for you.",
      items: ["Orders and inventory", "CRM", "Email and text", "Calendars", "Accounting software", "Supplier and marketplace accounts", "Spreadsheets you can't give up yet"],
    },
    proof: {
      platformSlug: "etrax",
      title: "An agent we built works the night shift at etrax.",
      note: "It scans, prices and reconciles overnight. Nothing moves money until somebody approves it.",
    },
    faq: [
      { question: "Will an agent act without my approval?", answer: "If you want it to. It can run fully by itself, including moving money and making promises to customers, or stop for your approval wherever you choose. We build it to your rules." },
      { question: "What happens when it gets something wrong?", answer: "Every action is logged, so you can see what it did and what information it used. We correct the rule behind the mistake, and that work is part of running it every month." },
      { question: "Do I have to replace the software I have?", answer: "Not always. If your current tools can be connected, the agent works with them. If they can't, we tell you before we build anything." },
      { question: "Does it replace my people?", answer: "That is up to you. It can take over the checking, sorting and chasing so your people can do other work, or it can run the whole job. You decide where people stay involved." },
      AI_COST,
    ],
    related: [REL.office, REL.dispatch, REL.software],
    cta: { heading: "Which job would you hand over first?", line: "Tell us on one call. We'll tell you how we'd build it." },
  },
  {
    path: "/ai/ai-office-staff",
    name: "AI office staff",
    short: "AI that reads, files, prepares and chases the paperwork your office does by hand.",
    metaTitle: "AI Office Staff for Invoices and Paperwork | VERUS",
    metaDescription:
      "AI that reads documents, prepares invoices, keeps records current and chases what is missing. Built and run by VERUS, the operating partner for owner-run companies.",
    serviceType: "AI back-office automation",
    scenario: "office",
    h1: "AI office staff for the paperwork.",
    lead: "The invoices, forms, records and reminders still have to get done. We build AI that does the reading, typing and chasing, and leaves your office the parts you want to keep.",
    plain: {
      title: "Think of it as a careful clerk who never falls behind.",
      body: [
        "A document or a request comes in. The AI reads it, works out what it is, matches it to the right job or customer, and prepares the next step.",
        "Your office can approve each item or let it go straight through. The record is already filled in, so nobody types the same thing twice.",
      ],
    },
    problem: {
      title: "Skilled people doing copy and paste.",
      items: [
        { title: "Everything is typed twice", body: "From the email to the spreadsheet, then from the spreadsheet to the accounting software. Every copy is a chance to get it wrong." },
        { title: "Billing waits for paperwork", body: "The work was finished last week. The invoice is still waiting on a time sheet, a receipt or a signature." },
        { title: "Chasing is a job by itself", body: "Missing documents, expired insurance, unanswered emails. Someone has to remember all of it, and usually that is you." },
      ],
    },
    build: {
      title: "How we build AI office staff",
      find: "We follow your paperwork from the moment it arrives to the moment it is filed, and find where it stops and who is waiting on it.",
      build: "We set up the AI on one type of paperwork, then add the next. Your people check every item, some of them or none. You choose.",
      run: "We handle the exceptions, the new forms and the changed rules every month, so it keeps pace with the company.",
    },
    connects: {
      title: "What it connects to",
      intro: "It works where your paperwork already lives, so nobody has to learn a new place to put things.",
      items: ["Shared inboxes", "Accounting software", "Job and customer records", "Document storage", "Time sheets and work orders", "Forms and e-signatures"],
    },
    proof: {
      platformSlug: "w2d-leadflow",
      title: "The kind of system office work should run in.",
      note: "W2D LeadFlow is a system we built, not an example of AI office staff. It shows the groundwork: one record for each job, with the invoice built from it.",
    },
    faq: [
      { question: "What kind of office work can it do?", answer: "Reading and sorting incoming documents, preparing invoices, matching bills to jobs, updating records, drafting routine emails and chasing what is missing. If your office does something else by hand, tell us and we will build for it." },
      { question: "Who checks its work?", answer: "Whoever you choose, at the points you choose. It can also run without a check, and you can change that at any time." },
      { question: "Is our information kept private?", answer: "You decide what the AI can see, and we connect it to that. You can change the list at any time." },
      { question: "How is this different from a virtual assistant?", answer: "A virtual assistant is a person who handles calls, judgment and changing situations. AI office staff is software that does the work you give it, by itself or with your approval. Many companies will want both working in the same system." },
      AI_COST,
    ],
    related: [REL.agents, REL.va, REL.processes],
    cta: { heading: "Get the paperwork off your desk.", line: "One call. We'll tell you which part of it AI should take first." },
  },
  {
    path: "/ai/ai-dispatch-and-scheduling",
    name: "AI dispatch and scheduling",
    short: "AI that matches each job or shift to the right available person and tells everyone.",
    metaTitle: "AI Dispatch and Scheduling Systems | VERUS",
    metaDescription:
      "AI that assigns jobs and shifts by skill, hours and location, finds cover and confirms with everyone. Built and run by VERUS for owner-run companies.",
    serviceType: "AI dispatch and scheduling systems",
    scenario: "dispatch",
    h1: "AI dispatch that fills the schedule.",
    lead: "A job comes in or someone calls out. The AI checks who is qualified, free and close enough, makes the match and tells everyone. Your dispatcher steps in wherever you want them to.",
    plain: {
      title: "It knows your rules and checks every one of them.",
      body: [
        "A good dispatcher carries a hundred rules in their head: who is certified, who is near their hours limit, which customer wants which crew. We put those rules into the system.",
        "The AI applies them to every job and every change, day or night. When nothing fits, it does what you have told it to: ask a person, or make the closest match.",
      ],
    },
    problem: {
      title: "The schedule lives on somebody's phone.",
      items: [
        { title: "Every change is a round of calls", body: "One person calls out and somebody spends an hour texting down a list to find cover." },
        { title: "Pay and billing drift apart", body: "The shift changed, but only one of the two records did. You find out at payroll, or the customer does." },
        { title: "One person holds it together", body: "When your dispatcher is sick or on vacation, the schedule comes back to you." },
      ],
    },
    build: {
      title: "How we build AI dispatch",
      find: "We sit with whoever runs your schedule and write down the rules they actually use, including the ones nobody has said out loud.",
      build: "We build the schedule and the dispatch desk first. Then the AI assigns the work by itself or suggests matches for your dispatcher to approve, whichever you want.",
      run: "We adjust the rules as you add people, sites and customers, and keep pay and billing tied to the same record.",
    },
    connects: {
      title: "What it connects to",
      intro: "Dispatch touches everything, so the match, the hours, the pay and the bill should come from one place.",
      items: ["Job and shift schedules", "Staff skills and certifications", "Time clock and field check-in", "Text messages and calls", "Payroll", "Customer billing", "Vehicle tracking"],
    },
    proof: {
      platformSlug: "rbl-safety",
      title: "AI auto-dispatch is live at RBL Safety.",
      note: "It runs alongside officer scheduling and a dispatch desk their assistants operate.",
    },
    faq: [
      { question: "Can a dispatcher overrule it?", answer: "Yes. A person can change any assignment, and the change carries through to the schedule, the pay and the bill." },
      { question: "Does it work for shifts as well as jobs?", answer: "Yes. Guards on shifts, crews on multi-day jobs and technicians on service calls follow different rules, so we build around the way you schedule." },
      { question: "What do my people in the field need?", answer: "A phone. They see their assignments, confirm them and check in from there." },
      { question: "What if our rules are complicated?", answer: "That is the usual reason to do this. We write the rules down with the person who knows them, then test them against your real schedule before the AI assigns anything." },
      AI_COST,
    ],
    related: [REL.agents, REL.customers, REL.software],
    cta: { heading: "Get the schedule off your phone.", line: "Show us how you dispatch today. We'll tell you what we'd build first." },
  },
  {
    path: "/ai/ai-customer-assistants",
    name: "AI customer assistants",
    short: "AI that answers customers at any hour, books the work and hands over whatever you want your team to handle.",
    metaTitle: "AI Customer Assistants for Service Companies | VERUS",
    metaDescription:
      "AI that answers customer questions from your own facts, takes bookings at any hour and hands people over to your team. Built and run by VERUS.",
    serviceType: "AI customer service assistants",
    scenario: "customers",
    h1: "AI customer assistants that answer.",
    lead: "People ask about hours, availability, service areas and where their order is. The AI answers from your own information, books the work, and passes on whatever you want a person to handle, with the whole conversation attached.",
    plain: {
      title: "It knows your business because we teach it your business.",
      body: [
        "We give it your services, your service area, your calendar and your rules. It answers from those. You decide what it does when the answer isn't there: say so, take a message or bring in your team.",
        "Customers are told they are talking to an assistant, and they can ask for a person at any point.",
      ],
    },
    problem: {
      title: "Customers don't wait for office hours.",
      items: [
        { title: "Missed calls go elsewhere", body: "Someone who can't reach you calls the next company on the list." },
        { title: "The same questions, all day", body: "Are you open? Do you cover my area? When is my appointment? Your best people spend their mornings repeating themselves." },
        { title: "Messages scatter", body: "The website, the phone, text, social media. Something gets seen and never answered." },
      ],
    },
    build: {
      title: "How we build a customer assistant",
      find: "We read through the questions your customers really ask and sort them with you. You choose which ones the AI handles and which go to a person.",
      build: "We write the answers with you, connect your calendar, and test it on real questions before any customer sees it.",
      run: "We review its conversations every month, fix weak answers, and add what customers have started asking about.",
    },
    connects: {
      title: "What it connects to",
      intro: "It should see the same calendar and the same customer record your team sees.",
      items: ["Your website", "Text messages", "Phone lines", "Booking calendar", "CRM", "Order and job status", "Your team's inbox"],
    },
    proof: {
      platformSlug: "radiant-moments",
      title: "The booking system an assistant plugs into.",
      note: "Radiant Moments is a website and booking system we built, not an example of an AI assistant. It shows what has to be in place first: customers can find it, price it and request a date on their own.",
    },
    faq: [
      { question: "Will customers know it is AI?", answer: "Yes. We build it to say so, and to offer a person whenever the customer asks for one." },
      { question: "What stops it making things up?", answer: "It answers from the information you approve. When a question falls outside that, it does what you have told it to, such as taking the details for your team." },
      { question: "Can it take bookings?", answer: "Yes, when it is connected to your calendar. You decide whether it confirms a booking itself or holds the time until someone on your team agrees." },
      { question: "Does it work on the phone as well as the website?", answer: "It can. We usually start where most of your questions already arrive, get that right, then add the next channel." },
      AI_COST,
    ],
    related: [REL.dispatch, REL.ads, REL.va],
    cta: { heading: "Answer every customer who reaches out.", line: "One call. Tell us what customers ask you most." },
  },
  {
    path: "/services/advertising",
    name: "Advertising",
    short: "We run the ads, and every lead lands in the system where someone follows it up.",
    metaTitle: "Advertising Management for Owner-Run Companies | VERUS",
    metaDescription:
      "VERUS runs your ads end to end: the campaigns, the landing pages, the lead follow-up and the reporting on which ads became customers.",
    serviceType: "Advertising management",
    scenario: "advertising",
    h1: "We run the ads and answer for the leads.",
    lead: "We plan the campaigns, write them, run them and adjust them. Every lead goes into the system your company already works in, so you can see which ads turned into customers.",
    plain: {
      title: "Advertising that is joined to the rest of the company.",
      body: [
        "An ad is only the first step. Someone clicks, lands on a page, asks a question, gets an answer and books. If any step is missing, the money is wasted.",
        "We run all of it as one line of work: the ad, the page, the lead, the follow-up and the report.",
      ],
    },
    problem: {
      title: "Paying for clicks nobody follows up.",
      items: [
        { title: "Leads go cold", body: "The form is filled in on Friday night and somebody calls back on Tuesday." },
        { title: "Reports count the wrong thing", body: "You get charts of clicks and views. You still can't say which ad brought in which customer." },
        { title: "The agency and the office never talk", body: "One side says the leads are good. The other says they are junk. No shared record settles it." },
      ],
    },
    build: {
      title: "How we run advertising",
      find: "We look at where your good customers come from now, what you want more of, and whether your company can handle the calls if the ads work.",
      build: "We set up the campaigns, the landing pages and the lead capture, and connect them to the system your people use every day.",
      run: "We manage the campaigns every month: move the budget, rewrite what isn't working, and report on what became customers.",
    },
    connects: {
      title: "What it connects to",
      intro: "The ads are the front door. These are the rooms behind it.",
      items: ["Landing pages", "Lead capture forms", "Call tracking", "CRM", "Booking calendar", "Customer follow-up", "Monthly reporting"],
    },
    proof: {
      platformSlug: "radiant-moments",
      title: "Paid advertising pointed at a system that can take the booking.",
      note: "For Radiant Moments we built the brand, the website, the booking funnel and the CRM, and set up paid advertising pointed at all of it.",
    },
    faq: [
      { question: "Do I need a build first?", answer: "No. Marketing can start at any time: before, during or after a build. If leads have nowhere to land, we'll tell you, because that is worth fixing first." },
      { question: "Which platforms do you advertise on?", answer: "Any you want. We look at who buys from you and how they find you, tell you where we would start, and you choose." },
      { question: "Do you guarantee a number of leads?", answer: "No. Nobody can promise that honestly. We report on what the ads produced, including when they underperform, and change course on that." },
      { question: "Can you work with my existing website?", answer: "Yes. We can build on it, fix it or replace it. We'll show you what it needs to capture a lead, and you choose." },
      { question: "What does it cost?", answer: "We scope it on the call, around the channels you need and how much work they take. You get it in writing before we start." },
    ],
    related: [REL.adAutomation, REL.seo, REL.social, REL.customers],
    cta: { heading: "Know which ads bring in work.", line: "One call. Tell us what you run today and what you can't see." },
  },
  {
    path: "/services/social-media",
    name: "Social media",
    short: "We run the accounts, from the photo on the job to the reply in the comments.",
    metaTitle: "Social Media Management, Done for You | VERUS",
    metaDescription:
      "VERUS runs your social media accounts: the content, the schedule, the comments and messages, and the handoff of every lead into your system.",
    serviceType: "Social media management",
    scenario: "social",
    h1: "We run your social media accounts.",
    lead: "Your company does work worth showing. We turn it into posts, keep the accounts active, answer the people who respond, and pass real inquiries to your team.",
    plain: {
      title: "You do the work. We show it.",
      body: [
        "Your people send photos and a line about the job. We write the posts, schedule them and publish them in your company's voice.",
        "When someone comments or sends a message, we reply. When it is a possible customer, it goes into your system like any other lead.",
      ],
    },
    problem: {
      title: "The last post was eight months ago.",
      items: [
        { title: "Nobody owns it", body: "It is always the thing somebody will do when it gets quiet. It never gets quiet." },
        { title: "Customers check", body: "Before they call, people look you up. A silent page makes a busy company look closed." },
        { title: "Messages sit unread", body: "Somebody asked for a quote in a direct message. Nobody saw it for two weeks." },
      ],
    },
    build: {
      title: "How we run social media",
      find: "We look at your accounts, your customers and the work you want more of, and tell you which channels we would keep up. You choose.",
      build: "We set up the accounts properly, agree on the voice, and create a simple way for your crew to send photos from the job.",
      run: "We post, reply and report every month, and shift toward what people respond to.",
    },
    connects: {
      title: "What it connects to",
      intro: "An inquiry on social media should be treated the same as one by phone.",
      items: ["Your social accounts", "Google Business Profile", "Job photos from the field", "CRM", "Your website", "Advertising campaigns"],
    },
    faq: [
      { question: "Do I need a build first?", answer: "No. Marketing can start at any time: before, during or after a build." },
      { question: "Who approves the posts?", answer: "You do, for as long as you want to. Most owners approve everything at the start, then only the posts that mention a customer or an offer." },
      { question: "Which accounts do you run?", answer: "Any you want. We would start with the ones your customers actually use, because two accounts kept up well do more for you than six that go quiet." },
      { question: "What do you need from us?", answer: "Photos and a sentence about the job. We'll set up an easy way to send them, and the rest is on us." },
      { question: "How does this fit with SEO?", answer: "They support each other. An active profile and recent reviews help people choose you once they have found you. We run both as one line of business." },
    ],
    related: [REL.socialAutomation, REL.seo, REL.ads, REL.va],
    cta: { heading: "Let people see the work you do.", line: "One call. We'll look at your accounts and tell you what we'd change." },
  },
  {
    path: "/services/seo",
    name: "SEO",
    short: "We get the business found when people search for what you do, where you do it.",
    metaTitle: "SEO and Local Search, Managed Monthly | VERUS",
    metaDescription:
      "VERUS gets owner-run companies found in search: service pages, local listings, reviews and reporting on which searches bring in calls.",
    serviceType: "Search engine optimization",
    scenario: "seo",
    h1: "SEO that gets your business found.",
    lead: "People search for what you do, in the places you do it. We build the pages, listings and reviews that put your company in front of them, and keep that work going every month.",
    plain: {
      title: "Search engines recommend companies they understand.",
      body: [
        "If your website never says what you do, where you do it or who you do it for, nothing can recommend you. We fix that first.",
        "Then we keep going: a page for each service and area, a correct business listing, a steady flow of honest reviews, and a site that loads quickly on a phone.",
      ],
    },
    problem: {
      title: "Good companies that nobody can find.",
      items: [
        { title: "Only your name finds you", body: "People who already know you can find the website. Everyone searching for the service finds someone else." },
        { title: "The listing is wrong", body: "Old hours, an old address, no photos, and questions nobody has answered." },
        { title: "Referrals are the only source", body: "Word of mouth is good until it slows down, and then there is nothing behind it." },
      ],
    },
    build: {
      title: "How we run SEO",
      find: "We check what people search for in your trade and area, where you show up now, and which searches are worth winning.",
      build: "We fix the site and the listings, then write the service and area pages that answer those searches.",
      run: "We add pages, keep listings and reviews current, and report every month on the searches and pages that brought in calls.",
    },
    connects: {
      title: "What it connects to",
      intro: "Being found only helps if the next step works.",
      items: ["Your website", "Google Business Profile", "Reviews", "Local directories", "Lead capture forms", "CRM", "Monthly reporting"],
    },
    faq: [
      { question: "How long does it take?", answer: "Corrections to listings and broken pages can show up quickly. Ranking for competitive searches takes months of steady work. We'll tell you which is which for your area." },
      { question: "Do you guarantee first place?", answer: "No. Nobody controls the rankings, and you should be careful with anyone who says they do. We report on where you stand and what changed." },
      { question: "Do I need a build first?", answer: "No. Marketing can start at any time: before, during or after a build. If the website itself is what holds you back, we'll say so." },
      { question: "What about AI search?", answer: "The same groundwork applies. Assistants that answer questions look for clear pages, correct listings and real reviews, so we write pages that state plainly what you do and where." },
      { question: "Should I run ads or SEO?", answer: "Ads can bring calls sooner and stop when you stop paying. SEO is slower and builds up. Which one comes first depends on how soon you need the work." },
    ],
    related: [REL.social, REL.ads, REL.customers],
    cta: { heading: "Be there when they search.", line: "One call. We'll tell you what people find when they look for you today." },
  },
  {
    path: "/services/virtual-assistants",
    name: "Virtual assistants",
    short: "Hired, trained on the system we built, and placed in your company.",
    metaTitle: "Virtual Assistants Trained on Your System | VERUS",
    metaDescription:
      "VERUS finds, screens and trains virtual assistants on the system we built for you, then places them in your company. You manage their day to day.",
    serviceType: "Virtual assistant staffing and training",
    scenario: "assistants",
    h1: "Virtual assistants trained on your system.",
    lead: "We hire the person, train them on the system and processes we built for you, and place them in the role. They start out knowing how your company works.",
    plain: {
      title: "The training is already written.",
      body: [
        "Most new assistants struggle because nobody can explain the job. During the build we document your systems and processes, and that becomes the training.",
        "So the handoff takes days rather than weeks, and it works the same way for the next person.",
      ],
    },
    problem: {
      title: "Hiring help that creates more work.",
      items: [
        { title: "You become the trainer", body: "You hired someone to save time, and now you spend the day answering their questions." },
        { title: "Every hire starts from zero", body: "When somebody leaves, what they knew goes with them, and you begin again." },
        { title: "Tasks sit outside the system", body: "Work happens in private inboxes and personal notes, where nobody else can see it." },
      ],
    },
    build: {
      title: "How we place an assistant",
      find: "We work out which role would take the most off your plate, and check that the systems and processes behind it are ready.",
      build: "We find and screen the candidates, then train the one who fits on your system and your documented processes.",
      run: "The assistant moves to your day-to-day management. We stay on running the system they work in and keeping its processes current.",
    },
    connects: {
      title: "What they work in",
      intro: "They sign in to the same system as the rest of your team. Nothing is kept on the side.",
      items: ["Dispatch desk", "Scheduling", "Customer calls and messages", "CRM", "Invoicing and bookkeeping", "Documented processes"],
    },
    proof: {
      platformSlug: "rbl-safety",
      title: "Assistants run the dispatch desk at RBL Safety.",
      note: "We built the system, documented dispatch, scheduling and payroll, then sourced and trained the assistants who run it day to day.",
    },
    faq: [
      { question: "Can I hire an assistant without a build?", answer: "No. Virtual assistants follow a completed build, because the documented systems and processes are what they are trained on. There has to be something to place them into." },
      { question: "Who manages the assistant?", answer: "You do, day to day. VERUS finds, screens and trains them, then hands them over. We train them on the system, and you provide the knowledge of your trade." },
      { question: "Is there a minimum commitment?", answer: `Yes, ${VA_MINIMUM_HOURS_PER_WEEK} hours per week.` },
      { question: "What happens if an assistant leaves?", answer: "The processes stay written down in your system, so the next person is trained the same way, in days rather than weeks." },
      { question: "How is this different from AI office staff?", answer: "An assistant is a person: they take calls, use judgment and deal with the unusual. AI is software that does the work you give it, by itself or with your approval. They work well in the same system." },
    ],
    related: [REL.office, REL.processes, REL.social],
    cta: { heading: "Put a trained person in the seat.", line: "One call. We'll tell you whether your company is ready for one." },
  },
  // Stage 44 — the seven AI use cases. `steps` is what the AI does, in order.
  {
    path: "/ai/ai-office-assistant",
    name: "AI office assistant",
    short: "Answers your people, finds the file, drafts the email and chases what is missing.",
    metaTitle: "AI Office Assistant for Owner-Run Companies | VERUS",
    metaDescription:
      "An AI office assistant that answers staff questions, finds files, drafts emails and chases missing paperwork. Built and run by VERUS, your operating partner.",
    serviceType: "AI office assistant design, development and operation",
    scenario: "officeAssistant",
    h1: "An AI office assistant your whole team can ask.",
    lead: "Where is the signed contract? Did the permit come back? What do we tell this customer? Your people ask the assistant, and it finds the answer, drafts the reply or goes after the missing piece.",
    plain: {
      title: "The person in the office who knows where everything is.",
      body: [
        "Most offices have one person everybody asks. This gives your team a second one, available to all of them at the same time.",
        "Your people write to it the way they would write to a colleague. It looks in your files and records, answers with the source attached, and prepares whatever comes next, then sends it or holds it for someone to check, as you prefer.",
      ],
    },
    problem: {
      title: "The office runs on interruptions.",
      items: [
        { title: "Everyone asks the same person", body: "Your office manager answers questions all day and starts their own work at four o'clock." },
        { title: "Files are somewhere", body: "In an email, on a shared drive, on a laptop that went home. Ten minutes of looking, several times a day." },
        { title: "Nobody chases", body: "The form went out two weeks ago. It never came back, and nobody noticed until the job was held up." },
      ],
    },
    steps: {
      title: "What the assistant does",
      items: [
        { title: "Takes the question", body: "Someone on your team writes to it by text, by email or inside your system." },
        { title: "Finds the answer", body: "It looks through the files, records and processes you have given it access to." },
        { title: "Shows where it came from", body: "The answer arrives with the document or record attached, so it can be checked." },
        { title: "Drafts what comes next", body: "A reply, a letter, a form or a summary. It can send it, or leave it for a person to read first." },
        { title: "Chases what is missing", body: "It asks for the signature, certificate or receipt, and asks again until it arrives." },
      ],
    },
    build: {
      title: "How we build an office assistant",
      find: "We collect the questions your office answers in a normal week, and find which files and processes hold the answers.",
      build: "We put those files and processes in order, connect the assistant to them, and start it with a few of your people.",
      run: "We review the questions it couldn't answer every month, fill the gaps, and add new tasks as your team comes to rely on it.",
    },
    connects: {
      title: "What it connects to",
      intro: "It can see whatever your office sees. You choose what to connect.",
      items: ["Email", "Text messages", "Shared files and folders", "Calendars", "Job and customer records", "Your documented processes", "Your company's own system"],
    },
    proof: {
      platformSlug: "etrax",
      title: "An agent we built prepares the morning at etrax.",
      note: "etrax runs an overnight AI agent, not an office assistant. It shows the same working habit: the preparation is done, it is written down, and a person makes the decisions.",
    },
    faq: [
      { question: "How is this different from AI office staff?", answer: "AI office staff works through a stream of paperwork, such as bills and forms, with nobody asking. The office assistant works with your people: they ask, and it answers, drafts and follows up. Both can run in the same system." },
      { question: "Can everyone see everything?", answer: "That is your decision. Payroll, contracts and personnel files can be kept to the people you name." },
      { question: "What if our files are a mess?", answer: "Most are. Putting them in order is part of the build, because an assistant can only find what is filed somewhere sensible." },
      { question: "Will it send emails by itself?", answer: "If you want it to. It can send everything by itself, or hold the kinds you name for a person to read first." },
      { question: "What if it doesn't know the answer?", answer: "It does what you have told it to: say so, or pass the question to the person who would know. We then add the answer, so it is there the next time." },
      AI_COST,
    ],
    related: [REL.office, REL.reminders],
    cta: { heading: "Give your office manager their day back.", line: "One call. Tell us what people ask them most." },
  },
  {
    path: "/ai/ai-appointment-setter",
    name: "AI appointment setter",
    short: "Turns calls, forms and messages into appointments on your calendar.",
    metaTitle: "AI Appointment Setter for Service Companies | VERUS",
    metaDescription:
      "An AI appointment setter that replies to inquiries, asks the right questions and books the visit on your calendar. Built and run by VERUS.",
    serviceType: "AI appointment setting",
    scenario: "appointments",
    h1: "An AI appointment setter that fills the calendar.",
    lead: "Someone asks about your service. The AI replies, asks what you would ask, offers times that are really open and puts the appointment on the calendar with the details attached.",
    plain: {
      title: "An inquiry is worth nothing until it has a time and a date.",
      body: [
        "Plenty of companies get enough inquiries. They lose them in the back and forth: a missed call, a voicemail, a reply that arrives a day later.",
        "The appointment setter has that conversation when the person is ready to have it. It knows which jobs you take, how long each visit needs and who can go.",
      ],
    },
    problem: {
      title: "Good inquiries die in phone tag.",
      items: [
        { title: "You call back too late", body: "You were on a job. By the time you return the call, they have booked someone else." },
        { title: "The wrong visits get booked", body: "You drive an hour to a job you don't do, for someone who was never going to buy." },
        { title: "The calendar has holes", body: "Tuesday is packed, Wednesday is empty, and nobody had time to move anyone." },
      ],
    },
    steps: {
      title: "What the appointment setter does",
      items: [
        { title: "Replies to the inquiry", body: "From a call, a form, a text or an email, including in the evening and on weekends." },
        { title: "Asks your questions", body: "What they need, where they are and when they need it. The same things you would ask." },
        { title: "Checks the fit", body: "It compares the answers with the work you take, your service area and your rules." },
        { title: "Offers real times", body: "It reads the live calendar and allows for travel and the length of the visit." },
        { title: "Books it and tells everyone", body: "The customer gets a confirmation. Your team gets the appointment with the whole conversation attached." },
      ],
    },
    build: {
      title: "How we build an appointment setter",
      find: "We look at where inquiries arrive, how many become appointments, and what your best person asks before booking one.",
      build: "We turn those questions into rules, connect your calendar and let the AI book by itself or propose times for your team to approve. You choose.",
      run: "We read the conversations every month, adjust the questions, and change the rules when your services or your area change.",
    },
    connects: {
      title: "What it connects to",
      intro: "It has to book on the calendar your people actually use, or you end up with two.",
      items: ["Phone lines", "Text messages", "Email", "Website forms", "Your calendar", "CRM", "Your company's own system"],
    },
    proof: {
      platformSlug: "radiant-moments",
      title: "The booking side, already built for a service business.",
      note: "Radiant Moments is a website, booking funnel and CRM we built, not an example of an AI appointment setter. It shows the system one would book into.",
    },
    faq: [
      { question: "Does it make calls or only answer them?", answer: "Both. It can answer, call and text, including outbound calls to people who have never heard from you. It is built to your rules and to the laws that apply to your business." },
      { question: "Can it turn down work we don't want?", answer: "Yes. You tell us which jobs you don't take and what to say. It can decline politely or pass the person to someone on your team." },
      { question: "What if two people want the same time?", answer: "It books from the live calendar, so a time that has been taken is no longer offered." },
      { question: "Can a customer ask for a person?", answer: "Yes, at any point. The conversation goes to your team with everything said so far, so the customer doesn't start again." },
      { question: "Do we need a new calendar?", answer: "Usually not. If the one you use can be connected, we use it. If it can't, we tell you before we build anything." },
      AI_COST,
    ],
    related: [REL.followUp, REL.reminders],
    cta: { heading: "Turn inquiries into appointments.", line: "One call. Tell us how people reach you and where they get lost." },
  },
  {
    path: "/ai/ai-medical-scheduling",
    name: "AI medical scheduling",
    short: "Books and moves appointments for medical, dental and other practices.",
    metaTitle: "AI Medical Scheduling for Doctors and Dentists | VERUS",
    metaDescription:
      "AI appointment booking and rescheduling for doctors, physicians, dental and other practices. Designed, built and run by VERUS around how your front desk works.",
    serviceType: "AI appointment scheduling for medical and dental practices",
    scenario: "medical",
    h1: "AI scheduling for medical and dental practices.",
    lead: "Patients call to book, move or cancel while your front desk is checking someone in. The AI handles those requests by your scheduling rules and leaves the desk free for the patient standing there.",
    plain: {
      title: "It does the scheduling. Your staff does the care.",
      body: [
        "It is built for doctors, physicians, dentists and other practices that run on appointments. It learns your visit types, how long each one takes, which provider sees whom and what has to happen before the visit.",
        "It books, moves and cancels by your rules. Your practice decides how questions about symptoms, treatment or urgency are handled, and which ones go to your staff.",
      ],
    },
    problem: {
      title: "The front desk can't do two things at once.",
      items: [
        { title: "The phone rings through check-in", body: "Somebody is waiting at the counter and somebody is waiting on hold. One of them gives up." },
        { title: "Cancelled times stay empty", body: "A patient cancels in the morning, and nobody has a spare hour to work down the waiting list." },
        { title: "The rules live in one head", body: "New patients need longer, some visits need a certain room, and only one person at the desk knows all of it." },
      ],
    },
    steps: {
      title: "What the AI does at your front desk",
      items: [
        { title: "Takes the request", body: "A patient calls, texts or uses your website to book, move or cancel a visit." },
        { title: "Works out the visit type", body: "New or returning, which provider, and how long the visit needs to be." },
        { title: "Offers times that follow your rules", body: "It allows for provider hours, rooms, visit length and the gaps you want kept." },
        { title: "Confirms in writing", body: "The patient gets the date, the time, the address and what to bring." },
        { title: "Fills what opens up", body: "When a visit is cancelled, it offers the time to patients who asked to come in sooner." },
        { title: "Hands the rest to your staff", body: "Your practice decides what goes to a person, such as clinical questions and urgent calls, and it goes there straight away." },
      ],
    },
    build: {
      title: "How we build it for a practice",
      find: "We sit with your front desk, learn how visits really get booked, and write down every rule, including the unwritten ones.",
      build: "We connect it to your schedule and start with one kind of request, such as moving a visit. Your staff can approve each change, or let it run by itself.",
      run: "We review it with your practice every month, and update it when providers, hours or visit types change.",
    },
    connects: {
      title: "What it connects to",
      intro: "We check what your practice software allows before we promise a connection.",
      items: ["Phone lines", "Text messages", "Email", "Your website", "Provider calendars", "Practice management software", "The waiting list"],
    },
    faq: [
      { question: "How is patient privacy handled?", answer: "Patient privacy requirements are scoped and built in for each practice." },
      { question: "Will it work with our practice software?", answer: "That depends on what the software allows. We check it during the first step and tell you plainly what can be connected and what can't." },
      { question: "What happens if a patient describes an emergency?", answer: "It follows the instructions your practice sets, such as telling the caller to dial 911 and alerting your staff." },
      { question: "Does it replace the front desk?", answer: "That is up to you. It can take the routine booking, or every scheduling request your practice gets. Your practice decides what the staff keeps." },
      { question: "Can patients still talk to a person?", answer: "Yes. They can ask for one at any point, and during office hours the call goes to your desk." },
      AI_COST,
    ],
    related: [REL.reminders, REL.setter],
    cta: { heading: "Give your front desk room to look up.", line: "One call. Walk us through how a visit gets booked today." },
  },
  {
    path: "/ai/ai-reminders-and-notifications",
    name: "AI reminders and notifications",
    short: "Reminds, confirms, follows up on no-shows and gets them rebooked.",
    metaTitle: "AI Reminders, Confirmations and Rebooking | VERUS",
    metaDescription:
      "Automatic appointment reminders, confirmations, no-show follow-up and rebooking that update your schedule. Built and run by VERUS for owner-run companies.",
    serviceType: "Automated reminders and notifications",
    scenario: "reminders",
    h1: "Reminders that get an answer and act on it.",
    lead: "A reminder goes out. The customer confirms, asks to move it or says nothing. The AI handles all three, updates the schedule and lets your team know what changed.",
    plain: {
      title: "Most reminder tools stop at sending.",
      body: [
        "They send the message, and then somebody in your office reads the replies, moves the appointments and calls the people who never answered.",
        "Here the reply is part of the job. A yes confirms the visit. A no opens the time and starts a rebooking. Silence gets whatever you choose: a second message, a call, or a note to your team.",
      ],
    },
    problem: {
      title: "You find out when nobody shows up.",
      items: [
        { title: "No-shows cost the whole slot", body: "The time was held, the person was ready and the chair or the driveway is empty." },
        { title: "Replies go nowhere", body: "The customer texted back to say they couldn't make it. Nobody reads that number." },
        { title: "Missed visits are never rebooked", body: "Everyone means to call them. By Friday there is a list, and by next week the list is lost." },
      ],
    },
    steps: {
      title: "What the AI does, start to finish",
      items: [
        { title: "Sends the reminder", body: "By text, email or phone, at the times you choose and in your company's words." },
        { title: "Reads the reply", body: "Including the ones that aren't a plain yes or no, such as \"running late\" or \"can we do Thursday?\"" },
        { title: "Updates the schedule", body: "Confirmed, moved or cancelled, on the calendar your team already looks at." },
        { title: "Follows up on no-shows", body: "It sends a polite message after a missed appointment and offers new times." },
        { title: "Rebooks and reports", body: "The new time goes on the calendar, and your team sees who confirmed, who moved and who needs a call." },
      ],
    },
    build: {
      title: "How we build reminders",
      find: "We look at what you send today, who replies and what happens to the replies, and where missed appointments go.",
      build: "We write the messages with you, connect them to the live schedule, and test on a small group before everyone gets them.",
      run: "We watch the replies every month, adjust the timing and wording, and add new notices as you need them.",
    },
    connects: {
      title: "What it connects to",
      intro: "A reminder is only useful if the schedule hears the answer.",
      items: ["Text messages", "Email", "Phone lines", "Your calendar", "Customer records", "Invoices and due dates", "Your company's own system"],
    },
    faq: [
      { question: "Is it only for appointments?", answer: "No. The same approach works for deliveries, crew arrivals, documents about to expire, unpaid invoices and renewals. Appointments are the usual place to start." },
      { question: "Won't people find it annoying?", answer: "They will if you send too many. You decide how many go out, when, and what makes them stop." },
      { question: "Can people opt out?", answer: "Yes, we can build that in. Who gets messages, and how they stop them, is built to your rules and to the laws that apply to your business." },
      { question: "What happens when someone doesn't reply?", answer: "You choose. It can try a second time another way, then put the name on a short list for a person to call." },
      { question: "We already have reminders in our software. Why change?", answer: "You may not need to. If they work and somebody handles the replies, keep them. If the replies pile up unread, that is the part we fix." },
      AI_COST,
    ],
    related: [REL.setter, REL.medical],
    cta: { heading: "Know who is coming before the day starts.", line: "One call. Tell us what happens today when someone doesn't show." },
  },
  {
    path: "/ai/ai-lead-follow-up",
    name: "AI lead follow-up",
    short: "Answers every lead and keeps following up until it books or closes.",
    metaTitle: "AI Lead Follow-Up for Owner-Run Companies | VERUS",
    metaDescription:
      "AI that answers every new lead, follows up until it books or closes, and shows you where each one stands. Built and run by VERUS, your operating partner.",
    serviceType: "AI lead follow-up",
    scenario: "followUp",
    h1: "AI lead follow\u2011up that doesn't forget anyone.",
    lead: "Every lead gets an answer. The ones who don't reply get a second message, and a third, spaced the way you choose. It keeps going until the lead books, says no or reaches the point where you want it to stop.",
    plain: {
      title: "Following up is simple. Doing it every time is not.",
      body: [
        "Everyone knows they should call back twice more. Then the day gets busy, and the lead from last Tuesday is gone.",
        "The AI keeps the list and works it daily. It remembers what each person asked, picks up where the conversation stopped, and writes to them about that, not with a form letter.",
      ],
    },
    problem: {
      title: "You paid for the lead and then lost it.",
      items: [
        { title: "One try, then nothing", body: "Someone called once, left a voicemail and moved on to the next name." },
        { title: "Quotes go out and go quiet", body: "The estimate was sent two weeks ago. Nobody has asked whether they had a question about it." },
        { title: "Nobody knows where things stand", body: "Leads sit in inboxes, phones and notebooks. Ask how many are open and you get a guess." },
      ],
    },
    steps: {
      title: "What the AI does with every lead",
      items: [
        { title: "Answers", body: "A new lead gets a reply that deals with what they asked, at any hour." },
        { title: "Finds out what they need", body: "It asks a few questions and records the answers on the lead." },
        { title: "Moves it forward", body: "It books a call or a visit, or passes a ready buyer to your salesperson." },
        { title: "Comes back to the quiet ones", body: "It follows up on unanswered messages and open quotes, on the schedule you set." },
        { title: "Closes the loop", body: "Every lead ends as booked, won, lost or not a fit, with the reason written down." },
      ],
    },
    build: {
      title: "How we build lead follow-up",
      find: "We trace your recent leads from first contact to the end, and find the point where they stop getting an answer.",
      build: "We bring every source into one list, write the follow-up with you, and let it run by itself or with your salesperson reading each message first. You choose.",
      run: "We go through the lost leads with you every month, and change the questions, the timing or the handoff to fix what we find.",
    },
    connects: {
      title: "What it connects to",
      intro: "Every place a lead can arrive should end in the same list.",
      items: ["Website forms", "Phone lines", "Text messages", "Email", "Ad and social media leads", "CRM", "Your calendar"],
    },
    proof: {
      platformSlug: "w2d-leadflow",
      title: "One list, from the lead to the invoice.",
      note: "W2D LeadFlow is a command center we built, not an example of AI lead follow-up. It shows where follow-up should live: in the same system as the job it turns into.",
    },
    faq: [
      { question: "Will it pester people?", answer: "That is in your hands. You set how many times it follows up, how far apart and when it stops. It is built to your rules and to the laws that apply to your business." },
      { question: "When does my salesperson step in?", answer: "Whenever you want them to: at the first reply, when the lead is ready to buy, or not at all. They get the full history first." },
      { question: "Can it work through our old leads?", answer: "Yes. You decide who is contacted and what is said. It is built to your rules and to the laws that apply to your business." },
      { question: "How is this different from an appointment setter?", answer: "The appointment setter handles one conversation and books it. Lead follow-up stays with every lead for as long as it is open, including after the quote. Many companies start with one and add the other." },
      { question: "Do you guarantee more sales?", answer: "No. We can make sure every lead is answered and followed up, and show you where each one ended. Whether they buy depends on your price, your work and the customer." },
      AI_COST,
    ],
    related: [REL.setter, REL.adAutomation],
    cta: { heading: "Find out where your leads go.", line: "One call. Bring the last ten, and we'll talk through what happened to them." },
  },
  {
    path: "/ai/ai-advertising-automation",
    name: "AI advertising automation",
    short: "Builds, launches, watches and adjusts your ads inside the limits you set.",
    metaTitle: "AI Advertising Automation, Run for You | VERUS",
    metaDescription:
      "AI that builds, launches, watches and adjusts your ads inside the budget and rules you set. Designed, built and run by VERUS for owner-run companies.",
    serviceType: "AI advertising automation",
    scenario: "adAutomation",
    h1: "AI that watches your ads all day.",
    lead: "It prepares the ads, launches them, checks how they are doing, pauses the weak ones and puts the next version live. You set the budget and the rules, and you decide what waits for your approval.",
    plain: {
      title: "Ads need attention more often than people can give it.",
      body: [
        "It is easy to leave an ad account alone for a week, or a month. An ad that stopped working on Monday keeps spending until somebody notices.",
        "The AI checks through the day and acts on your rules. Our people plan the strategy with you, read the results and answer to you for them.",
      ],
    },
    problem: {
      title: "Money goes out while nobody is looking.",
      items: [
        { title: "Weak ads keep running", body: "Nobody has checked the account since last week, and the worst ad is taking the most budget." },
        { title: "New ads take too long", body: "Everyone agrees the ad is tired. The replacement is three meetings away." },
        { title: "Clicks are counted, customers aren't", body: "The ad account says it went well. The phone says otherwise." },
      ],
    },
    steps: {
      title: "What the AI does with your ads",
      items: [
        { title: "Builds the ads", body: "It drafts several versions from your services, your photos and what your customers ask for." },
        { title: "Launches them your way", body: "New ads go live by themselves or wait for your yes. You choose, and you can change it at any time." },
        { title: "Watches the results", body: "It looks past clicks to the calls, forms and bookings each ad brought in." },
        { title: "Adjusts inside your limits", body: "It pauses weak ads and moves budget to better ones, within the total you set." },
        { title: "Replaces and reports", body: "It prepares the next version, then writes down what changed and why." },
      ],
    },
    build: {
      title: "How we build it",
      find: "We review your account, your past ads and which customers you want more of, and agree what counts as a good result.",
      build: "We connect the ad accounts to your lead records, set the budget and any approvals you want, and start with one campaign.",
      run: "We manage it every month: new ideas, new offers, changes of direction, and a plain report on what became work.",
    },
    connects: {
      title: "What it connects to",
      intro: "It can only judge an ad if it can see what happened after the click.",
      items: ["Your ad accounts", "Landing pages", "Call tracking", "Text and email replies", "CRM", "Booking calendar", "Your company's own system"],
    },
    proof: {
      platformSlug: "radiant-moments",
      title: "Advertising connected to the booking.",
      note: "For Radiant Moments we built the website, booking funnel and CRM, and pointed paid advertising at them. It is not an example of AI advertising automation. It shows the connection that automation depends on.",
    },
    faq: [
      { question: "Can it overspend?", answer: "It works to the budget you set. You decide whether it can raise that budget by itself, and how far, or asks you first." },
      { question: "Does a person still look at the ads?", answer: "As much as you want. Our people set the direction with you and review the work. You can approve every ad, some of them or none." },
      { question: "Which ad platforms does it work with?", answer: "The ones your customers use, where the platform allows this kind of connection. We confirm that before we build." },
      { question: "How is this different from your advertising service?", answer: "Advertising is the whole job, run by us. This is the automation inside it. You can have us run everything, or add the automation to ads you already run." },
      { question: "Do you promise a result?", answer: "No. Some ads won't work, and nobody can tell you in advance which ones. The aim is to catch them sooner and replace them faster." },
      AI_COST,
    ],
    related: [REL.ads, REL.followUp],
    cta: { heading: "Put someone on watch over your ads.", line: "One call. Tell us what you run today and how often anyone checks it." },
  },
  {
    path: "/ai/ai-social-media-automation",
    name: "AI social media automation",
    short: "Plans, writes, schedules and answers, with your approval where you want it.",
    metaTitle: "AI Social Media Automation, Run for You | VERUS",
    metaDescription:
      "AI that plans, writes and schedules your posts and answers comments and messages in your company's voice. Built and run by VERUS for owner-run companies.",
    serviceType: "AI social media automation",
    scenario: "socialAutomation",
    h1: "AI that keeps your social media going.",
    lead: "It plans the month, writes the posts from your real work, schedules them and answers the people who respond. You approve as much or as little as you like.",
    plain: {
      title: "The hard part was never the first post.",
      body: [
        "It is the fortieth. Posting falls apart because it depends on somebody having a spare hour and an idea in the same week.",
        "The AI works from what your company already produces: job photos, questions customers ask, seasonal work, new services. It writes in your voice, from examples you choose.",
      ],
    },
    problem: {
      title: "It starts well and stops by March.",
      items: [
        { title: "It depends on a spare hour", body: "Posting is the first thing dropped when work picks up, which is when you have the most to show." },
        { title: "The photos stay on the phones", body: "Your crew has hundreds of pictures of good work. None of them have been seen by a customer." },
        { title: "Comments wait for days", body: "Someone asked if you work in their town. The answer came a week later, or never." },
      ],
    },
    steps: {
      title: "What the AI does with your accounts",
      items: [
        { title: "Plans the month", body: "A calendar built from your jobs, your season and the services you want to sell." },
        { title: "Writes the posts", body: "It pairs your real photos with captions in your company's voice." },
        { title: "Gets your approval, if you want it", body: "Approve, change or drop posts from your phone, or let them go out without you." },
        { title: "Publishes on schedule", body: "Each post goes out on the right account on the right day, busy week or not." },
        { title: "Answers and passes on leads", body: "It replies to comments and messages, and sends real inquiries to your team." },
      ],
    },
    build: {
      title: "How we build it",
      find: "We read your past posts and customer questions, and you tell us your voice, your subjects and anything you want left out.",
      build: "We connect the accounts, make it easy for your crew to send photos, and set how much you want to approve, from every post to none.",
      run: "We plan the next month with you, look at what people responded to, and adjust the voice and the subjects.",
    },
    connects: {
      title: "What it connects to",
      intro: "The photos come in from the field, and the inquiries go back to your office.",
      items: ["Your social accounts", "Job photos from the field", "Comments and messages", "Text and email approvals", "Your calendar", "CRM", "Your company's own system"],
    },
    faq: [
      { question: "Will it sound like a machine?", answer: "It shouldn't, and that is what the first month is for. It writes from your own jobs and from examples you like, and you correct it until it sounds like your company." },
      { question: "Will it invent things about our work?", answer: "It is set up to write from the photos and facts you send. If something is missing, it can ask you. You can check every post or let them go out by themselves." },
      { question: "Does it make up pictures?", answer: "If you want it to. We would start with real photos of your work, because customers want to see what you actually did. It can also create images." },
      { question: "What about angry comments?", answer: "You choose. It can answer them itself, draft a reply for you to check, or pass them straight to a person." },
      { question: "How is this different from your social media service?", answer: "With the service, we run your accounts for you. This is the automation behind it, and it can also support someone on your own staff who runs them now." },
      AI_COST,
    ],
    related: [REL.social, REL.adAutomation],
    cta: { heading: "Keep posting when you get busy.", line: "One call. Show us your accounts, and we'll tell you what we'd set up first." },
  },
];

export const AI_PAGES = SERVICE_PAGES.filter((p) => p.path.startsWith("/ai/"));

const isUseCase = (p: ServicePage) => (AI_USE_CASE_ROUTES as readonly string[]).includes(p.path);
/** The seven specific jobs (Stage 44). */
export const AI_USE_CASE_PAGES = AI_PAGES.filter(isUseCase);
/** The four broad kinds of AI (Stage 42). */
export const AI_KIND_PAGES = AI_PAGES.filter((p) => !isUseCase(p));

/** The page at a path; throws on a path that has no content, so a route can't go live empty. */
export function getServicePage(path: ServicePagePath): ServicePage {
  const page = SERVICE_PAGES.find((p) => p.path === path);
  if (!page) throw new Error(`servicePages.ts: no content for ${path}`);
  return page;
}
