// Server-only. What every Finance page starts with: the owner, or not found.
import { requireAdminPage } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { loadFinance, type Finance } from "./data";

export async function openFinance(): Promise<Finance | null> {
  await requireAdminPage();
  try {
    return await loadFinance(createAdminClient());
  } catch (err) {
    console.error("[finance] not loaded:", (err as { message?: string })?.message ?? "unknown error");
    return null;
  }
}

/** One value from the address. */
export const one = (v: string | string[] | undefined): string => (typeof v === "string" ? v : "");
