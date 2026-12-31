"use client";

import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input, Select, Textarea } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";
import type { AssistantForm } from "../settings";

const SWITCHES = ["web_on", "email_on", "text_on", "pickup_on"] as const;

function Switch({ name, label, on, note, state }: { name: string; label: string; on: boolean; note: string; state: { ok: boolean; text: string } }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-h-10 items-center gap-2.5 text-[15px] font-medium text-[var(--text)]">
          <input type="checkbox" name={name} defaultChecked={on} className="h-4 w-4 accent-[var(--mark)]" />
          {label}
        </label>
        <Badge tone={state.ok ? "green" : "neutral"}>{state.text}</Badge>
      </div>
      <p className="text-[14px] text-[var(--muted)]">{note}</p>
    </div>
  );
}

export function AssistantSettingsForm({ settings: s, models, hasKey, textProblem, repliesWork }: { settings: AssistantForm; models: { id: string; name: string }[]; hasKey: boolean; textProblem: string | null; repliesWork: boolean }) {
  const { busy, message, run } = useAction();
  const state = (on: boolean, problem: string | null) => (problem ? { ok: false, text: problem } : { ok: on, text: on ? "On" : "Off" });
  const noKey = hasKey ? null : "Waiting for the AI model key";
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        void run("save", "PATCH", "/api/assistant/settings", { ...Object.fromEntries(data), ...Object.fromEntries(SWITCHES.map((k) => [k, data.get(k) === "on"])) }, () => "Saved.");
      }}
    >
      <Card className="flex flex-col gap-5">
        <h2 className="text-[17px] font-semibold text-[var(--text)]">Channels</h2>
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Switch name="web_on" label="Website chat" on={s.web_on} state={state(s.web_on, noKey)} note="On /start, /scan, the result, /book and /contact." />
          <Switch name="email_on" label="Email follow-ups" on={s.email_on} state={state(s.email_on, noKey)} note="Short follow-ups to leads who haven't booked, never on a day of the day 1, 3 and 7 emails." />
          <Switch name="text_on" label="Texts" on={s.text_on} state={state(s.text_on, textProblem ? "Waiting for Twilio" : noKey)} note={textProblem ?? "Only to people who ticked the agreement after you switch this on, from 8 AM to 9 PM where they live."} />
          <Switch name="pickup_on" label="Unfinished assessment emails" on={s.pickup_on} state={state(s.pickup_on, null)} note="30 minutes after someone's last answer, and once more the next day. Works without the AI model." />
        </div>
      </Card>

      <Card className="flex flex-col gap-5">
        <h2 className="text-[17px] font-semibold text-[var(--text)]">Who it is</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormField label="Name" htmlFor="name" hint="It always says it is an AI assistant when someone asks.">
            <Input id="name" name="name" required maxLength={40} defaultValue={s.name} />
          </FormField>
          <FormField label="AI model" htmlFor="model" hint={models.length ? undefined : "The list of models shows once the key is saved."}>
            {models.length ? (
              <Select id="model" name="model" defaultValue={s.model}>
                {models.some((m) => m.id === s.model) ? null : <option value={s.model}>{s.model}</option>}
                {models.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            ) : (
              <Input id="model" name="model" required defaultValue={s.model} spellCheck={false} />
            )}
          </FormField>
        </div>
        <FormField label="Opening line, website chat" htmlFor="web_opening" hint="{name} becomes its name.">
          <Textarea id="web_opening" name="web_opening" rows={2} required maxLength={300} defaultValue={s.web_opening} />
        </FormField>
        <FormField label="Opening line, email" htmlFor="email_opening">
          <Textarea id="email_opening" name="email_opening" rows={2} required maxLength={300} defaultValue={s.email_opening} />
        </FormField>
        <FormField label="Opening line, text" htmlFor="text_opening" hint="{first} becomes their first name.">
          <Textarea id="text_opening" name="text_opening" rows={2} required maxLength={300} defaultValue={s.text_opening} />
        </FormField>
      </Card>

      <Card className="flex flex-col gap-5">
        <h2 className="text-[17px] font-semibold text-[var(--text)]">Follow-ups and handing over</h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <FormField label="Follow up on day" htmlFor="followup_days" hint="Days after their form, with commas between.">
            <Input id="followup_days" name="followup_days" required defaultValue={s.followup_days.join(", ")} />
          </FormField>
          <FormField label="Follow-ups at most" htmlFor="max_followups">
            <Input id="max_followups" name="max_followups" type="number" min={0} max={10} required defaultValue={s.max_followups} />
          </FormField>
          <FormField label="Hand over after" htmlFor="handoff_after" hint="Assistant messages without a booking.">
            <Input id="handoff_after" name="handoff_after" type="number" min={3} max={50} required defaultValue={s.handoff_after} />
          </FormField>
        </div>
        <FormField label="Also hand over when they write" htmlFor="handoff_words" hint="Words or phrases, with commas between. It already hands over when someone asks for you, is upset, or raises a legal, billing or contract matter.">
          <Input id="handoff_words" name="handoff_words" maxLength={500} defaultValue={s.handoff_words} />
        </FormField>
        <FormField label="Reply address" htmlFor="reply_address" hint={repliesWork ? "Working. Replies to the assistant and to outreach arrive in COMPASS." : "Empty: replies go to your own inbox. Paste the receiving address from Resend, then send one email to it. COMPASS starts using it once that email arrives."}>
          <Input id="reply_address" name="reply_address" type="email" defaultValue={s.reply_address ?? ""} />
        </FormField>
      </Card>

      <Card className="flex flex-col gap-5">
        <div>
          <h2 className="text-[17px] font-semibold text-[var(--text)]">Daily limits</h2>
          <p className="text-[14px] text-[var(--muted)]">When one is reached the assistant stays quiet until midnight, and you get one email.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <FormField label="AI model cost a day, in dollars" htmlFor="daily_cost_cap">
            <Input id="daily_cost_cap" name="daily_cost_cap" type="number" step="0.01" min="0.01" max={500} required defaultValue={s.daily_cost_cap} />
          </FormField>
          <FormField label="Assistant messages a day" htmlFor="daily_message_cap">
            <Input id="daily_message_cap" name="daily_message_cap" type="number" min={1} max={5000} required defaultValue={s.daily_message_cap} />
          </FormField>
        </div>
      </Card>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={busy === "save"}>
          Save
        </Button>
        <ActionMessage message={message} />
      </div>
    </form>
  );
}
