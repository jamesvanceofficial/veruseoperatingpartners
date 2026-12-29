import type { SupabaseClient } from "@supabase/supabase-js";
import { PAYMENT_TERMS, type PaymentTerms } from "@/modules/proposals/types";
import { isTimeZone, minutesOf } from "./time";

export const CALL_MINUTES = 30;
export const BOOKING_WINDOW_DAYS = 14;

export type AutomationSettings = {
  booking_days: number[];
  booking_start: string;
  booking_end: string;
  booking_time_zone: string;
  booking_notice_hours: number;
  booking_gap_minutes: number;
  block_federal_holidays: boolean;
  reminders_enabled: boolean;
  reminder_first_hours: number;
  reminder_second_hours: number;
  followup_enabled: boolean;
  followup_first_days: number;
  followup_second_days: number;
  followup_third_days: number;
  missed_enabled: boolean;
  missed_send_time: string;
  proposal_reminders_enabled: boolean;
  proposal_first_days: number;
  proposal_second_days: number;
  proposal_alert_days: number;
  default_payment_terms: PaymentTerms;
  default_deposit_percent: number;
  default_payment_count: number;
  payment_reminders_enabled: boolean;
  payment_reminder_days: number;
  payment_overdue_days: number;
  meta_pixel_id: string | null;
  google_tag_id: string | null;
};

const COLUMNS =
  "booking_days, booking_start, booking_end, booking_time_zone, booking_notice_hours, booking_gap_minutes, block_federal_holidays, reminders_enabled, reminder_first_hours, reminder_second_hours, followup_enabled, followup_first_days, followup_second_days, followup_third_days, missed_enabled, missed_send_time, proposal_reminders_enabled, proposal_first_days, proposal_second_days, proposal_alert_days, default_payment_terms, default_deposit_percent, default_payment_count, payment_reminders_enabled, payment_reminder_days, payment_overdue_days, meta_pixel_id, google_tag_id";

export async function getAutomationSettings(supabase: SupabaseClient): Promise<AutomationSettings> {
  const { data, error } = await supabase.from("automation_settings").select(COLUMNS).eq("id", 1).single();
  if (error) throw error;
  const row = data as unknown as AutomationSettings;
  // Postgres returns times as HH:MM:SS; everything here (and <input type="time">) uses HH:MM.
  return { ...row, booking_start: row.booking_start.slice(0, 5), booking_end: row.booking_end.slice(0, 5), missed_send_time: row.missed_send_time.slice(0, 5) };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Checks a full settings form. Returns the clean row, or a sentence the form can show as is. */
export function parseAutomationSettings(body: Record<string, unknown>): { ok: true; value: AutomationSettings } | { ok: false; error: string } {
  const whole = (key: string, min: number, max: number): number | null => {
    const n = Number(body[key]);
    return body[key] !== "" && body[key] !== null && Number.isInteger(n) && n >= min && n <= max ? n : null;
  };
  const fail = (error: string) => ({ ok: false as const, error });

  const days = Array.isArray(body.booking_days) ? [...new Set(body.booking_days.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort() : [];
  const start = String(body.booking_start ?? "").slice(0, 5);
  const end = String(body.booking_end ?? "").slice(0, 5);
  if (!TIME.test(start) || !TIME.test(end)) return fail("Enter a start and an end time for calls.");
  if (minutesOf(end) - minutesOf(start) < CALL_MINUTES) return fail("The end time must be at least 30 minutes after the start time.");
  if (!isTimeZone(body.booking_time_zone)) return fail("Choose a valid time zone.");
  const notice = whole("booking_notice_hours", 0, 336);
  if (notice === null) return fail("Minimum notice must be a whole number of hours from 0 to 336.");
  const gap = whole("booking_gap_minutes", 0, 240);
  if (gap === null) return fail("The gap between calls must be a whole number of minutes from 0 to 240.");
  const first = whole("reminder_first_hours", 2, 168);
  const second = whole("reminder_second_hours", 1, 24);
  if (first === null || second === null) return fail("Reminders must be whole hours: 2 to 168 for the first, 1 to 24 for the second.");
  if (first <= second) return fail("The first reminder must go out earlier than the second.");
  const f = [whole("followup_first_days", 1, 90), whole("followup_second_days", 1, 90), whole("followup_third_days", 1, 90)];
  if (f.some((d) => d === null)) return fail("Follow-up timings must be whole days from 1 to 90.");
  if (!(f[0]! < f[1]! && f[1]! < f[2]!)) return fail("Each follow-up must come later than the one before it.");
  const missedTime = String(body.missed_send_time ?? "").slice(0, 5);
  if (!TIME.test(missedTime)) return fail("Enter a time for the missed-call email.");
  const p = [whole("proposal_first_days", 1, 90), whole("proposal_second_days", 1, 90), whole("proposal_alert_days", 1, 90)];
  if (p.some((d) => d === null)) return fail("Proposal reminder timings must be whole days from 1 to 90.");
  if (!(p[0]! < p[1]! && p[1]! < p[2]!)) return fail("Each proposal reminder must come later than the one before it, and your alert after both.");
  const terms = PAYMENT_TERMS.find((t) => t === body.default_payment_terms);
  if (!terms) return fail("Choose a payment plan for new proposals.");
  const percent = whole("default_deposit_percent", 1, 90);
  if (percent === null) return fail("The deposit must be a whole percent from 1 to 90.");
  const count = whole("default_payment_count", 1, 24);
  if (count === null) return fail("The number of payments must be a whole number from 1 to 24.");
  const remind = whole("payment_reminder_days", 1, 14);
  if (remind === null) return fail("The payment reminder must be a whole number of days from 1 to 14.");
  const overdue = whole("payment_overdue_days", 1, 60);
  if (overdue === null) return fail("The overdue alert must be a whole number of days from 1 to 60.");
  const pixel = String(body.meta_pixel_id ?? "").trim();
  if (pixel && !/^\d{5,20}$/.test(pixel)) return fail("A Meta Pixel ID is a number, for example 123456789012345.");
  const tag = String(body.google_tag_id ?? "").trim().toUpperCase();
  if (tag && !/^(G|GT|AW|DC)-[A-Z0-9]{4,20}$/.test(tag)) return fail("A Google tag ID starts with G-, GT-, AW- or DC-.");

  return {
    ok: true,
    value: {
      booking_days: days,
      booking_start: start,
      booking_end: end,
      booking_time_zone: body.booking_time_zone,
      booking_notice_hours: notice,
      booking_gap_minutes: gap,
      block_federal_holidays: body.block_federal_holidays === true,
      reminders_enabled: body.reminders_enabled === true,
      reminder_first_hours: first,
      reminder_second_hours: second,
      followup_enabled: body.followup_enabled === true,
      followup_first_days: f[0]!,
      followup_second_days: f[1]!,
      followup_third_days: f[2]!,
      missed_enabled: body.missed_enabled === true,
      missed_send_time: missedTime,
      proposal_reminders_enabled: body.proposal_reminders_enabled === true,
      proposal_first_days: p[0]!,
      proposal_second_days: p[1]!,
      proposal_alert_days: p[2]!,
      default_payment_terms: terms,
      default_deposit_percent: percent,
      default_payment_count: count,
      payment_reminders_enabled: body.payment_reminders_enabled === true,
      payment_reminder_days: remind,
      payment_overdue_days: overdue,
      meta_pixel_id: pixel || null,
      google_tag_id: tag || null,
    },
  };
}
