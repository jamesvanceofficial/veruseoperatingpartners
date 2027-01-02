// Pure. What a campaign, ad set or ad is called on screen (Stage 72). The names live in the
// table ad_names; a code from a link is never shown as if it were a name.

export type AdNameKind = "campaign" | "ad_set" | "ad";
/** `key`: Meta's number, or the tag on the link. `tag`: what our links call a campaign. Outreach campaigns are listed here too, by the tag on their links. */
export type AdName = { key: string; kind: AdNameKind | "outreach"; tag: string | null; name: string };

export const NOT_LOADED = "Name not loaded yet";
export const NO_CAMPAIGN_NAME = "No campaign on the link";

export type FindName = (kind: AdName["kind"], code: string | null | undefined) => string | null;

export function nameFinder(names: AdName[] = []): FindName {
  const map = new Map(names.flatMap((n) => [...(n.tag ? [[`${n.kind}:${n.tag}`, n.name] as const] : []), [`${n.kind}:${n.key}`, n.name] as const]));
  return (kind, code) => (code ? (map.get(`${kind}:${code}`) ?? null) : null);
}

/** "Jobs getting lost - ad" is "Jobs getting lost" to a person. */
export const shortAd = (name: string): string => name.replace(/ - ad( \d+)?$/, "");

export type Came = { campaign: string | null; /** The ad as a person would say it: its ad set's name, which is what the ad is about. */ ad: string | null };

/** The campaign and ad behind a visit or lead, in names. null: the link named none. */
export function cameFrom(t: { source: string | null | undefined; campaign: string | null | undefined; adSet: string | null | undefined; ad: string | null | undefined }, find: FindName): Came {
  if (t.source?.toLowerCase() === "outreach") return { campaign: t.campaign ? (find("outreach", t.campaign) ?? NOT_LOADED) : null, ad: null };
  // Stage 76: a warm lead from an outreach list carries the list's own name.
  if (t.source?.toLowerCase() === "list") return { campaign: t.campaign ?? null, ad: null };
  const ad = find("ad", t.ad);
  return { campaign: t.campaign ? (find("campaign", t.campaign) ?? NOT_LOADED) : null, ad: t.ad || t.adSet ? (find("ad_set", t.adSet) ?? (ad && shortAd(ad)) ?? NOT_LOADED) : null };
}

/** Checks a typed name. Returns it clean, or a sentence. */
export function checkName(value: unknown): { ok: true; name: string } | { ok: false; error: string } {
  const name = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  if (!name) return { ok: false, error: "Type a name." };
  if (name.length > 120) return { ok: false, error: "Keep the name to 120 characters." };
  if (/^[\d\s_-]+$/.test(name)) return { ok: false, error: "That is a number. Type a name you'll recognize." };
  return { ok: true, name };
}
