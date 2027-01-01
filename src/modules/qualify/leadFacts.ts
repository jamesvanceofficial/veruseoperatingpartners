// Pure. The company block that opens every owner alert about a lead, and the ad line in it.
import { formatPhone } from "@/shared/phone";
import { cameFrom, nameFinder, type AdName } from "@/modules/marketingOps/names";
import { businessTypeLabel, roleLabel, teamSizeLabel, type Answers } from "./rules";

export type LeadTags = { first_source: string | null; utm_source: string | null; utm_campaign: string | null; utm_term: string | null; utm_content: string | null };

/** The ad a lead came from, by name. */
export function adLine(lead: LeadTags | null, names: AdName[] = []): string {
  if (!lead) return "Not recorded";
  const came = cameFrom({ source: lead.utm_source, campaign: lead.utm_campaign, adSet: lead.utm_term, ad: lead.utm_content }, nameFinder(names));
  const source = lead.first_source ?? lead.utm_source;
  if (came.campaign || came.ad) return [source, came.campaign && `Campaign: ${came.campaign}`, came.ad && `Ad: ${came.ad}`].filter(Boolean).join(". ");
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
    ["Phone", p.phone ? formatPhone(p.phone) : "Not given"],
    ["Email", p.email],
    ["Came from", ad],
  ];
}
