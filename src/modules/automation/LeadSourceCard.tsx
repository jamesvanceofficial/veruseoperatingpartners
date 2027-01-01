import { Card } from "@/shared/ui/Card";
import { LocalTime } from "@/shared/ui/LocalTime";
import { cameFrom, type FindName } from "@/modules/marketingOps/names";
import { pageName } from "@/modules/tracking/pageName";
import type { LeadSource } from "./data";

const ORIGIN: Record<LeadSource["origin"], string> = { contact_form: "Website form", quick_scan: "Free assessment", booking: "Booked a call", chat: "Website chat", webhook: "Sent by a webhook", api: "Added with an API key", call: "Phoned us" };

/** Where a website lead came from: on the business page, staff only. */
export function LeadSourceCard({ lead, find }: { lead: LeadSource; find: FindName }) {
  const came = cameFrom({ source: lead.utm_source, campaign: lead.utm_campaign, adSet: lead.utm_term, ad: lead.utm_content }, find);
  const missing = lead.visit_id ? "Not recorded" : "Not recorded (tracking was blocked)";
  const fields: [string, React.ReactNode][] = [
    ["First source", lead.first_source ?? missing],
    ["Referring site", lead.first_referrer ?? "None"],
    ["Campaign", came.campaign ?? "None"],
    ["Ad", came.ad ?? "None"],
    ["First page they saw", lead.landing_page ? pageName(lead.landing_page) : missing],
    ["Filled in the form on", lead.conversion_page ? pageName(lead.conversion_page) : "Not recorded"],
    ["Came in by", <>{ORIGIN[lead.origin]}, <LocalTime value={lead.created_at} /></>],
  ];
  return (
    <Card className="flex flex-col gap-4">
      <p className="section-label">Website Lead</p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {fields.map(([label, value]) => (
          <div key={label}>
            <p className="section-label">{label}</p>
            <p className="break-words text-[14px] text-[var(--text)]">{value}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}
