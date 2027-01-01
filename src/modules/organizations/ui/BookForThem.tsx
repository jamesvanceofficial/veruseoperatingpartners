"use client";

import { useState } from "react";
import { formatDateTime } from "@/shared/format";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { FormField, Select } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";

/** Picks an open time for a lead. They get the same invite as if they had booked it. */
export function BookForThem({ leadId, email }: { leadId: string; email: string }) {
  const { busy, message, run } = useAction();
  const [slots, setSlots] = useState<string[] | null>(null);
  const url = `/api/leads/${leadId}/book`;
  async function open() {
    const got = await run<{ slots: string[] }>("open", "POST", url);
    if (got.ok) setSlots(got.data.slots);
  }
  return (
    <div className={slots ? "flex w-full flex-col gap-2" : "flex flex-col gap-2"}>
      {!slots ? (
        <Button type="button" loading={busy === "open"} onClick={open}>Book the call for them</Button>
      ) : slots.length ? (
        <form
          className="flex flex-col gap-3 rounded-[14px] border border-[var(--hairline-strong)] p-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const startsAt = String(new FormData(e.currentTarget).get("startsAt"));
            if ((await run("book", "POST", url, { startsAt }, () => `Booked for ${formatDateTime(startsAt)}.`)).ok) setSlots(null);
          }}
        >
          <FormField label="Open times" htmlFor="startsAt" hint={`The invite goes to ${email}.`}>
            <Select id="startsAt" name="startsAt" className="sm:max-w-[360px]">
              {slots.map((s) => (
                <option key={s} value={s}>{formatDateTime(s)}</option>
              ))}
            </Select>
          </FormField>
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" loading={busy === "book"}>Book it and send the invite</Button>
            <Button type="button" onClick={() => setSlots(null)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <p className="text-[14px] text-[var(--muted)]">No open times in the next two weeks. Change your hours in Settings.</p>
      )}
      <ActionMessage message={message} />
    </div>
  );
}
