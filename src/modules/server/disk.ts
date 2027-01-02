// Server-only. How full the server is (Stage 73). The container's own root folder sits on the server's disk, so the
// hourly job can read the real free space without any access to the server itself. What uses the space is measured
// by scripts/disk.mjs at each deploy, since only the server can see that.
import { statfs } from "node:fs/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Need } from "@/modules/dashboard/needs";

/** Under this share of free space the Dashboard warns. */
export const LOW_SHARE = 0.15;
const GB = 1024 ** 3;

export type DiskCheck = { total_bytes: number; free_bytes: number };
export type Biggest = { checked_at: string; biggest: { name: string; bytes: number }[] };

/** Saves one row and returns the free GB. */
export async function recordDisk(admin: SupabaseClient, read: () => Promise<{ blocks: number; bavail: number; bsize: number }> = () => statfs("/")): Promise<number> {
  const s = await read();
  const { error } = await admin.from("disk_checks").insert({ total_bytes: s.blocks * s.bsize, free_bytes: s.bavail * s.bsize });
  if (error) throw error;
  return Math.floor((s.bavail * s.bsize) / GB);
}

/** Pure. Null while there is room, so it clears by itself at the next hourly check. */
export function diskNeed(now: DiskCheck | null, users: Biggest | null): Need | null {
  if (!now || now.free_bytes / now.total_bytes >= LOW_SHARE) return null;
  const top = (users?.biggest ?? []).slice(0, 3).map((u) => `${u.name} ${Math.round(u.bytes / GB)} GB`);
  return {
    id: "disk", rank: 1, line: `Server disk is low: ${Math.floor(now.free_bytes / GB)} GB free.`,
    why: top.length ? `Using the most: ${top.join(", ")}. Measured` : "What uses the most is measured at the next update of COMPASS.",
    at: top.length ? users!.checked_at : null,
  };
}

export async function getDiskNeed(admin: SupabaseClient): Promise<Need | null> {
  const [now, users] = await Promise.all([
    admin.from("disk_checks").select("total_bytes, free_bytes").order("checked_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle(),
    admin.from("disk_checks").select("checked_at, biggest").not("biggest", "is", null).order("checked_at", { ascending: false }).order("id", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (now.error ?? users.error) throw now.error ?? users.error;
  return diskNeed(now.data as DiskCheck | null, users.data as Biggest | null);
}
