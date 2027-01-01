// Server-only. Clients > Billing (Stage 70): every client, how they pay and what is next, from v_billing.
import type { SupabaseClient } from "@supabase/supabase-js";
import { readPage, searchWords, type Paged } from "@/shared/paging";

export const PAYMENT_TYPES = ["monthly", "one_time", "plan"] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];
export const PAYMENT_TYPE_LABELS: Record<PaymentType, string> = { monthly: "Monthly", one_time: "One-time", plan: "Deposit then payments" };
export const BILLING_STATES = ["paid", "due", "overdue"] as const;
export type BillingState = (typeof BILLING_STATES)[number];
export const BILLING_STATE_LABELS: Record<BillingState, string> = { paid: "Paid", due: "Due", overdue: "Overdue" };

export type BillingRow = {
  org_id: string; name: string; chosen_type: PaymentType | null; kind: PaymentType | null; outside: boolean;
  /** What the next payment is, or the whole price once it is paid. null: nothing is set up. */
  amount: number | null;
  /** Set beside a plan or one-time price when they also pay every month. */
  monthly: number | null;
  next_due: string | null; state: BillingState | null;
  /** The amount is money only the owner sees. */
  hidden: boolean;
};

/** `admin`: the view can only be read by the server. What a client pays outside Stripe is the owner's to see. */
export async function listBilling(admin: SupabaseClient, f: { q?: string; kind?: string; state?: string; page: number }, owner: boolean): Promise<Paged<BillingRow>> {
  const paged = await readPage<Omit<BillingRow, "hidden">>(() => {
    let q = admin.from("v_billing").select("org_id, name, chosen_type, kind, outside, amount, monthly, next_due, state", { count: "exact" }).eq("is_demo", false);
    const words = searchWords(f.q);
    if (words) q = q.ilike("search", `%${words}%`);
    if (f.kind) q = f.kind === "none" ? q.is("kind", null) : q.eq("kind", f.kind);
    if (f.state) q = q.eq("state", f.state);
    return q.order("next_due", { nullsFirst: false }).order("name").order("org_id");
  }, f.page);
  const num = (n: number | null) => (n === null ? null : Number(n));
  return {
    ...paged,
    rows: paged.rows.map((r) => {
      const hidden = r.outside && !owner;
      return { ...r, hidden, amount: hidden ? null : num(r.amount), monthly: hidden ? null : num(r.monthly) };
    }),
  };
}
