import { INDEXED_ROUTES } from "@/modules/marketing/routes";

/** Public pages the sitemap leaves out but visitors still land on. */
const UNLISTED = ["/start", "/contact/thank-you", "/call"];
const KNOWN = new Set<string>([...INDEXED_ROUTES.map((r) => r || "/"), ...UNLISTED]);

/** True for a page whose address carries someone's private link. Ad tags never load there. */
export const isPrivateLink = (path: string) => /^\/(book|call|stop|answer|go|unsubscribe)\/./.test(path);

/**
 * The page name to record, or null for anything that isn't a public page.
 * Private links are reduced to their page ("/book/<token>" is "/book"), so
 * a token can never end up in the traffic data.
 */
export function publicPath(path: string): string | null {
  const clean = path.split(/[?#]/)[0].replace(/\/+$/, "") || "/";
  const page = clean.match(/^\/(book|call)\/./) ? clean.slice(0, 5) : clean;
  return KNOWN.has(page) ? page : null;
}
