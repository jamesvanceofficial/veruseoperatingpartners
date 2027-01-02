import { NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { hurtOfAd } from "@/modules/leadForm/steps";
import { getNameFinder } from "@/modules/marketingOps/nameStore";
import { cleanTag } from "@/modules/tracking/source";

/** Stage 74 — which answer to list first for someone from an ad, by the ad's saved name. Only the answer's key goes out, never the name. */
export async function GET(request: Request) {
  const tags = new URL(request.url).searchParams;
  const [set, ad] = [cleanTag(tags.get("utm_term")), cleanTag(tags.get("utm_content"))];
  if (!set && !ad) return NextResponse.json({ first: null });
  try {
    const find = await getNameFinder(createAdminClient());
    return NextResponse.json({ first: hurtOfAd(find("ad_set", set)) ?? hurtOfAd(find("ad", ad)) });
  } catch (err) {
    console.error("[form] ad name not read:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ first: null });
  }
}
