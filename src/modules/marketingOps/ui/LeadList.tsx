import Link from "next/link";
import { Badge } from "@/shared/ui/Badge";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Table } from "@/shared/ui/Table";
import type { Catalog, Match } from "../attribution";
import { currentStep, type NextAction } from "../leadStatus";
import type { MarketingLead } from "../types";
import { roleLabel, TEAM_SIZES, teamSizeLabel } from "@/modules/qualify/rules";

const Under = ({ children }: { children: React.ReactNode }) => <span className="block text-[13px] text-[var(--muted)]">{children}</span>;

export function LeadList({ leads, catalog, match, next }: { leads: MarketingLead[]; catalog: Catalog; match: (l: MarketingLead) => Match | null; next: (l: MarketingLead) => NextAction }) {
  const campaigns = new Map(catalog.campaigns.map((c) => [c.id, c.name]));
  const ads = new Map(catalog.ads.map((a) => [a.id, a.name]));
  const adOf = (l: MarketingLead) => {
    const m = match(l);
    return m ? [campaigns.get(m.campaignId), m.adId ? ads.get(m.adId) : null].filter(Boolean).join(" / ") : "Unattributed";
  };
  return (
    <Table
      label="Leads"
      rows={leads}
      columns={[
        {
          key: "name",
          header: "Lead",
          sort: (l) => l.name,
          render: (l) => (
            <div>
              <Link href={`/marketing/leads/${l.id}`} className="text-link font-semibold">
                {l.name}
              </Link>
              <Under>{l.company}</Under>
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
        { key: "step", header: "Step", sort: (l) => (l.disqualified ? "Disqualified" : currentStep(l)), render: (l) => (l.disqualified ? <div><Badge tone="red">Disqualified</Badge><Under>{currentStep(l)}</Under></div> : currentStep(l)) },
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
