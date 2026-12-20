import type { SupabaseClient } from "@supabase/supabase-js";

/** Inclusive on both ends, as calendar dates in the booking time zone. */
export type DayOff = { id: string; starts_on: string; ends_on: string };

/** Days off that end on or after a date (YYYY-MM-DD), soonest first. */
export async function listDaysOff(supabase: SupabaseClient, from: string): Promise<DayOff[]> {
  const { data, error } = await supabase.from("booking_days_off").select("id, starts_on, ends_on").gte("ends_on", from).order("starts_on", { ascending: true });
  if (error) throw error;
  return (data ?? []) as DayOff[];
}

export function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}
