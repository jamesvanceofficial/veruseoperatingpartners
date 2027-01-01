// Reads for the COMPASS screens. Every table here is staff-only by RLS, so
// a client viewer gets nothing back even if a page forgot to check.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Lead } from "./leads";

export type LeadSource = Pick<
  Lead,
  "id" | "origin" | "first_source" | "first_referrer" | "utm_source" | "utm_medium" | "utm_campaign" | "utm_term" | "utm_content" | "landing_page" | "conversion_page" | "created_at" | "visit_id" | "review_reason" | "reviewed_at"
>;

const SOURCE_COLUMNS = "id, origin, first_source, first_referrer, utm_source, utm_medium, utm_campaign, utm_term, utm_content, landing_page, conversion_page, created_at, visit_id, review_reason, reviewed_at";

/** The first website lead behind a company or an opportunity, or null if it didn't come from the website. */
export async function getLeadSource(supabase: SupabaseClient, by: { orgId: string } | { opportunityId: string }): Promise<LeadSource | null> {
  const query = supabase.from("leads").select(SOURCE_COLUMNS);
  const { data, error } = await ("orgId" in by ? query.eq("org_id", by.orgId) : query.eq("opportunity_id", by.opportunityId)).order("created_at", { ascending: true }).limit(1).maybeSingle();
  if (error) throw error;
  return (data as LeadSource) ?? null;
}

export type TimelineEntry = {
  id: string;
  type: "call" | "email" | "note";
  direction: "inbound" | "outbound" | null;
  subject: string | null;
  body: string;
  recipient: string | null;
  result: string | null;
  occurred_at: string;
};

export async function listTimeline(supabase: SupabaseClient, orgId: string): Promise<TimelineEntry[]> {
  const { data, error } = await supabase
    .from("communication_log")
    .select("id, type, direction, subject, body, recipient, result, occurred_at")
    .eq("org_id", orgId)
    .order("occurred_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as TimelineEntry[];
}

export type MeetingBooking = { status: "booked" | "cancelled"; starts_at: string; visitor_name: string; visitor_email: string; visitor_phone: string | null; visitor_time_zone: string; manage_token: string };

export async function getMeetingBooking(supabase: SupabaseClient, meetingId: string): Promise<MeetingBooking | null> {
  const { data, error } = await supabase
    .from("call_bookings")
    .select("status, starts_at, visitor_name, visitor_email, visitor_phone, visitor_time_zone, manage_token")
    .eq("meeting_id", meetingId)
    .maybeSingle();
  if (error) throw error;
  return (data as MeetingBooking) ?? null;
}

export type TrafficReport = {
  visitors: number;
  views: number;
  leads: number;
  leadsBooked: number;
  callsBooked: number;
  callsCancelled: number;
  trackingSince: string | null;
  daily: { day: string; visitors: number; views: number }[];
  sources: { source: string; visitors: number }[];
  pages: { path: string; visitors: number; views: number }[];
  leadSources: { source: string; leads: number; booked: number }[];
};

export async function getTrafficReport(supabase: SupabaseClient, days: number, timeZone: string): Promise<TrafficReport> {
  const { data, error } = await supabase.rpc("fn_traffic_report", { p_days: days, p_time_zone: timeZone });
  if (error) throw error;
  return data as TrafficReport;
}
