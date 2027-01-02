// What fn_marketing_report and fn_marketing_leads return (migration 0070).
import type { AdName } from "./names";

export type Step =
  | "landing_viewed"
  | "form_submitted"
  | "assessment_started"
  | "question_answered"
  | "assessment_finished"
  | "result_viewed"
  | "booking_clicked"
  | "call_booked"
  | "call_held"
  | "call_no_show"
  | "proposal_created"
  | "proposal_accepted"
  | "client_won"
  | "next_assessment"
  | "next_booking";

export type Tags = { /** Tells Outreach apart from the ads. */ utmSource?: string | null; utmCampaign: string | null; utmContent: string | null; /** Our ad links carry the ad set here. */ utmTerm?: string | null };

export type ReportPerson = Tags & {
  id: string;
  /** Step -> the day it happened. Only steps inside the period. */
  steps: Partial<Record<Step, string>>;
  /** [question number, answer 0-3 or null for "doesn't apply"], in order. */
  answers: [number, number | null][];
  /** The furthest step of the lead form, 1 to 7, and 8 once it was sent (Stage 74). 0: never saw it. */
  formStep?: number;
  /** The outreach list their lead came from (Stage 76). */
  list?: { id: string; name: string; builder: string } | null;
  score: number | null;
  band: string | null;
  /** The day their first lead was saved, whether or not it is inside the period. */
  leadDay: string | null;
  /** Their latest deal is Lost as "Disqualified", or waits for review. */
  disqualified: boolean;
  /** Active Stripe monthly revenue of their company, when they became a client in the period. */
  monthly: number;
  categories: { categoryName: string; rawScore: number; weight: number }[];
};

export type AdFigures = { spend: number; impressions: number; clicks: number; linkClicks: number; metaLeads: number };
/** `code`: what the link or Facebook calls it, shown only small and to rename it. `unnamed`: nobody has told us its name yet. */
export type MetaCampaign = { id: string; name: string; status: string | null; code?: string; unnamed?: boolean };
export type MetaAdSet = MetaCampaign & { campaignId: string };
export type MetaAd = MetaCampaign & AdFigures & { campaignId: string; adSetId: string; thumbnail: string | null };

export type MarketingReport = {
  /** What campaigns, ad sets and ads are called, from ad_names. */
  names?: AdName[];
  visitors: (Tags & { day: string; n: number })[];
  people: ReportPerson[];
  campaigns: MetaCampaign[];
  adSets: MetaAdSet[];
  ads: MetaAd[];
  spendByDay: { day: string; spend: number }[];
};

export type LeadBooking = { id: string; meetingId: string; status: "booked" | "cancelled"; startsAt: string; endsAt: string; timeSetAt: string; heldAt: string | null; missedAt: string | null };
export type LeadEmail = { id: string; kind: string; audience: "visitor" | "staff"; subject: string; status: "queued" | "sending" | "sent" | "failed" | "stopped"; bookingId: string | null; createdAt: string; sentAt: string | null; notBefore: string | null };

export type RepeatForm = { id: string; name: string; company: string; email: string; phone: string | null; role: string | null; teamSize: string | null; businessType: string | null; businessTypeOther: string | null; website: string | null; message: string | null; createdAt: string };

export type MarketingLead = {
  id: string;
  orgId: string;
  opportunityId: string | null;
  origin: "contact_form" | "quick_scan" | "booking" | "webhook" | "api" | "chat" | "call";
  name: string;
  company: string;
  email: string;
  phone: string | null;
  createdAt: string;
  source: string | null;
  utmSource: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
  /** What they answered on the form; null when it never asked. */
  role: string | null;
  teamSize: string | null;
  requalifiedAt: string | null;
  /** Added with an API key: nothing goes out automatically. */
  quiet?: boolean;
  businessType: string | null;
  businessTypeOther: string | null;
  website: string | null;
  /** Set while they wait for staff to approve or disqualify them. */
  reviewReason: string | null;
  /** Forms they sent after this one, latest first. */
  again: RepeatForm[];
  stage: string | null;
  disqualified: boolean;
  lostReason: string | null;
  orgNotes: string | null;
  hasNewer: boolean;
  stopped: boolean;
  steps: Partial<Record<Step, string>>;
  assessment: { id: string; score: number | null; band: string | null; completedAt: string } | null;
  /** Latest call first. */
  bookings: LeadBooking[];
  emails: LeadEmail[];
};
