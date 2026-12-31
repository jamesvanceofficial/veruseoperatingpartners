import type { Channel, Sender, Status } from "./rules";

export type AssistantSettings = {
  name: string;
  model: string;
  web_on: boolean;
  email_on: boolean;
  text_on: boolean;
  text_on_at: string | null;
  text_approved_at: string | null;
  web_opening: string;
  email_opening: string;
  text_opening: string;
  followup_days: number[];
  max_followups: number;
  pickup_on: boolean;
  handoff_after: number;
  handoff_words: string;
  daily_cost_cap: number;
  daily_message_cap: number;
  reply_address: string | null;
  reply_address_ok_at: string | null;
  replies_checked_at: string | null;
};

export type Conversation = {
  id: string;
  channel: Channel;
  token: string;
  lead_id: string | null;
  org_id: string | null;
  submission_id: string | null;
  visit_id: string | null;
  status: Status;
  status_reason: string | null;
  taken_over_at: string | null;
  handed_back_at: string | null;
  can_book: boolean;
  verified: boolean;
  booking_id: string | null;
  booked_at: string | null;
  source: string;
  page: string | null;
  time_zone: string | null;
  unread: number;
  first_inbound_at: string | null;
  last_message_at: string;
  created_at: string;
};

export type MessageStatus = "received" | "queued" | "sending" | "sent" | "delivered" | "failed";
export type Message = { id: string; conversation_id: string; sender: Sender; body: string; status: MessageStatus; error: string | null; provider_id: string | null; email_id: string | null; attempts: number; attempted_at: string | null; created_at: string };
