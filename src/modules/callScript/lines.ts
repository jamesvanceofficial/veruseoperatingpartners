// Pure. The prepared words of the call script (Stage 72): one opening reason and one first question for
// each assessment area and each ad, what would be built first, and the closest real platform.
// No prices, no results and no client names beyond the platforms VERUS really built.

export type Pair = { reason: string; question: string };
type Prepared = Pair & { /** Ends the sentence "Here is what I would fix first: ..." */ system: string };

export const BY_AREA: Record<string, Prepared> = {
  Operations: {
    reason: "Operations came back lowest. That usually means the work gets done because you are there to push it.",
    question: "If you were gone for two weeks, which part of the work would stop first?",
    system: "one system that carries every job from the first call to getting paid",
  },
  Systems: {
    reason: "Systems came back lowest. That usually means the answers live in people's heads, texts and spreadsheets.",
    question: "When a customer calls and asks where their job stands, how do you find out?",
    system: "one place that holds your customers, jobs and status for the whole team",
  },
  People: {
    reason: "People came back lowest. That usually means the work lands on whoever is willing, not on whoever owns it.",
    question: "Which part of the work has nobody's name on it today?",
    system: "a system that gives every task an owner, with trained help where you are short",
  },
  Leadership: {
    reason: "Leadership came back lowest. That usually means every decision still lands on you.",
    question: "What is the one decision you wish you never had to make again?",
    system: "a system that makes the daily decisions by your rules, so they stop landing on you",
  },
  Sales: {
    reason: "Sales came back lowest. That usually means good leads go cold while everyone is busy working.",
    question: "What happens to a new lead in the first hour after they reach out?",
    system: "a follow-up system that answers every lead and keeps after every quote",
  },
  Finance: {
    reason: "Finance came back lowest. That usually means you find out what a job made long after it is done.",
    question: "How long after the work is done does the invoice go out?",
    system: "a system that shows the profit on every job and gets the invoice out when the work is done",
  },
  Technology: {
    reason: "Technology came back lowest. That usually means your team types the same thing into more than one place.",
    question: "How many different apps or sheets does one job pass through?",
    system: "one system in place of the pile of apps",
  },
  Marketing: {
    reason: "Marketing came back lowest. That usually means work comes in, and nobody can say what brought it.",
    question: "Where did your last few new customers come from?",
    system: "lead tracking that shows what brings in every customer",
  },
  Vision: {
    reason: "Vision came back lowest. That usually means the problem of the day decides where the company goes.",
    question: "Where do you want this company to be in three years, and what is in the way?",
    system: "a build plan from where you are to where you want to be, biggest bottleneck first",
  },
  "Enterprise Readiness": {
    reason: "Enterprise readiness came back lowest. That usually means the business needs you in it every day.",
    question: "If somebody had to step in for you tomorrow, what would they not find written down?",
    system: "systems that let the business stand without you in every decision",
  },
};

const JOBS: Prepared = {
  reason: "You clicked on jobs getting lost. Tell me about the last one that slipped.",
  question: "How does a job get from the first call to the person doing it today?",
  system: "one system that carries every job from the first call to the person doing it",
};
const INVOICE: Prepared = {
  reason: "You clicked on the invoice that goes out late. Tell me about the last one that sat too long.",
  question: "What has to happen between finishing the job and sending the invoice?",
  system: "a system that gets the invoice out when the work is done",
};
const BOARD: Prepared = {
  reason: "You clicked on running dispatch from a whiteboard. Tell me how this morning's schedule got made.",
  question: "What happens to the board when a job changes in the middle of the day?",
  system: "a dispatch and scheduling system where everyone sees a change when it happens",
};
const LEADS: Prepared = {
  reason: "You clicked on leads drying up. Tell me what changed.",
  question: "When you were busy, where did most of the work come from?",
  system: "a follow-up system that answers every lead and keeps after every quote",
};
/** By the ad set's number, so a new name for the ad doesn't lose its lines. */
export const BY_AD: Record<string, Prepared> = { "120254731003540666": LEADS, "120254731003500666": BOARD, "120254731003530666": INVOICE, "120254731023610666": JOBS };
const BY_AD_NAME: Record<string, Prepared> = { "leads dried up": LEADS, "dispatch from a whiteboard": BOARD, "invoice goes out late": INVOICE, "jobs getting lost": JOBS };
export const adPair = (adSetId: string | null, name: string | null): Prepared | null => BY_AD[adSetId ?? ""] ?? BY_AD_NAME[(name ?? "").toLowerCase()] ?? null;

/** When neither an assessment nor one of the four ads says anything. */
export const PLAIN: Prepared = {
  reason: "I would like to hear how the company runs today, before I say anything about what we do.",
  question: "What is the one thing in the company you would fix first if you had the time?",
  system: "one system that carries the work from the first call to getting paid",
};

const EXAMPLES = {
  rbl: "RBL Safety, for dispatch and staffing",
  w2d: "W2D LeadFlow, for jobs, scheduling and invoicing",
  etrax: "etrax, for orders and inventory",
  radiant: "Radiant Moments, for bookings at a local service business",
} as const;
const EXAMPLE_FOR: Record<string, keyof typeof EXAMPLES> = {
  security: "rbl", transportation: "rbl",
  construction: "w2d", home_services: "w2d", field_services: "w2d", professional: "w2d",
  retail: "etrax", manufacturing: "etrax",
  healthcare: "radiant", real_estate: "radiant", restaurant: "radiant",
};
/** Always one of the platforms VERUS built. Someone whose trade we don't know hears about jobs and invoicing, the widest of the four. */
export const closestExample = (businessType: string | null): string => EXAMPLES[EXAMPLE_FOR[businessType ?? ""] ?? "w2d"];
