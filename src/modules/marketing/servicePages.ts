// Stage 42 — content for the four AI pages and four service pages. One
// shape, rendered by ServicePageView. Rules for editing:
//  - Proof names a platform in home/platforms.ts and renders its supplied
//    copy as-is. If there is no real proof for a page, leave `proof` out.
//  - No prices, no promised results, no invented clients or numbers.
//  - Systems and processes, always both.

import { VA_MINIMUM_HOURS_PER_WEEK } from "@/modules/assessments/supportAddOns";
import type { ScenarioKey } from "./motion/scenarios";
import type { AI_ROUTES, SERVICE_ROUTES } from "./routes";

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
  build: { title: string; find: string; build: string; run: string };
  connects: { title: string; intro: string; items: string[] };
  /** platformSlug must exist in PLATFORMS; note says plainly how the proof relates to this page. */
  proof?: { platformSlug: string; title: string; note: string };
  faq: { question: string; answer: string }[];
  related: { href: string; label: string; short: string }[];
  cta: { heading: string; line: string };
};

const REL = {
  agents: { href: "/ai/ai-agents", label: "AI agents", short: "AI that does a whole job and brings you the decisions." },
  office: { href: "/ai/ai-office-staff", label: "AI office staff", short: "AI that reads, files and prepares the office paperwork." },
  dispatch: { href: "/ai/ai-dispatch-and-scheduling", label: "AI dispatch and scheduling", short: "AI that matches the work to the right available person." },
  customers: { href: "/ai/ai-customer-assistants", label: "AI customer assistants", short: "AI that answers customers at any hour, from your own facts." },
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
    short: "AI that does a whole job, step by step, and brings you only the decisions that need you.",
    metaTitle: "AI Agents for Owner-Run Companies | VERUS",
    metaDescription:
      "An AI agent does a whole job, checks its own list and brings the owner the decisions. VERUS designs, builds and runs AI agents for owner-run companies.",
    serviceType: "AI agent design, development and operation",
    scenario: "agents",
    h1: "AI agents that finish the job.",
    lead: "An agent works through a job the way a good employee would: it checks, sorts, prepares and follows up. Then it brings you the few decisions that need an owner.",
    plain: {
      title: "A chatbot answers questions. An agent does the work.",
      body: [
        "You give an agent a job, the information it needs, and the rules it must follow. It runs on a schedule or whenever something happens, and works through the steps in order.",
        "It writes down everything it did. Where the rules say a person decides, it stops, lays out the choice and waits for a yes.",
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
      find: "We pick one job worth handing over: repeated often, easy to check, expensive when it slips. We agree what the agent may do alone and what always waits for you.",
      build: "We connect it to your systems and run it beside the person who does the job today. We compare its work with theirs until you trust it.",
      run: "We watch its work every month, correct it when your business changes, and hand it the next job when the first one is steady.",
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
      { question: "Will an agent act without my approval?", answer: "Only where you have said it can. We agree the limits before we build. Anything that moves money or makes a promise to a customer can be set to wait for a person." },
      { question: "What happens when it gets something wrong?", answer: "Every action is logged, so you can see what it did and what information it used. We correct the rule behind the mistake, and that work is part of running it every month." },
      { question: "Do I have to replace the software I have?", answer: "Not always. If your current tools can be connected, the agent works with them. If they can't, we tell you before we build anything." },
      { question: "Does it replace my people?", answer: "It takes over the checking, sorting and chasing. Your people keep the judgment, the relationships and the work that has to be done by hand." },
      AI_COST,
    ],
    related: [REL.office, REL.dispatch, REL.software],
    cta: { heading: "Which job would you hand over first?", line: "Tell us on one call. We'll tell you whether an agent can do it." },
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
    lead: "The invoices, forms, records and reminders still have to get done. We build AI that does the reading, typing and chasing, and leaves your office the parts that need a person.",
    plain: {
      title: "Think of it as a careful clerk who never falls behind.",
      body: [
        "A document or a request comes in. The AI reads it, works out what it is, matches it to the right job or customer, and prepares the next step.",
        "Your office checks and approves. The record is already filled in, so nobody types the same thing twice.",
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
      build: "We set up the AI on one type of paperwork first, with your people checking each item. Once it is right, we add the next type.",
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
      { question: "What kind of office work can it do?", answer: "Reading and sorting incoming documents, preparing invoices, matching bills to jobs, updating records, drafting routine emails and chasing what is missing. If the work follows rules you could explain to a new hire, it is worth looking at." },
      { question: "Who checks its work?", answer: "Your people do, at the points you choose. Early on they check everything. As it proves itself, they check the exceptions." },
      { question: "Is our information kept private?", answer: "We agree what the AI can see before we connect it, and limit it to what the job needs. You approve that list." },
      { question: "How is this different from a virtual assistant?", answer: "A virtual assistant is a person who handles calls, judgment and changing situations. AI office staff handles the repeated reading and typing. Many companies will want both working in the same system." },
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
    lead: "A job comes in or someone calls out. The AI checks who is qualified, free and close enough, makes the match and tells everyone. Your dispatcher handles the exceptions.",
    plain: {
      title: "It knows your rules and checks every one of them.",
      body: [
        "A good dispatcher carries a hundred rules in their head: who is certified, who is near their hours limit, which customer wants which crew. We put those rules into the system.",
        "The AI applies them to every job and every change, day or night. When nothing fits the rules, it says so and asks a person.",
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
      build: "We build the schedule and the dispatch desk first. Then the AI suggests matches for your dispatcher to approve, until you are ready to let it assign.",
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
    short: "AI that answers customers at any hour, books the work and hands the rest to your team.",
    metaTitle: "AI Customer Assistants for Service Companies | VERUS",
    metaDescription:
      "AI that answers customer questions from your own facts, takes bookings at any hour and hands people over to your team. Built and run by VERUS.",
    serviceType: "AI customer service assistants",
    scenario: "customers",
    h1: "AI customer assistants that answer.",
    lead: "People ask about hours, availability, service areas and where their order is. The AI answers from your own information, books what it can, and passes the rest to a person with the whole conversation attached.",
    plain: {
      title: "It knows your business because we teach it your business.",
      body: [
        "We give it your services, your service area, your calendar and your rules. It answers from those. When it doesn't know, it says so and brings in your team.",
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
      find: "We read through the questions your customers really ask and sort out which ones have a clear answer and which ones need a person.",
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
      { question: "What stops it making things up?", answer: "It answers from the information you approve. When a question falls outside that, it takes the details and passes them to your team." },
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
      { question: "Which platforms do you advertise on?", answer: "The ones your customers use. We decide that after looking at who buys from you and how they find you, not before." },
      { question: "Do you guarantee a number of leads?", answer: "No. Nobody can promise that honestly. We report on what the ads produced, including when they underperform, and change course on that." },
      { question: "Can you work with my existing website?", answer: "Often, yes. If the site loads properly and can capture a lead, we can build on it. If it can't, we'll show you why." },
      { question: "What does it cost?", answer: "We scope it on the call, around the channels you need and how much work they take. You get it in writing before we start." },
    ],
    related: [REL.seo, REL.social, REL.customers],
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
      find: "We look at your accounts, your customers and the work you want more of, and choose the few channels worth keeping up.",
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
      { question: "Which accounts do you run?", answer: "The ones your customers actually use. Two accounts kept up well do more for you than six that go quiet." },
      { question: "What do you need from us?", answer: "Photos and a sentence about the job. We'll set up an easy way to send them, and the rest is on us." },
      { question: "How does this fit with SEO?", answer: "They support each other. An active profile and recent reviews help people choose you once they have found you. We run both as one line of business." },
    ],
    related: [REL.seo, REL.ads, REL.va],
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
      { question: "How is this different from AI office staff?", answer: "An assistant is a person: they take calls, use judgment and deal with the unusual. AI handles the repeated reading, typing and sorting. They work well in the same system." },
    ],
    related: [REL.office, REL.processes, REL.social],
    cta: { heading: "Put a trained person in the seat.", line: "One call. We'll tell you whether your company is ready for one." },
  },
];

export const AI_PAGES = SERVICE_PAGES.filter((p) => p.path.startsWith("/ai/"));

/** The page at a path; throws on a path that has no content, so a route can't go live empty. */
export function getServicePage(path: ServicePagePath): ServicePage {
  const page = SERVICE_PAGES.find((p) => p.path === path);
  if (!page) throw new Error(`servicePages.ts: no content for ${path}`);
  return page;
}
