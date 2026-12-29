// Pure. The company block that opens every owner alert about a lead, and the ad line in it.
import { businessTypeLabel, roleLabel, teamSizeLabel, type Answers } from "./rules";

export type LeadTags = { first_source: string | null; utm_source: string | null; utm_campaign: string | null; utm_term: string | null; utm_content: string | null };
export type AdNames = { campaign?: string | null; adSet?: string | null; ad?: string | null };

/** The ad a lead came from, by name once Meta is connected and by its tag until then. */
export function adLine(lead: LeadTags | null, names: AdNames = {}): string {
  if (!lead) return "Not recorded";
  const parts = [
    names.campaign ?? lead.utm_campaign,
    names.adSet ?? (lead.utm_term && `Ad set ${lead.utm_term}`),
    names.ad ?? (lead.utm_content && `Ad ${lead.utm_content}`),
  ].filter(Boolean);
  const source = lead.first_source ?? lead.utm_source;
  if (parts.length) return `${source ? `${source}: ` : ""}${parts.join(" / ")}`;
  return source ? `Not from an ad (${source})` : "Not recorded";
}

export type LeadPerson = { fullName: string; companyName: string; email: string; phone: string; answers: Answers };

export function leadFacts(p: LeadPerson, ad: string): [string, string][] {
  const none = p.answers.role === "none";
  const asked = (v: string | null, otherwise = "Not asked on this form") => v ?? (none ? "No business" : otherwise);
  return [
    ["Name", p.fullName],
    ["Company", p.companyName],
    ["Role", roleLabel(p.answers.role) ?? "Not asked on this form"],
    ["Team size", asked(teamSizeLabel(p.answers.teamSize))],
    ["Business type", asked(businessTypeLabel(p.answers.businessType, p.answers.businessTypeOther))],
    ["Website", asked(p.answers.website, "Not given")],
    ["Phone", p.phone || "Not given"],
    ["Email", p.email],
    ["Came from", ad],
  ];
}
