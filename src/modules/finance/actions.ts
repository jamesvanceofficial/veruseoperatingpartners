// Server-only. Every change the Finance screens can make. The owner only: the
// routes check that before any of this runs. Nothing here talks to Stripe or Meta.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isUuid } from "@/modules/automation/leads";
import { amount, day, firstProblem, isCalendarDate, text } from "@/shared/validate";
import { COMMON_BILLS, COST_CATEGORIES, dueMonths, easternDay, lineFor, type Line, type OutsideClient, type Repeats } from "./rules";
import { allRows } from "./rows";

export class FinanceError extends Error {}
export type Body = Record<string, unknown>;
type Values = Record<string, unknown>;

const words = (b: Body, key: string, max: number): string | null => (typeof b[key] === "string" && (b[key] as string).trim() ? (b[key] as string).trim().slice(0, max) : null);
const check = (b: Body, rules: Parameters<typeof firstProblem>[1]) => {
  const wrong = firstProblem(b, rules);
  if (wrong) throw new FinanceError(wrong);
};
const dollars = (v: unknown) => Math.round(Number(v) * 100) / 100;
const positive = (b: Body, key: string, label: string) => {
  check({ [key]: b[key] ?? "" }, { [key]: amount(label, { required: true, max: 10_000_000 }) });
  if (dollars(b[key]) <= 0) throw new FinanceError(`${label} has to be more than zero.`);
  return dollars(b[key]);
};
const date = (b: Body, key: string, label: string, required = true): string | null => {
  check({ [key]: b[key] ?? "" }, { [key]: day(label, { required }) });
  return (b[key] as string) || null;
};
const name = (b: Body, key: string, label: string, max = 120) => {
  check({ [key]: b[key] ?? "" }, { [key]: text(label) });
  return words(b, key, max)!;
};

async function lineId(admin: SupabaseClient, b: Body): Promise<string> {
  if (!isUuid(b.line_id)) throw new FinanceError("Choose a business line.");
  const { data, error } = await admin.from("business_lines").select("id").eq("id", b.line_id).maybeSingle();
  if (error) throw error;
  if (!data) throw new FinanceError("That business line is no longer there. Reload the page.");
  return data.id as string;
}
async function orgId(admin: SupabaseClient, b: Body, required: boolean): Promise<string | null> {
  if (!b.org_id && !required) return null;
  if (!isUuid(b.org_id)) throw new FinanceError("Choose a business.");
  const { data, error } = await admin.from("organizations").select("id").eq("id", b.org_id).maybeSingle();
  if (error) throw error;
  if (!data) throw new FinanceError("That business is no longer there. Reload the page.");
  return data.id as string;
}
const inOrder = (start: string, end: string | null) => {
  if (end && end < start) throw new FinanceError("The end date can't be before the start date.");
  return end;
};

const READ: Record<string, { table: string; values: (admin: SupabaseClient, b: Body) => Promise<Values> }> = {
  costs: {
    table: "finance_costs",
    values: async (admin, b) => {
      if (!COST_CATEGORIES.includes(b.category as (typeof COST_CATEGORIES)[number])) throw new FinanceError("Choose a category.");
      if (!["monthly", "yearly", "once"].includes(b.repeats as string)) throw new FinanceError("Choose how often it is paid.");
      const start = date(b, "start_date", b.repeats === "once" ? "The date" : "The start date")!;
      return { name: name(b, "name", "The name"), category: b.category, repeats: b.repeats as Repeats, amount: positive(b, "amount", "The amount"), start_date: start, end_date: b.repeats === "once" ? null : inOrder(start, date(b, "end_date", "The end date", false)), line_id: await lineId(admin, b), org_id: await orgId(admin, b, false), notes: words(b, "notes", 2000) };
    },
  },
  "outside-clients": {
    table: "outside_clients",
    values: async (admin, b) => {
      const start = date(b, "start_date", "The start date")!;
      return { org_id: await orgId(admin, b, true), line_id: await lineId(admin, b), monthly_amount: positive(b, "monthly_amount", "The monthly amount"), start_date: start, end_date: inOrder(start, date(b, "end_date", "The end date", false)), payment_method: name(b, "payment_method", "How they pay"), notes: words(b, "notes", 2000) };
    },
  },
  revenue: {
    table: "other_revenue",
    values: async (admin, b) => {
      const on = date(b, "received_on", "The date")!;
      if (on > easternDay(new Date())) throw new FinanceError("The date can't be in the future: this is for money you have received.");
      return { received_on: on, description: name(b, "description", "What it was for", 200), amount: positive(b, "amount", "The amount"), line_id: await lineId(admin, b), org_id: await orgId(admin, b, false), payment_method: words(b, "payment_method", 120), notes: words(b, "notes", 2000) };
    },
  },
  lines: {
    table: "business_lines",
    values: async (_admin, b) => ({ name: name(b, "name", "The name", 80), stripe_product_ids: [...new Set((Array.isArray(b.stripe_product_ids) ? b.stripe_product_ids : []).filter((p): p is string => typeof p === "string" && /^prod_\w+$/.test(p)))] }),
  },
};
const kindOf = (kind: string) => {
  const k = Object.hasOwn(READ, kind) ? READ[kind] : null;
  if (!k) throw new FinanceError("That isn't something Finance can save.");
  return k;
};
const saved = (error: { code?: string } | null) => {
  if (error?.code === "23505") throw new FinanceError("There is already a business line with that name.");
  if (error) throw error;
};

export async function createItem(admin: SupabaseClient, kind: string, body: Body, by: string): Promise<{ id: string }> {
  if (kind === "bills") return dismissBill(admin, body);
  if (kind === "months") return markMonth(admin, body, by);
  const k = kindOf(kind);
  const values = await k.values(admin, body);
  const { data, error } = await admin.from(k.table).insert({ ...values, ...(kind === "lines" ? {} : { created_by: by }) }).select("id").single();
  saved(error);
  if (kind === "lines") await reassignLines(admin);
  return { id: data!.id as string };
}

export async function updateItem(admin: SupabaseClient, kind: string, id: string, body: Body): Promise<{ id: string }> {
  if (kind === "campaigns") return moveCampaign(admin, id, body);
  const k = kindOf(kind);
  if (!isUuid(id)) throw new FinanceError("It's no longer there. Reload the page.");
  const values = await k.values(admin, body);
  if (kind === "outside-clients") values.org_id = undefined; // whose it is never changes; its months belong to it
  const { data, error } = await admin.from(k.table).update({ ...values, ...(kind === "revenue" ? {} : { updated_at: new Date().toISOString() }) }).eq("id", id).select("id");
  saved(error);
  if (!data?.length) throw new FinanceError("It's no longer there. Reload the page.");
  if (kind === "lines") await reassignLines(admin);
  return { id };
}

/** Costs, outside clients and one-off revenue typed in by hand. Never a line: amounts belong to it. */
export async function deleteItem(admin: SupabaseClient, kind: string, id: string): Promise<{ id: string }> {
  if (!["costs", "outside-clients", "revenue"].includes(kind) || !isUuid(id)) throw new FinanceError("That can't be deleted.");
  const { error } = await admin.from(READ[kind].table).delete().eq("id", id);
  if (error) throw error;
  return { id };
}

/** Received, missed, or back to not marked. The amount is this client's price on that day, kept with the month. */
async function markMonth(admin: SupabaseClient, b: Body, by: string): Promise<{ id: string }> {
  if (!isUuid(b.client_id) || typeof b.month !== "string" || !/^\d{4}-\d{2}$/.test(b.month)) throw new FinanceError("Choose a month.");
  const { data, error } = await admin.from("outside_clients").select("*").eq("id", b.client_id).maybeSingle();
  if (error) throw error;
  if (!data) throw new FinanceError("That client is no longer there. Reload the page.");
  const client = data as OutsideClient;
  const today = easternDay(new Date());
  if (!dueMonths(client, [], today).some((m) => m.month === b.month)) throw new FinanceError("No payment was due that month.");
  const month = `${b.month}-01`;
  if (b.status === "clear") {
    const { error: clearError } = await admin.from("outside_client_months").delete().eq("outside_client_id", client.id).eq("month", month);
    if (clearError) throw clearError;
    return { id: client.id };
  }
  if (b.status !== "received" && b.status !== "missed") throw new FinanceError("Mark it received or missed.");
  const on = b.status === "received" ? (b.received_on ?? today) : null;
  if (on !== null && (!isCalendarDate(on) || on > today)) throw new FinanceError("The day it arrived has to be a real date, today or earlier.");
  const { error: markError } = await admin.from("outside_client_months").upsert({ outside_client_id: client.id, month, status: b.status, amount: Number(client.monthly_amount), received_on: on, marked_by: by, marked_at: new Date().toISOString() }, { onConflict: "outside_client_id,month" });
  if (markError) throw markError;
  return { id: client.id };
}

async function dismissBill(admin: SupabaseClient, b: Body): Promise<{ id: string }> {
  const bill = COMMON_BILLS.find((x) => x.key === b.key);
  if (!bill) throw new FinanceError("That suggestion is no longer there.");
  const { error } = await admin.from("finance_dismissed_bills").upsert({ key: bill.key }, { onConflict: "key", ignoreDuplicates: true });
  if (error) throw error;
  return { id: bill.key };
}

async function moveCampaign(admin: SupabaseClient, id: string, b: Body): Promise<{ id: string }> {
  const { error } = await admin.from("meta_campaigns").update({ line_id: await lineId(admin, b) }).eq("id", id);
  if (error) throw error;
  return { id };
}

/** After a line's products change, every stored payment moves to where it now belongs. */
async function reassignLines(admin: SupabaseClient): Promise<void> {
  const [lines, rows] = await Promise.all([allRows<Line>(admin, "business_lines", "*", "created_at,id"), allRows<{ id: string; product_ids: string[]; is_product_plan: boolean; line_id: string }>(admin, "stripe_payments", "id, product_ids, is_product_plan, line_id", "id")]);
  const moves = new Map<string, string[]>();
  for (const r of rows) {
    const to = lineFor({ productIds: r.product_ids, isProductPlan: r.is_product_plan }, lines);
    if (to !== r.line_id) moves.set(to, [...(moves.get(to) ?? []), r.id]);
  }
  for (const [to, ids] of moves) for (let i = 0; i < ids.length; i += 200) {
    const { error } = await admin.from("stripe_payments").update({ line_id: to }).in("id", ids.slice(i, i + 200));
    if (error) throw error;
  }
}
