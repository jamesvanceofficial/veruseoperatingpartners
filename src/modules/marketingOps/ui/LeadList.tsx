import Link from "next/link";
import { Badge } from "@/shared/ui/Badge";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Table } from "@/shared/ui/Table";
import { isOutreach, type Catalog, type Match } from "../attribution";
import { currentStep, type NextAction } from "../leadStatus";
import { NOT_LOADED, shortAd } from "../names";
import type { MarketingLead } from "../types";
import { businessTypeLabel, roleLabel, TEAM_SIZES, teamSizeLabel } from "@/modules/qualify/rules";
import { Website } from "./Website";
import { StatusNote } from "@/modules/opportunities/StatusNote";
import type { StatusReason } from "@/modules/opportunities/status";

const Under = ({ children }: { children: React.ReactNode }) => <span className="block text-[13px] text-[var(--muted)]">{children}</span>;

export function LeadList({ leads, catalog, match, next, reasons }: { leads: MarketingLead[]; catalog: Catalog; match: (l: MarketingLead) => Match | null; next: (l: MarketingLead) => NextAction; /** Why someone is Lost, disqualified, in Nurture or waiting, by pipeline record. */ reasons: Map<string, StatusReason> }) {
  const campaigns = new Map(catalog.campaigns.map((c) => [c.id, c.name]));
  const adSets = new Map(catalog.adSets.map((s) => [s.id, s.name]));
  const ads = new Map(catalog.ads.map((a) => [a.id, shortAd(a.name)]));
  const adOf = (l: MarketingLead) => {
    const m = match(l);
    return m ? [campaigns.get(m.campaignId), m.adSetId ? adSets.get(m.adSetId) : m.adId ? ads.get(m.adId) : null].filter(Boolean).join(" / ") : isOutreach(l) ? ["Outreach", l.utmCampaign ? (catalog.find?.("outreach", l.utmCampaign) ?? NOT_LOADED) : null].filter(Boolean).join(" / ") : "Unattributed";
  };
  return (
    <Table
      label="Leads"
      dense
      rows={leads}
      columns={[
        {
          key: "name",
          header: "Business",
          sort: (l) => l.company,
          render: (l) => (
            <div>
              <Link href={`/organizations/${l.orgId}`} className="text-link font-semibold">
                {l.company}
              </Link>
              <Under>{l.name}</Under>
            </div>
          ),
        },
        {
          key: "source",
          header: "Source and ad",
          sort: (l) => l.source ?? "",
          render: (l) => (
            <div>
              {l.source ?? "Not recorded"}
              <Under>{adOf(l)}</Under>
            </div>
          ),
        },
        { key: "role", header: "Role", sort: (l) => roleLabel(l.role), render: (l) => roleLabel(l.role) ?? <span className="text-[var(--muted)]">Not asked</span> },
        { key: "team", header: "Team size", sort: (l) => { const i = (TEAM_SIZES as readonly string[]).indexOf(l.teamSize ?? ""); return i < 0 ? null : i; }, render: (l) => teamSizeLabel(l.teamSize) ?? "—" },
        { key: "type", header: "Business type", sort: (l) => businessTypeLabel(l.businessType, l.businessTypeOther), render: (l) => businessTypeLabel(l.businessType, l.businessTypeOther) ?? "—" },
        { key: "website", header: "Website", sort: (l) => l.website, render: (l) => (l.website ? <Website value={l.website} /> : "—") },
        { key: "date", header: "Date", sort: (l) => l.createdAt, render: (l) => <LocalTime value={l.createdAt} /> },
        {
          key: "score",
          header: "Score",
          sort: (l) => l.assessment?.score ?? null,
          render: (l) =>
            l.assessment ? (
              <div>
                <strong className="font-semibold">{l.assessment.score ?? "—"}</strong> of 100
                <Under>{l.assessment.band}</Under>
              </div>
            ) : (
              <span className="text-[var(--muted)]">Not finished</span>
            ),
        },
        {
          key: "step",
          header: "Step",
          sort: (l) => reasons.get(l.opportunityId ?? "")?.label ?? currentStep(l),
          render: (l) => {
            const status = reasons.get(l.opportunityId ?? "");
            if (!status) return currentStep(l);
            return (
              <div className="flex flex-col items-start gap-1">
                <Badge tone={status.tone}>{status.label}</Badge>
                <StatusNote status={status} />
                <Under>{currentStep(l)}</Under>
              </div>
            );
          },
        },
        {
          key: "next",
          header: "Next automatic action",
          sort: (l) => next(l).at,
          render: (l) => {
            const action = next(l);
            return (
              <div>
                {action.label}
                {action.at ? (
                  <Under>
                    <LocalTime value={action.at} />
                  </Under>
                ) : null}
              </div>
            );
          },
        },
      ]}
    />
  );
}
