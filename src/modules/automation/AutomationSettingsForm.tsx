"use client";

import { useState } from "react";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input, Select } from "@/shared/ui/FormField";
import { PAYMENT_TERMS_LABELS } from "@/modules/proposals/labels";
import { PAYMENT_TERMS } from "@/modules/proposals/types";
import type { AutomationSettings } from "./settings";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ZONES: [string, string][] = [
  ["America/New_York", "Eastern"],
  ["America/Chicago", "Central"],
  ["America/Denver", "Mountain"],
  ["America/Phoenix", "Arizona"],
  ["America/Los_Angeles", "Pacific"],
  ["America/Anchorage", "Alaska"],
  ["Pacific/Honolulu", "Hawaii"],
];

function Group({ title, note, toggle, children }: { title: string; note: string; toggle?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-2xl">
          <h2 className="text-[17px] font-semibold text-[var(--text)]">{title}</h2>
          <p className="text-[14px] text-[var(--muted)]">{note}</p>
        </div>
        {toggle}
      </div>
      {children}
    </Card>
  );
}

function Toggle({ name, on, label = "On" }: { name: string; on: boolean; label?: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-[14px] font-medium text-[var(--text)]">
      <input type="checkbox" name={name} defaultChecked={on} className="h-4 w-4 accent-[var(--mark)]" />
      {label}
    </label>
  );
}

/** Stage 50 — booking hours, the email sequences and the ad tags. VERUS staff only. */
export function AutomationSettingsForm({ settings }: { settings: AutomationSettings }) {
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const zones = ZONES.some(([z]) => z === settings.booking_time_zone) ? ZONES : [...ZONES, [settings.booking_time_zone, settings.booking_time_zone] as [string, string]];

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const body: Record<string, unknown> = Object.fromEntries(form.entries());
    body.booking_days = form.getAll("booking_days").map(Number);
    for (const key of ["reminders_enabled", "missed_enabled", "proposal_reminders_enabled", "payment_reminders_enabled", "block_federal_holidays"]) body[key] = form.has(key);
    setSaving(true);
    setMessage(null);
    const res = await fetch("/api/settings/automation", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const payload = await res?.json().catch(() => null);
    setMessage(res?.ok ? { ok: true, text: "Saved. The new settings apply from now on." } : { ok: false, text: payload?.error ?? "That didn't save. Check your connection and try again." });
    setSaving(false);
  }

  const number = (name: keyof AutomationSettings, label: string, min: number, max: number) => (
    <FormField label={label} htmlFor={name}>
      <Input id={name} name={name} type="number" min={min} max={max} step={1} required defaultValue={String(settings[name])} />
    </FormField>
  );
  const hour = (name: "followup_from_hour" | "followup_until_hour", label: string, min: number, max: number) => (
    <FormField label={label} htmlFor={name}>
      <Select id={name} name={name} defaultValue={String(settings[name])}>
        {Array.from({ length: max - min + 1 }, (_, i) => min + i).map((h) => (
          <option key={h} value={h}>
            {h < 12 ? `${h}:00 AM` : h === 12 ? "12:00 PM" : `${h - 12}:00 PM`}
          </option>
        ))}
      </Select>
    </FormField>
  );
  const time = (name: "booking_start" | "booking_end" | "missed_send_time", label: string) => (
    <FormField label={label} htmlFor={name}>
      <Input id={name} name={name} type="time" required defaultValue={settings[name]} />
    </FormField>
  );

  return (
    <form onSubmit={save} className="flex flex-col gap-6">
      <Group title="Call booking" note="When the public booking page offers 30-minute calls. Anything already in Meetings is never offered. A meeting added by hand blocks one hour.">
        <fieldset className="flex flex-col gap-1.5">
          <legend className="section-label mb-1.5">Days</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {DAYS.map((d, i) => (
              <label key={d} className="flex cursor-pointer items-center gap-2 text-[14px] text-[var(--text)]">
                <input type="checkbox" name="booking_days" value={i} defaultChecked={settings.booking_days.includes(i)} className="h-4 w-4 accent-[var(--mark)]" />
                {d}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {time("booking_start", "From")}
          {time("booking_end", "Until")}
          <FormField label="Time zone" htmlFor="booking_time_zone">
            <Select id="booking_time_zone" name="booking_time_zone" defaultValue={settings.booking_time_zone}>
              {zones.map(([value, text]) => (
                <option key={value} value={value}>
                  {text}
                </option>
              ))}
            </Select>
          </FormField>
          {number("booking_notice_hours", "Minimum notice (hours)", 0, 336)}
          {number("booking_gap_minutes", "Gap (minutes)", 0, 240)}
        </div>
        <Toggle name="block_federal_holidays" on={settings.block_federal_holidays} label="Block US federal holidays" />
      </Group>

      <Group title="Call reminders" note="Emails to the visitor before a booked call. You get one line at the second reminder." toggle={<Toggle name="reminders_enabled" on={settings.reminders_enabled} />}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {number("reminder_first_hours", "First (hours before)", 2, 168)}
          {number("reminder_second_hours", "Second (hours before)", 1, 24)}
        </div>
      </Group>

      <Group title="Follow-up hours" note="When follow-up plans may send, where the lead lives. Eastern time when we don't know. The plans themselves are under Marketing > Follow-ups.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {hour("followup_from_hour", "From", 8, 20)}
          {hour("followup_until_hour", "Until", 9, 21)}
        </div>
      </Group>

      <Group
        title="Missed calls"
        note="One email offering a new time, sent only when you say a call was a no-show. It goes out right away, or at this time if you answer outside sending hours (which end at 8:00 PM)."
        toggle={<Toggle name="missed_enabled" on={settings.missed_enabled} />}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">{time("missed_send_time", "Sending starts at")}</div>
      </Group>

      <Group
        title="Unsigned proposals"
        note="Two reminders to the client after you mark a proposal sent, then an alert to you. Stops when they accept or decline, or when you revoke the link or delete the proposal."
        toggle={<Toggle name="proposal_reminders_enabled" on={settings.proposal_reminders_enabled} />}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {number("proposal_first_days", "First (days after)", 1, 90)}
          {number("proposal_second_days", "Second (days after)", 1, 90)}
          {number("proposal_alert_days", "Alert to you (days after)", 1, 90)}
        </div>
      </Group>

      <Group title="Payment plan for new proposals" note="What a new proposal starts with. You can change it on any proposal before it is sent. Proposals you already have keep their own terms.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <FormField label="Payment plan" htmlFor="default_payment_terms">
            <Select id="default_payment_terms" name="default_payment_terms" defaultValue={settings.default_payment_terms}>
              {PAYMENT_TERMS.map((t) => (
                <option key={t} value={t}>
                  {PAYMENT_TERMS_LABELS[t]}
                </option>
              ))}
            </Select>
          </FormField>
          {number("default_deposit_percent", "Deposit (percent)", 1, 90)}
          {number("default_payment_count", "Monthly payments", 1, 24)}
        </div>
      </Group>

      <Group
        title="Payment reminders"
        note="For build payments after a proposal is accepted. The client hears before each monthly payment and on the day it is due. You get an alert when one is late. Stops as soon as the payment is marked paid."
        toggle={<Toggle name="payment_reminders_enabled" on={settings.payment_reminders_enabled} />}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {number("payment_reminder_days", "Reminder (days before)", 1, 14)}
          {number("payment_overdue_days", "Alert to you (days late)", 1, 60)}
        </div>
      </Group>

      <Group title="Ad tracking" note="Optional. Each tag loads on the public pages only while its ID is filled in, and reports form submissions and booked calls.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Meta Pixel ID" htmlFor="meta_pixel_id">
            <Input id="meta_pixel_id" name="meta_pixel_id" inputMode="numeric" autoComplete="off" defaultValue={settings.meta_pixel_id ?? ""} />
          </FormField>
          <FormField label="Google tag ID" htmlFor="google_tag_id">
            <Input id="google_tag_id" name="google_tag_id" autoComplete="off" placeholder="G-" defaultValue={settings.google_tag_id ?? ""} />
          </FormField>
        </div>
      </Group>

      <div className="flex items-center gap-4">
        <Button type="submit" variant="primary" loading={saving}>
          Save settings
        </Button>
        <p role="status" className={`text-[14px] ${message?.ok ? "text-[var(--green)]" : "text-[var(--red)]"}`}>
          {message?.text}
        </p>
      </div>
    </form>
  );
}
