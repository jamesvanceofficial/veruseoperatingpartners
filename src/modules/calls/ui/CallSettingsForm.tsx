"use client";

import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";
import type { CallSettings } from "../calls";

/** The owner's own choices for calls. */
export function CallSettingsForm({ settings: s, problem, address }: { settings: CallSettings; problem: string | null; address: string }) {
  const { busy, message, run } = useAction();
  const tick = (name: "record_on" | "notice_on", label: string, note: string) => (
    <label className="flex min-h-11 items-start gap-3 text-[14.5px]">
      <input type="checkbox" name={name} defaultChecked={s[name]} className="mt-1 h-4 w-4 accent-[var(--mark)]" />
      <span>
        <span className="font-medium text-[var(--text)]">{label}</span>
        <span className="block text-[14px] text-[var(--muted)]">{note}</span>
      </span>
    </label>
  );
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-[17px] font-semibold">Phone calls</h3>
        <Badge tone={problem ? "neutral" : "green"}>{problem ? "Off" : "Ready"}</Badge>
      </div>
      <p className="max-w-[80ch] text-[14px] text-[var(--muted)]">{problem ?? "The Call button rings your phone first, then connects the business."}</p>
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          const d = new FormData(e.currentTarget);
          void run("save", "PATCH", "/api/calls/settings", { my_phone: d.get("my_phone"), twilio_number: d.get("twilio_number"), record_on: d.has("record_on"), notice_on: d.has("notice_on") }, () => "Saved.");
        }}
      >
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormField label="Your own phone number" htmlFor="my_phone" hint="It rings first on every call.">
            <Input id="my_phone" name="my_phone" type="tel" autoComplete="off" defaultValue={s.my_phone ?? ""} />
          </FormField>
          <FormField label="Your Twilio number" htmlFor="twilio_number" hint="What people see when you call them.">
            <Input id="twilio_number" name="twilio_number" type="tel" autoComplete="off" defaultValue={s.twilio_number ?? ""} />
          </FormField>
        </div>
        {tick("record_on", "Record calls", "Keeps the recording and writes down what was said. Only VERUS staff can play it.")}
        {tick("notice_on", "Play a short notice that the call may be recorded", "They hear it before you are connected. Some states require everyone on a call to know it is recorded.")}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" loading={busy === "save"}>Save</Button>
          <ActionMessage message={message} />
        </div>
      </form>
      <div className="flex flex-col gap-1 text-[14px] text-[var(--muted)]">
        <p>For incoming calls: in Twilio, open your number, and under &ldquo;A call comes in&rdquo; choose Webhook, HTTP POST, and paste this address.</p>
        <code className="break-all text-[var(--text)]">{address}</code>
      </div>
    </Card>
  );
}
