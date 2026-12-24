import { ImageResponse } from "next/og";
import { createAdminClient } from "@/shared/supabase/admin";
import { CompassRose } from "@/shared/ui/CompassRose";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

/**
 * The browser-tab icon: the compass rose, or the logo uploaded in Settings
 * when there is one (the same rule as BrandMark). Admin client, because an
 * icon request has no session. The two colours are the tokens --ground and
 * --mark written out: an image can't read CSS variables.
 */
export default async function Icon() {
  const admin = createAdminClient();
  const { data } = await admin.from("app_settings").select("logo_url").eq("id", 1).maybeSingle();
  const logoUrl = data?.logo_url ?? null;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#08090b", borderRadius: 14 }}>
        {logoUrl ? (
          <img src={logoUrl} alt="" width={48} height={48} style={{ objectFit: "contain" }} />
        ) : (
          <div style={{ display: "flex", width: 60, height: 60 }}>{CompassRose({ ink: "#c4f43b", litOpacity: 1, shadowOpacity: 0.6, ringOpacity: 0.5 })}</div>
        )}
      </div>
    ),
    { ...size }
  );
}
