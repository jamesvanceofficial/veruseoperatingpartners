"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input } from "@/shared/ui/FormField";
import type { DayOff } from "./daysOff";

const show = (date: string) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric", year: "numeric" }).format(new Date(`${date}T00:00:00Z`));

/** Dates the booking page never offers. Each change saves by itself. */
export function DaysOffPanel({ days }: { days: DayOff[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(method: "POST" | "DELETE", body: Record<string, string>): Promise<boolean> {
    setBusy(true);
    setError(null);
    const res = await fetch("/api/settings/days-off", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (res?.ok) router.refresh();
    else setError((await res?.json().catch(() => null))?.error ?? "That didn't save. Check your connection and try again.");
    setBusy(false);
    return Boolean(res?.ok);
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="max-w-2xl">
        <h2 className="text-[13.5px] font-semibold text-[var(--cream)]">Days off</h2>
        <p className="text-[12px] text-[var(--muted)]">No calls are offered on these dates. Calls already booked on them stay booked.</p>
      </div>
      {days.length ? (
        <ul className="flex flex-col divide-y divide-[var(--hairline)]">
          {days.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-4 py-2">
              <span className="text-[13px] text-[var(--cream)]">{d.starts_on === d.ends_on ? show(d.starts_on) : `${show(d.starts_on)} to ${show(d.ends_on)}`}</span>
              <Button type="button" variant="ghost" disabled={busy} aria-label={`Remove ${show(d.starts_on)}`} onClick={() => send("DELETE", { id: d.id })}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-[12.5px] text-[var(--muted)]">No days off added.</p>
      )}
      <form
        className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-5"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          if (await send("POST", { starts_on: String(data.get("starts_on")), ends_on: String(data.get("ends_on")) })) form.reset();
        }}
      >
        <FormField label="Date" htmlFor="starts_on">
          <Input id="starts_on" name="starts_on" type="date" required />
        </FormField>
        <FormField label="Last day (if a range)" htmlFor="ends_on">
          <Input id="ends_on" name="ends_on" type="date" />
        </FormField>
        <Button type="submit" loading={busy} className="justify-self-start">
          Add
        </Button>
      </form>
      <p role="status" className="text-[12px] text-[var(--red)] empty:hidden">
        {error}
      </p>
    </Card>
  );
}
