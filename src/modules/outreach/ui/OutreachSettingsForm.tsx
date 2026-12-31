"use client";

import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";
import type { OutreachLimits } from "../settings";

const FIELDS: { key: keyof OutreachLimits; label: string; hint?: string; step: string; min: string; max: number }[] = [
  { key: "daily_start", label: "Emails a day to start", step: "1", min: "1", max: 500 },
  { key: "weekly_step", label: "More each week", step: "1", min: "0", max: 500 },
  { key: "daily_max", label: "At most a day", step: "1", min: "1", max: 500 },
  { key: "bounce_pause_percent", label: "Pause above this share bounced (%)", step: "0.01", min: "0.01", max: 100 },
  { key: "complaint_pause_percent", label: "Pause above this share reported as spam (%)", step: "0.01", min: "0.01", max: 100 },
];

export function OutreachSettingsForm({ settings }: { settings: OutreachLimits }) {
  const { busy, message, run } = useAction();
  return (
    <form
      id="outreach"
      onSubmit={(e) => {
        e.preventDefault();
        void run("save", "PATCH", "/api/outreach/settings", Object.fromEntries(new FormData(e.currentTarget)), () => "Saved.");
      }}
    >
      <Card className="flex flex-col gap-5">
        <div className="max-w-2xl">
          <h2 className="text-[17px] font-semibold text-[var(--text)]">Outreach</h2>
          <p className="text-[14px] text-[var(--muted)]">How many outreach emails may go out a day, and when a campaign pauses by itself. The shares are of its last 200 emails. Emails go out on weekdays from 9:00 AM to 4:00 PM Eastern, never on a federal holiday.</p>
        </div>
        <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FIELDS.map((f) => (
            <FormField key={f.key} label={f.label} htmlFor={f.key}>
              <Input id={f.key} name={f.key} type="number" required step={f.step} min={f.min} max={f.max} defaultValue={String(settings[f.key])} />
            </FormField>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" loading={busy === "save"}>
            Save outreach settings
          </Button>
          <ActionMessage message={message} />
        </div>
      </Card>
    </form>
  );
}
