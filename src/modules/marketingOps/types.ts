// What fn_marketing_report and fn_marketing_leads return (migrations 0066 and 0068).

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
  | "client_won";

export type Tags = { utmCampaign: string | null; utmContent: string | null };

export type ReportPerson = Tags & {
  id: string;
  /** Step -> the day it happened. Only steps inside the period. */
  steps: Partial<Record<Step, string>>;
  /** [question number, answer 0-3 or null for "doesn't apply"], in order. */
  answers: [number, number | null][];
  score: number | null;
  band: string | null;
  /** The day their first lead was saved, whether or not it is inside the period. */
  leadDay: string | null;
  /** Their latest deal is Lost as "Disqualified". */
  disqualified: boolean;
  /** Active Stripe monthly revenue of their company, when they became a client in the period. */
  monthly: number;
  categories: { categoryName: string; rawScore: number; weight: number }[];
};

export type AdFigures = { spend: number; impressions: number; clicks: number; linkClicks: number; metaLeads: number };
export type MetaCampaign = { id: string; name: string; status: string | null };
export type MetaAdSet = MetaCampaign & { campaignId: string };
export type MetaAd = MetaCampaign & AdFigures & { campaignId: string; adSetId: string; thumbnail: string | null };

export type MarketingReport = {
  visitors: (Tags & { day: string; n: number })[];
  people: ReportPerson[];
  campaigns: MetaCampaign[];
  adSets: MetaAdSet[];
  ads: MetaAd[];
  spendByDay: { day: string; spend: number }[];
};

export type LeadBooking = { id: string; meetingId: string; status: "booked" | "cancelled"; startsAt: string; endsAt: string; timeSetAt: string; heldAt: string | null; missedAt: string | null };
export type LeadEmail = { id: string; kind: string; audience: "visitor" | "staff"; subject: string; status: "queued" | "sending" | "sent" | "failed" | "stopped"; bookingId: string | null; createdAt: string; sentAt: string | null; notBefore: string | null };

export type MarketingLead = {
  id: string;
  orgId: string;
  opportunityId: string | null;
  origin: "contact_form" | "quick_scan" | "booking";
  name: string;
  company: string;
  email: string;
  phone: string | null;
  createdAt: string;
  source: string | null;
  utmSource: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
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
