// Pure, and safe in the browser. What COMPASS can tell another system about.
// The database notes each one as it happens (fn_webhook_events, migration
// 0074); "payment.due" comes from the clock, in webhooksOut.ts.
export const WEBHOOK_EVENTS = [
  { key: "lead.created", label: "Lead created" },
  { key: "lead.qualified", label: "Lead qualified" },
  { key: "lead.disqualified", label: "Lead disqualified" },
  { key: "assessment.finished", label: "Assessment finished" },
  { key: "call.booked", label: "Call booked" },
  { key: "call.held", label: "Call held" },
  { key: "proposal.sent", label: "Proposal sent" },
  { key: "proposal.accepted", label: "Proposal accepted" },
  { key: "proposal.declined", label: "Proposal declined" },
  { key: "payment.due", label: "Payment due" },
  { key: "payment.paid", label: "Payment paid" },
  { key: "prospect.replied", label: "Prospect replied" },
  { key: "prospect.opted_in", label: "Prospect opted in" },
  { key: "campaign.paused", label: "Campaign paused" },
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number]["key"];
export const isWebhookEvent = (v: unknown): v is WebhookEvent => WEBHOOK_EVENTS.some((e) => e.key === v);
export const eventLabel = (key: string): string => (key === "test" ? "Test event" : (WEBHOOK_EVENTS.find((e) => e.key === key)?.label ?? key));

/** The first try plus these waits, in minutes, before each of up to six more. */
export const RETRY_MINUTES = [1, 5, 15, 60, 240, 720] as const;
/** This many failed tries in a row, across everything sent to it, switches a destination off. */
export const SWITCH_OFF_AFTER = 20;
