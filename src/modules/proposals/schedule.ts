// Server-only. What a client owes for their build (Stage 60): made when the
// proposal is accepted, chased by the background job, settled by the hourly
// Stripe sync or by hand. Reads Stripe, never writes to it.
import type { SupabaseClient } from "@supabase/supabase-js";
import { queueEmail } from "@/modules/automation/email";
import { nextSendTime } from "@/modules/automation/outcome";
import type { AutomationSettings } from "@/modules/automation/settings";
import { paymentReminder, staffPaymentOverdue } from "@/modules/automation/templates";
import { dateIn } from "@/modules/automation/time";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { stripeListAll } from "@/modules/stripe/client";
import { ownerToday, ownerZone } from "@/shared/ownerTime";
import { dueDateFor, dueWords, matchStripePayments, paymentStepsDue, planLines, planOf, type OwedPayment, type StripePayment } from "./paymentPlan";
import type { Proposal } from "./types";

const DAY = 86_400_000;
export type ClientPayment = {
  id: string;
  org_id: string;
  proposal_id: string;
  number: number;
  label: string;
  amount: number;
  due_date: string | null;
  due_note: string | null;
  signed_at: string;
  paid_on: string | null;
  paid_source: "stripe" | "staff" | null;
  marked_at: string | null;
  stripe_charge_id: string | null;
  ignored_charge_ids: string[];
};

/** The schedule of an accepted proposal, as signed. Safe to repeat: one that is already there is left alone. */
export async function ensureSchedule(admin: SupabaseClient, p: Proposal): Promise<void> {
  if (p.status !== "accepted" || !p.accepted_at) return;
  const { data, error } = await admin.from("client_payments").select("id").eq("proposal_id", p.id).limit(1);
  if (error) throw error;
  if (data?.length) return;
  const signedDay = dateIn(new Date(p.accepted_at), ownerZone());
  const rows = planLines(p.build_price === null ? null : Number(p.build_price), planOf(p)).map((l) => {
    const due = dueDateFor(p.payment_terms, l.number, signedDay);
    return { org_id: p.org_id, proposal_id: p.id, ...l, due_date: due, due_note: due ? null : dueWords(p.payment_terms, l.number), signed_at: p.accepted_at };
  });
  if (!rows.length) return;
  // Two runs at once: the second adds nothing.
  const { error: insertError } = await admin.from("client_payments").upsert(rows, { onConflict: "proposal_id,number", ignoreDuplicates: true });
  if (insertError) throw insertError;
}

/** Soonest first. */
export async function listPayments(supabase: SupabaseClient, by: { proposalId: string } | { orgId: string }): Promise<ClientPayment[]> {
  const query = supabase.from("client_payments").select("*");
  const { data, error } = await ("proposalId" in by ? query.eq("proposal_id", by.proposalId) : query.eq("org_id", by.orgId)).order("signed_at", { ascending: true }).order("number", { ascending: true });
  if (error) throw error;
  return (data ?? []) as ClientPayment[];
}

/**
 * Marked by hand. Unpaid also lets go of the Stripe payment that had settled
 * it, for good, or the next sync would mark it paid again. False when there is
 * no such payment.
 */
export async function setPaymentPaid(admin: SupabaseClient, id: string, paid: boolean, staffId: string | null): Promise<boolean> {
  const { data, error } = await admin.from("client_payments").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  const row = data as ClientPayment | null;
  if (!row) return false;
  if (Boolean(row.paid_on) === paid) return true;
  const patch = paid
    ? { paid_on: ownerToday(), paid_source: "staff", marked_at: new Date().toISOString(), marked_by: staffId }
    : { paid_on: null, paid_source: null, marked_at: null, marked_by: staffId, stripe_charge_id: null, ignored_charge_ids: row.stripe_charge_id ? [...row.ignored_charge_ids, row.stripe_charge_id] : row.ignored_charge_ids };
  const { error: saveError } = await admin.from("client_payments").update(patch).eq("id", id);
  if (saveError) throw saveError;
  await syncPackage(admin, row.proposal_id);
  return true;
}

/** The build package shows paid or unpaid too, so it follows the schedule. */
async function syncPackage(admin: SupabaseClient, proposalId: string): Promise<void> {
  const rows = await listPayments(admin, { proposalId });
  const at = (day: string | null | undefined) => (day ? `${day}T12:00:00.000Z` : null);
  const all = rows.length > 0 && rows.every((r) => r.paid_on);
  const last = rows.map((r) => r.paid_on ?? "").sort().at(-1);
  const { error } = await admin.from("build_packages").update({ deposit_paid_at: at(rows.find((r) => r.number === 0)?.paid_on), balance_paid_at: all ? at(last) : null }).eq("proposal_id", proposalId);
  if (error) throw error;
}

// ---------- reminders ----------

const staffUrl = (proposalId: string) => `${SITE_URL}/proposals/${proposalId}`;
type OpenPayment = ClientPayment & {
  proposal: Pick<Proposal, "status" | "client_name" | "client_email" | "company_name" | "monthly_payment_link" | "opportunity_id" | "share_token"> | null;
  organization: { is_demo: boolean; status: string } | null;
};
const OPEN = "*, proposal:proposals(status, client_name, client_email, company_name, monthly_payment_link, opportunity_id, share_token), organization:organizations(is_demo, status)";

/** Still owed on a signed proposal, by a real company. */
const stillOwed = (p: OpenPayment | null): p is OpenPayment & { proposal: NonNullable<OpenPayment["proposal"]> } => Boolean(p && !p.paid_on && p.due_date && p.proposal?.status === "accepted" && p.organization && !p.organization.is_demo);

/** For the background job. Goes out inside the same daytime hours as the missed-call email. */
export async function queuePaymentReminders(admin: SupabaseClient, s: AutomationSettings, now: number): Promise<void> {
  if (!s.payment_reminders_enabled || nextSendTime(new Date(now), s).getTime() > now) return;
  const today = dateIn(new Date(now), s.booking_time_zone);
  const until = new Date(Date.parse(today) + s.payment_reminder_days * DAY).toISOString().slice(0, 10);
  const { data, error } = await admin.from("client_payments").select(OPEN).is("paid_on", null).not("due_date", "is", null).lte("due_date", until).limit(500);
  if (error) throw error;
  for (const row of (data ?? []) as OpenPayment[]) {
    if (!stillOwed(row)) continue;
    const p = row.proposal;
    for (const step of paymentStepsDue(row, s, today)) {
      const common = { key: `${step}:${row.id}:${row.due_date}`, kind: step, orgId: row.org_id, opportunityId: p.opportunity_id };
      const about = { label: row.label, amount: Number(row.amount), dueDate: row.due_date! };
      if (step === "staff_payment_overdue") {
        const days = Math.round((Date.parse(today) - Date.parse(row.due_date!)) / DAY);
        await queueEmail(admin, { ...common, audience: "staff", expiresAt: new Date(now + 3 * DAY), content: staffPaymentOverdue({ ...about, company: p.company_name, days, clientEmail: p.client_email, url: staffUrl(row.proposal_id) }) });
      } else if (p.client_email && row.organization!.status === "active") {
        await queueEmail(admin, {
          ...common,
          audience: "client",
          to: p.client_email,
          expiresAt: new Date(now + DAY / 2),
          content: paymentReminder({ ...about, name: p.client_name ?? "", today: step === "payment_reminder_due", paymentUrl: p.monthly_payment_link, proposalUrl: p.share_token ? `${SITE_URL}/proposal/${p.share_token}` : null }),
        });
      }
    }
  }
}

/** Checked again right before a late or retried send. */
export async function paymentReminderStillApplies(admin: SupabaseClient, dedupeKey: string): Promise<boolean> {
  const [, id, dueDate] = dedupeKey.split(":");
  const { data, error } = await admin.from("client_payments").select(OPEN).eq("id", id).maybeSingle();
  if (error) throw error;
  const row = data as unknown as OpenPayment | null;
  return stillOwed(row) && row.due_date === dueDate;
}

// ---------- the dashboard ----------

export type PaymentAlert = { id: string; proposalId: string; company: string; label: string; amount: number; dueDate: string };

/** Unpaid and either late or due in the next 7 days, soonest first. Demo companies never show. */
export async function listPaymentAlerts(supabase: SupabaseClient): Promise<PaymentAlert[]> {
  const until = new Date(Date.parse(ownerToday()) + 7 * DAY).toISOString().slice(0, 10);
  const { data, error } = await supabase.from("client_payments").select("id, proposal_id, label, amount, due_date, organization:organizations!inner(name, is_demo)").eq("organization.is_demo", false).is("paid_on", null).not("due_date", "is", null).lte("due_date", until).order("due_date");
  if (error) throw error;
  return (data as unknown as { id: string; proposal_id: string; label: string; amount: number; due_date: string; organization: { name: string } }[]).map((r) => ({ id: r.id, proposalId: r.proposal_id, company: r.organization.name, label: r.label, amount: Number(r.amount), dueDate: r.due_date }));
}

// ---------- Stripe ----------

type Charge = {
  id: string;
  amount: number;
  amount_refunded: number;
  currency: string;
  created: number;
  paid: boolean;
  status: string;
  customer: { email?: string | null } | string | null;
  billing_details: { email: string | null } | null;
  receipt_email: string | null;
};

/** Money that really arrived, in dollars, and wasn't given back. */
export function receivedPayments(charges: Charge[]): StripePayment[] {
  return charges
    .filter((c) => c.status === "succeeded" && c.paid && c.currency === "usd" && !c.amount_refunded)
    .map((c) => ({
      id: c.id,
      cents: c.amount,
      at: c.created * 1000,
      emails: [...new Set([typeof c.customer === "object" ? c.customer?.email : null, c.billing_details?.email, c.receipt_email].flatMap((e) => (e?.trim() ? [e.trim().toLowerCase()] : [])))],
    }));
}

/** Part of the hourly sync, GET only: marks the scheduled payments that Stripe has received. `list` is swapped out in tests. */
export async function settleFromStripe(admin: SupabaseClient, list: (since: number) => Promise<Charge[]> = (since) => stripeListAll<Charge>("charges", { "created[gte]": since, expand: ["data.customer"] })): Promise<number> {
  const { data, error } = await admin.from("client_payments").select("*, organization:organizations(is_demo), proposal:proposals(client_email)");
  if (error) throw error;
  const rows = ((data ?? []) as (OwedPayment & { proposal_id: string; organization: { is_demo: boolean } | null; proposal: { client_email: string | null } | null })[]).filter((r) => !r.organization?.is_demo);
  const open = rows.filter((r) => !r.paid_on);
  if (!open.length) return 0; // nothing owed, so Stripe isn't asked

  const { data: contacts, error: contactsError } = await admin.from("contacts").select("org_id, email").in("org_id", [...new Set(rows.map((r) => r.org_id))]);
  if (contactsError) throw contactsError;
  const emails = new Map<string, Set<string>>();
  const add = (org: string, email: unknown) => typeof email === "string" && email.trim() && emails.set(org, (emails.get(org) ?? new Set()).add(email.trim().toLowerCase()));
  for (const c of contacts ?? []) add(c.org_id as string, c.email);
  for (const r of rows) add(r.org_id, r.proposal?.client_email);

  const since = Math.floor(Math.min(...open.map((r) => Date.parse(r.signed_at))) / 1000);
  let settled = 0;
  for (const m of matchStripePayments(receivedPayments(await list(since)), rows, emails)) {
    // Marked by hand already: only remember which Stripe payment it was.
    const patch = { stripe_charge_id: m.chargeId, ...(m.alreadyPaid ? {} : { paid_on: dateIn(new Date(m.at), ownerZone()), paid_source: "stripe", marked_at: new Date().toISOString(), marked_by: null }) };
    const query = admin.from("client_payments").update(patch).eq("id", m.paymentId).is("stripe_charge_id", null);
    const { data: saved, error: saveError } = await (m.alreadyPaid ? query : query.is("paid_on", null)).select("id");
    if (saveError) throw saveError;
    if (!saved?.length || m.alreadyPaid) continue;
    settled++;
    await syncPackage(admin, rows.find((r) => r.id === m.paymentId)!.proposal_id);
  }
  return settled;
}
