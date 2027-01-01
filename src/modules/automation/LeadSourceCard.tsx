import { Card } from "@/shared/ui/Card";
import { LocalTime } from "@/shared/ui/LocalTime";
import type { LeadSource } from "./data";

const ORIGIN: Record<LeadSource["origin"], string> = { contact_form: "Website form", quick_scan: "Free assessment", booking: "Booked a call", chat: "Website chat", webhook: "Sent by a webhook", api: "Added with an API key", call: "Phoned us" };

/** Where a website lead came from: on the business page, staff only. */
export function LeadSourceCard({ lead }: { lead: LeadSource }) {
  const campaign = [lead.utm_source, lead.utm_medium, lead.utm_campaign].filter(Boolean).join(" / ");
  const missing = lead.visit_id ? "Not recorded" : "Not recorded (tracking was blocked)";
  const fields: [string, React.ReactNode][] = [
    ["First source", lead.first_source ?? missing],
    ["Referring site", lead.first_referrer ?? "None"],
    ["Campaign tags", campaign || "None"],
    ["Landing page", lead.landing_page ?? missing],
    ["Converted on", lead.conversion_page ?? "Not recorded"],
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
