import { ImageResponse } from "next/og";
import { CompassRose } from "@/shared/ui/CompassRose";

export const size = { width: 64, height: 64 };
export const contentType = "image/png";

/**
 * The browser-tab icon: the compass rose. The two colours are the tokens --ground and
 * --mark written out: an image can't read CSS variables.
 */
export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#08090b", borderRadius: 14 }}>
        <div style={{ display: "flex", width: 60, height: 60 }}>{CompassRose({ ink: "#c4f43b", litOpacity: 1, shadowOpacity: 0.6, ringOpacity: 0.5 })}</div>
      </div>
    ),
    { ...size }
  );
}
