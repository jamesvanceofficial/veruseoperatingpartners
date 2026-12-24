"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveChange } from "@/shared/ui/SaveSelect";
import { Badge } from "@/shared/ui/Badge";
import { formatCurrency, formatDate } from "@/shared/format";
import type { SubscriptionLineItem } from "./types";
import { ownerToday } from "@/shared/ownerTime";

function LineItemRow({ item, subscriptionId, canEdit }: { item: SubscriptionLineItem; subscriptionId: string; canEdit: boolean }) {
  const router = useRouter();
  const [price, setPrice] = useState(String(item.monthly_price));
  const [quantity, setQuantity] = useState(String(item.quantity));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const active = item.end_date === null;

  async function run(method: "PATCH" | "DELETE", patch?: Record<string, unknown>) {
    setSaving(true);
    setError(null);
    const problem = await saveChange(`/api/subscriptions/${subscriptionId}/line-items/${item.id}`, method, patch);
    setSaving(false);
    if (problem) {
      setError(problem);
      setPrice(String(item.monthly_price));
      setQuantity(String(item.quantity));
    } else {
      router.refresh();
    }
  }

  async function handleEnd() {
    if (!window.confirm(`End "${item.description}"? It will stop counting toward monthly revenue immediately.`)) return;
    await run("PATCH", { endDate: ownerToday() });
  }

  async function handleRemove() {
    if (!window.confirm(`Remove "${item.description}" entirely? This deletes it, including its billing history. Use "End" instead to just stop it going forward.`)) return;
    await run("DELETE");
  }

  /** An emptied box goes to the server as blank, so it's refused in words instead of being saved as $0. */
  const typed = (v: string) => (v.trim() === "" ? "" : Number(v));

  return (
    <tr>
      <td data-label="Description">
        <span className="block text-[var(--text)]">{item.description}</span>
        <span className="block text-[13px] text-[var(--muted)]">
          {item.item_type.replace("_", " ")}, {item.revenue_category}
        </span>
        {error ? (
          <span role="alert" className="block text-[13px] text-[var(--red)]">
            {error}
          </span>
        ) : null}
      </td>
      <td data-label="Monthly price" className="text-right">
        {canEdit ? (
          <input
            type="number"
            aria-label={`Monthly price of ${item.description}`}
            step="0.01"
            min={0}
            value={price}
            disabled={saving}
            onChange={(e) => setPrice(e.target.value)}
            onBlur={() => price !== String(item.monthly_price) && run("PATCH", { monthlyPrice: typed(price) })}
            className="field-control w-28 px-2 py-1 text-right"
          />
        ) : (
          formatCurrency(item.monthly_price)
        )}
      </td>
      <td data-label="Quantity" className="text-right">
        {canEdit ? (
          <input
            type="number"
            aria-label={`Quantity of ${item.description}`}
            min={0}
            value={quantity}
            disabled={saving}
            onChange={(e) => setQuantity(e.target.value)}
            onBlur={() => quantity !== String(item.quantity) && run("PATCH", { quantity: typed(quantity) })}
            className="field-control w-20 px-2 py-1 text-right"
          />
        ) : (
          item.quantity
        )}
      </td>
      <td data-label="Total" className="text-right font-tabular">
        {formatCurrency(Number(price) * Number(quantity))}
      </td>
      <td data-label="Started">{formatDate(item.start_date)}</td>
      <td data-label="Status">{active ? <Badge tone="green">Active</Badge> : <Badge tone="neutral">Ended {formatDate(item.end_date)}</Badge>}</td>
      {canEdit ? (
        <td data-label="Change" className="text-right">
          <span className="flex items-center justify-end gap-2">
            {active ? (
              <button type="button" onClick={handleEnd} disabled={saving} className="btn btn-ghost">
                End
              </button>
            ) : null}
            <button type="button" onClick={handleRemove} disabled={saving} className="btn btn-ghost">
              Remove
            </button>
          </span>
        </td>
      ) : null}
    </tr>
  );
}

const HEAD: [string, string][] = [["Description", "text-left"], ["Monthly price", "text-right"], ["Quantity", "text-right"], ["Total", "text-right"], ["Started", "text-left"], ["Status", "text-left"]];

/** `canEdit` is VERUS staff only: a client sees the same lines as plain text. */
export function LineItemsTable({ lineItems, subscriptionId, canEdit }: { lineItems: SubscriptionLineItem[]; subscriptionId: string; canEdit: boolean }) {
  if (lineItems.length === 0) return <p className="text-[14px] text-[var(--muted)]">{canEdit ? "No line items yet. Add the first one below." : "No line items yet."}</p>;
  return (
    <div className="glass-panel data-table-wrap">
      <table className="data-table">
        <thead>
          <tr>
            {HEAD.map(([label, align]) => (
              <th key={label} scope="col" className={`section-label ${align}`}>
                {label}
              </th>
            ))}
            {canEdit ? (
              <th scope="col" className="section-label text-right">
                Change
              </th>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {lineItems.map((li) => (
            <LineItemRow key={`${li.id}:${li.monthly_price}:${li.quantity}`} item={li} subscriptionId={subscriptionId} canEdit={canEdit} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
