// Pure: turns a referrer and utm tags into the short source name the reports group by.

const SEARCH_AND_SOCIAL: [RegExp, string][] = [
  [/(^|\.)google\./, "Google"],
  [/(^|\.)bing\.com$/, "Bing"],
  [/(^|\.)duckduckgo\.com$/, "DuckDuckGo"],
  [/(^|\.)yahoo\.com$/, "Yahoo"],
  [/(^|\.)(facebook\.com|fb\.me|fb\.com)$/, "Facebook"],
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "LinkedIn"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "YouTube"],
  [/(^|\.)tiktok\.com$/, "TikTok"],
  [/(^|\.)(twitter\.com|x\.com|t\.co)$/, "X"],
];

const UTM_NAMES: Record<string, string> = { google: "Google", bing: "Bing", facebook: "Facebook", fb: "Facebook", instagram: "Instagram", ig: "Instagram", linkedin: "LinkedIn", youtube: "YouTube", tiktok: "TikTok", outreach: "Outreach" };

/** A utm tag as typed in a link. Anything that looks like an email address is dropped: no personal details in traffic data. */
export function cleanTag(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const v = value.trim().slice(0, 100);
  return v && !v.includes("@") ? v : null;
}

/** Facebook's click id. Longer than a utm tag, and always one unbroken run of these characters. */
export const cleanClickId = (value: unknown): string | null => (typeof value === "string" && /^[A-Za-z0-9_.-]{1,500}$/.test(value) ? value : null);

/** The referring site's host, without "www.". Its full address is never kept. */
export function referrerHost(referrer: unknown): string | null {
  if (typeof referrer !== "string" || !referrer) return null;
  try {
    const url = new URL(referrer);
    return url.protocol.startsWith("http") ? url.hostname.toLowerCase().replace(/^www\./, "").slice(0, 120) : null;
  } catch {
    return null;
  }
}

/** Null when the visitor came from another of our own pages. */
export function sourceName(utmSource: string | null, host: string | null, ownHost: string): string | null {
  if (utmSource) return UTM_NAMES[utmSource.toLowerCase()] ?? utmSource;
  if (!host) return "Direct";
  if (host === ownHost) return null;
  return SEARCH_AND_SOCIAL.find(([pattern]) => pattern.test(host))?.[1] ?? host;
}

export function deviceType(userAgent: string): "phone" | "tablet" | "desktop" {
  if (/ipad|tablet|silk|kindle|android(?!.*mobile)/i.test(userAgent)) return "tablet";
  return /mobi|iphone|ipod|android/i.test(userAgent) ? "phone" : "desktop";
}

/** Search crawlers, link-preview fetchers and scripts are not visitors. */
export const isBot = (userAgent: string) => !userAgent || /bot\b|crawl|spider|slurp|headless|preview|facebookexternalhit|lighthouse|pagespeed|pingdom|uptime|monitor|curl|wget|python|axios|node/i.test(userAgent);
