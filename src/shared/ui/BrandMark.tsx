import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { cn } from "./cn";
import { VerusWordmark } from "./VerusWordmark";

async function getLogoUrl(): Promise<string | null> {
  try {
    const supabase = await createServerSupabase();
    const { data } = await supabase.from("app_settings").select("logo_url").eq("id", 1).maybeSingle();
    return data?.logo_url ?? null;
  } catch {
    return null;
  }
}

/** The compass rose and the VERUS name, or the logo uploaded in Settings when there is one. "cover" is for a document cover page. */
export async function BrandMark({ size = "md", nameOnly }: { size?: "sm" | "md" | "lg" | "cover"; nameOnly?: boolean }) {
  const logoUrl = await getLogoUrl();
  if (logoUrl) {
    const dims = size === "cover" ? "h-20" : size === "lg" ? "h-10" : size === "sm" ? "h-6" : "h-8";
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={logoUrl} alt="VERUS" className={cn(dims, "w-auto object-contain")} />;
  }
  // /scan and /start keep the name alone: their heroes already carry the compass.
  if (nameOnly) return <span className="text-[15px] font-semibold tracking-[0.18em] text-[var(--accent-text)]">VERUS</span>;
  return <VerusWordmark size={size} />;
}
