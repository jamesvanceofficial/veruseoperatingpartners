import { NextResponse } from "next/server";
import { PROSPECT_COOKIE, readRef, touchOf } from "@/modules/outreach/state";
import { createAdminClient } from "@/shared/supabase/admin";

const DAYS_30 = 30 * 24 * 60 * 60;

/**
 * Stage 64 — the private link in an outreach email. Remembers who it was for
 * in a cookie only the server can read, and goes on to the free assessment
 * with plain campaign tags: the token never reaches a page or an ad tag.
 * Opening it changes nothing, so a mail scanner can't opt anyone in.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string; step: string }> }) {
  const { token, step } = await params;
  const answer = (path: string) => new NextResponse(null, { status: 307, headers: { Location: path, "Referrer-Policy": "no-referrer", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" } });
  try {
    const ref = await readRef(createAdminClient(), `${token}.${step}`);
    if (!ref) return answer("/scan");
    const tags = touchOf(ref);
    const query = new URLSearchParams(Object.entries({ utm_source: tags.utm_source, utm_medium: tags.utm_medium, utm_campaign: tags.utm_campaign, utm_content: tags.utm_content }).filter((e): e is [string, string] => e[1] !== null));
    const response = answer(`/scan?${query}`);
    response.cookies.set(PROSPECT_COOKIE, `${token}.${ref.step ?? ""}`, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: DAYS_30 });
    return response;
  } catch (err) {
    console.error("[outreach] link not opened:", err instanceof Error ? err.message : JSON.stringify(err));
    return answer("/scan");
  }
}
