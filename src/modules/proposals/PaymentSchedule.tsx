import { formatDate, formatMoney } from "@/shared/format";
import { ownerToday } from "@/shared/ownerTime";
import { Badge, type Tone } from "@/shared/ui/Badge";
import { PaidButton } from "./PaidButton";
import { paymentState, type PaymentState } from "./paymentPlan";
import type { ClientPayment } from "./schedule";

const TONE: Record<PaymentState, Tone> = { paid: "green", overdue: "red", soon: "yellow", later: "neutral" };

/** A client's payments: amount, date, paid or due. `staff` adds the hand controls and where a payment was seen. */
export function PaymentSchedule({ payments, staff }: { payments: Pick<ClientPayment, "id" | "label" | "amount" | "due_date" | "due_note" | "paid_on" | "paid_source">[]; staff?: boolean }) {
  const today = ownerToday();
  return (
    <ul className="flex flex-col divide-y divide-[var(--hairline)]">
      {payments.map((p) => {
        const state = paymentState(p, today);
        const due = p.due_date ? `Due ${formatDate(p.due_date)}` : `Due ${(p.due_note ?? "later").toLowerCase()}`;
        return (
          <li key={p.id} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2.5">
            <span className="min-w-0">
              <span className="text-[15px] font-medium text-[var(--text)]">{p.label}: {formatMoney(Number(p.amount))}</span>
              <span className="block text-[14px] text-[var(--muted)]">
                {due}
                {p.paid_on ? `. Paid ${formatDate(p.paid_on)}${staff ? (p.paid_source === "stripe" ? ", seen in Stripe" : ", marked by hand") : ""}` : ""}
              </span>
            </span>
            <span className="flex flex-wrap items-center gap-3">
              <Badge tone={TONE[state]}>{state === "paid" ? "Paid" : state === "overdue" ? "Overdue" : "Due"}</Badge>
              {staff ? <PaidButton id={p.id} paid={Boolean(p.paid_on)} label={`${p.label}, ${formatMoney(Number(p.amount))}`} /> : null}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
