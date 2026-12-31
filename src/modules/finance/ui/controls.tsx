"use client";

import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input } from "@/shared/ui/FormField";
import { SaveSelect } from "@/shared/ui/SaveSelect";
import { useAction } from "@/shared/ui/useAction";
import type { Line } from "../rules";

export function RemoveButton({ kind, id, what }: { kind: "costs" | "outside-clients" | "revenue"; id: string; what: string }) {
  const { busy, message, run } = useAction();
  return (
    <span className="inline-flex flex-col">
      <button type="button" disabled={busy !== null} onClick={() => window.confirm(`Delete ${what}? It also disappears from every past month.`) && void run("delete", "DELETE", `/api/finance/${kind}/${id}`)} className="focus-ring min-h-9 rounded-[8px] text-[14px] text-[var(--muted)] hover:text-[var(--red)] max-lg:min-h-11">
        Delete
      </button>
      <ActionMessage message={message} />
    </span>
  );
}

/** One month of a client who pays another way: did the money come? */
export function MonthMark({ clientId, month, due, today, status, label }: { clientId: string; month: string; due: string; today: string; status: "received" | "missed" | null; label: string }) {
  const { busy, message, run } = useAction();
  const [on, setOn] = useState(due < today ? due : today);
  const mark = (next: "received" | "missed" | "clear") => void run(next, "POST", "/api/finance/months", { client_id: clientId, month, status: next, received_on: on });
  return (
    <div className="flex flex-wrap items-center gap-2">
      {status !== "received" ? (
        <>
          <Input type="date" aria-label={`Day the ${label} payment arrived`} value={on} max={today} onChange={(e) => setOn(e.target.value)} className="w-[160px]!" />
          <Button type="button" variant="secondary" loading={busy === "received"} onClick={() => mark("received")}>Received</Button>
        </>
      ) : null}
      {status === null ? <Button type="button" variant="ghost" loading={busy === "missed"} onClick={() => mark("missed")}>Missed</Button> : null}
      {status !== null ? <Button type="button" variant="ghost" loading={busy === "clear"} onClick={() => mark("clear")}>Undo</Button> : null}
      <ActionMessage message={message} />
    </div>
  );
}

export function DismissBill({ billKey, name }: { billKey: string; name: string }) {
  const { busy, message, run } = useAction();
  return (
    <>
      <Button type="button" variant="ghost" loading={busy === "dismiss"} aria-label={`Dismiss ${name}`} onClick={() => void run("dismiss", "POST", "/api/finance/bills", { key: billKey })}>Dismiss</Button>
      <ActionMessage message={message} />
    </>
  );
}

export function CampaignLine({ id, name, lineId, lines }: { id: string; name: string; lineId: string; lines: { value: string; label: string }[] }) {
  return <SaveSelect label={`Business line of ${name}`} value={lineId} options={lines} url={`/api/finance/campaigns/${id}`} body={(line_id) => ({ line_id })} />;
}

type Product = { id: string; name: string };
function LineRow({ line, products }: { line: Line | null; products: Product[] }) {
  const { busy, message, run } = useAction();
  const key = line?.id ?? "new";
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const el = e.currentTarget;
        const data = new FormData(el);
        const done = await run("save", line ? "PATCH" : "POST", `/api/finance/lines${line ? `/${line.id}` : ""}`, { name: data.get("name"), stripe_product_ids: data.getAll("product") }, () => "Saved.");
        if (done.ok && !line) el.reset();
      }}
      className="flex flex-col gap-3 border-t border-[var(--hairline)] pt-5"
    >
      <div className="max-w-md">
        <FormField label={line ? "Name" : "New business line"} htmlFor={`line-${key}`}>
          <Input id={`line-${key}`} name="name" required maxLength={80} defaultValue={line?.name ?? ""} />
        </FormField>
      </div>
      {line?.role === "clients" ? <p className="text-[14px] text-[var(--muted)]">Everything no other line claims counts here: client subscriptions, build payments and Stripe&apos;s own account fees.</p> : null}
      {line?.role === "product_plans" ? <p className="text-[14px] text-[var(--muted)]">Subscriptions people buy online for themselves count here.</p> : null}
      {products.length ? (
        <details>
          <summary className="focus-ring min-h-11 cursor-pointer rounded-[8px] py-2.5 text-[14px] text-[var(--muted)]">Stripe products that always count on this line{line?.stripe_product_ids.length ? ` (${line.stripe_product_ids.length})` : ""}</summary>
          <div className="flex flex-col">
            {products.map((p) => (
              <label key={p.id} className="flex min-h-11 items-center gap-3 text-[14px] text-[var(--text)]">
                <input type="checkbox" name="product" value={p.id} defaultChecked={line?.stripe_product_ids.includes(p.id)} className="h-4 w-4 accent-[var(--mark)]" />
                {p.name}
              </label>
            ))}
          </div>
        </details>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="secondary" loading={busy === "save"}>{line ? "Save" : "Add business line"}</Button>
        <ActionMessage message={message} />
      </div>
    </form>
  );
}

export function BusinessLinesPanel({ lines, products }: { lines: Line[]; products: Product[] }) {
  return (
    <div id="business-lines" className="scroll-mt-24">
      <Card className="flex flex-col gap-5">
        <div className="max-w-2xl">
          <h2 className="text-[17px] font-semibold text-[var(--text)]">Business lines</h2>
          <p className="text-[14px] text-[var(--muted)]">Every amount in Finance belongs to one of these.</p>
        </div>
        {lines.map((l) => <LineRow key={l.id} line={l} products={products} />)}
        <LineRow line={null} products={products} />
      </Card>
    </div>
  );
}
