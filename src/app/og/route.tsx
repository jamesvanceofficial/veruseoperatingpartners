import { ImageResponse } from "next/og";
import { HERO } from "@/modules/marketing/positioning";
import { createAdminClient } from "@/shared/supabase/admin";

const size = { width: 1200, height: 630 };

export const revalidate = 86400;

/** The one share image, at a fixed URL (/og) that pageMetadata() names on every public page. It was an `opengraph-image` file until Stage 42, but a page with its own `openGraph` drops an inherited file image, so only Home had one. Generated from the public-site palette, with the uploaded logo when there is one. */
export async function GET() {
  const admin = createAdminClient();
  const { data } = await admin.from("app_settings").select("logo_url").eq("id", 1).maybeSingle();
  const logoUrl = data?.logo_url ?? null;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          background: "#08090b",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        {logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logoUrl} alt="" height={56} style={{ objectFit: "contain", marginBottom: 28 }} />
        ) : (
          <div
            style={{
              fontSize: 20,
              letterSpacing: 8,
              textTransform: "uppercase",
              color: "#c4f43b",
              marginBottom: 28,
            }}
          >
            {HERO.label}
          </div>
        )}
        <div
          style={{
            fontSize: 72,
            fontWeight: 700,
            letterSpacing: -2,
            textAlign: "center",
            maxWidth: 980,
            lineHeight: 1.15,
            color: "#ffffff",
          }}
        >
          {HERO.headline}
        </div>
        <div style={{ marginTop: 28, fontSize: 28, lineHeight: 1.4, textAlign: "center", maxWidth: 900, color: "#d9dadc" }}>{HERO.subline}</div>
        <div
          style={{
            marginTop: 36,
            width: 120,
            height: 2,
            background: "#c4f43b",
          }}
        />
      </div>
    ),
    { ...size }
  );
}
