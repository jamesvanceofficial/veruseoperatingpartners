import { NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { isUuid } from "@/modules/automation/leads";
import { publicPath } from "@/modules/tracking/paths";
import { cleanTag, deviceType, isBot, referrerHost, sourceName } from "@/modules/tracking/source";

const OWN_HOST = "verusoperatingpartners.com";

/**
 * Stage 50 — one page view, plus the ad tag IDs to load (both null unless
 * set in Settings). The visitor's IP address is never read here, and the
 * browser's user agent is only turned into phone/tablet/desktop.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const admin = createAdminClient();
  const userAgent = request.headers.get("user-agent") ?? "";
  const page = typeof body?.page === "string" ? publicPath(body.page) : null;

  if (page && isUuid(body?.visitId) && !isBot(userAgent)) {
    const utm = (body.utm ?? {}) as Record<string, unknown>;
    const utmSource = cleanTag(utm.source);
    const host = referrerHost(body.referrer);
    const { error } = await admin.from("page_views").insert({
      visit_id: body.visitId,
      path: page,
      source: sourceName(utmSource, host, OWN_HOST),
      referrer: host === OWN_HOST ? null : host,
      utm_source: utmSource,
      utm_medium: cleanTag(utm.medium),
      utm_campaign: cleanTag(utm.campaign),
      utm_term: cleanTag(utm.term),
      utm_content: cleanTag(utm.content),
      device: deviceType(userAgent),
    });
    if (error) console.error("[tracking] page view not saved:", error.message);
  }

  const { data } = await admin.from("automation_settings").select("meta_pixel_id, google_tag_id").eq("id", 1).maybeSingle();
  return NextResponse.json({ tags: { metaPixelId: data?.meta_pixel_id ?? null, googleTagId: data?.google_tag_id ?? null } });
}
