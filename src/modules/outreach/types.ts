export type Prospect = {
  id: string;
  /** null: known by their phone number only. */
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  title: string | null;
  company: string | null;
  phone: string | null;
  industry: string | null;
  employee_count: number | null;
  city: string | null;
  state: string | null;
  website: string | null;
  linkedin: string | null;
  notes: string | null;
  tags: string[];
  team_size: string | null;
  facebook: string | null;
  found_at: string | null;
  why_fit: string | null;
  extra: Record<string, string>;
  connection_id: string | null;
  link_token: string;
  stop_token: string;
  lead_id: string | null;
  replied_at: string | null;
  opted_in_at: string | null;
  unsubscribed_at: string | null;
  bounced_at: string | null;
  complained_at: string | null;
  not_a_fit_at: string | null;
  not_a_fit_reason: string | null;
  /** Turned out to be someone else's second record: that person's ID. */
  merged_into: string | null;
  /** Somebody else with the same phone number, to sort out. */
  phone_of: string | null;
  call_notes: Partial<Record<"hurts" | "number" | "wants" | "deciders" | "saved_at", string>> | null;
  created_at: string;
};
export type Campaign = { id: string; slug: string; name: string; status: "draft" | "running" | "paused"; pause_reason: string | null; paused_at: string | null; launched_at: string | null; created_at: string };
export type Step = { id: string; campaign_id: string; number: number; day_offset: number; subject: string; body: string };
export type Enrollment = { id: string; campaign_id: string; prospect_id: string; list_id: string | null; status: "active" | "finished" | "stopped"; stop_reason: string | null; next_step: number; next_at: string; first_sent_at: string | null; created_at: string };
export type Message = { id: string; campaign_id: string; enrollment_id: string; prospect_id: string; step: number; subject: string; body: string; status: "sending" | "sent" | "failed"; attempts: number; attempted_at: string; provider_id: string | null; error: string | null; created_at: string; sent_at: string | null; delivered_at: string | null; bounced_at: string | null; complained_at: string | null };
export type OutreachSettings = { daily_start: number; weekly_step: number; daily_max: number; bounce_pause_percent: number; complaint_pause_percent: number; first_sent_on: string | null; next_send_at: string | null; last_run_at: string | null; last_run_note: string | null };
export type Figures = { id: string; name: string; slug: string; status: Campaign["status"]; prospects: number; sent: number; delivered: number; bounced: number; complained: number; unsubscribed: number; replies: number; optIns: number; qualified: number; booked: number; clients: number };
