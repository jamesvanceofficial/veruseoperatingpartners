"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input } from "@/shared/ui/FormField";
import { LocalTime } from "@/shared/ui/LocalTime";
import { statusText } from "../format";
import type { CampaignChoice, MarketingSettings } from "../settings";

type Message = { ok: boolean; text: string } | null;

/** Stage 54 — the Meta connection, which campaigns count, and the watch-list limits. VERUS staff only. */
export function MarketingSettingsForm({ settings, campaigns, lastSync, lastError }: { settings: MarketingSettings; campaigns: CampaignChoice[]; lastSync: string | null; lastError: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const [message, setMessage] = useState<Message>(null);
  const [key, setKey] = useState("");

  async function send(url: string, init: RequestInit): Promise<{ ok: boolean; body: { data?: Record<string, unknown>; error?: string } | null }> {
    const res = await fetch(url, init).catch(() => null);
    return { ok: Boolean(res?.ok), body: await res?.json().catch(() => null) };
  }

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy("save");
    setMessage(null);
    const { ok, body } = await send("/api/settings/marketing", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        meta_ad_account_id: form.get("meta_ad_account_id"),
        meta_access_key: key,
        watch_spend_dollars: form.get("watch_spend_dollars"),
        watch_booking_hours: form.get("watch_booking_hours"),
        campaigns: campaigns.length ? form.getAll("campaigns") : null,
      }),
    });
    setMessage(ok ? { ok: true, text: body?.data?.syncing ? "Saved. Copying the ad figures now. This can take a few minutes the first time." : "Saved." } : { ok: false, text: body?.error ?? "That didn't save. Check your connection and try again." });
    if (ok) {
      setKey("");
      router.refresh();
    }
    setBusy(null);
  }

  async function test() {
    setBusy("test");
    setMessage(null);
    const { ok, body } = await send("/api/settings/marketing/test", { method: "POST" });
    setMessage(ok ? { ok: true, text: `Connected to ${body?.data?.name} (${body?.data?.currency}, ${String(body?.data?.timeZone).replace(/_/g, " ")}).` } : { ok: false, text: body?.error ?? "The test couldn't be run. Try again." });
    setBusy(null);
  }

  return (
    <form id="marketing" onSubmit={save}>
      <Card className="flex flex-col gap-5">
        <div className="max-w-2xl">
          <h2 className="text-[13.5px] font-semibold text-[var(--cream)]">Marketing</h2>
          <p className="text-[12px] text-[var(--muted)]">Connects your Facebook ad figures to the Marketing screens. COMPASS only reads them: it can&apos;t create, change, pause or delete an ad.</p>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Meta ad account ID" htmlFor="meta_ad_account_id" hint={settings.meta_account_name ? `Connected account: ${settings.meta_account_name}` : undefined}>
            <Input id="meta_ad_account_id" name="meta_ad_account_id" inputMode="numeric" autoComplete="off" required defaultValue={settings.meta_ad_account_id} />
          </FormField>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="meta_access_key" className="section-label">
              Meta access key
            </label>
            <Input id="meta_access_key" type="password" autoComplete="new-password" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} placeholder={settings.meta_key_saved_at ? "Saved. Paste a new key to replace it" : "Paste the key here"} />
            <p className="text-[11px] text-[var(--muted)]">
              {settings.meta_key_saved_at ? <>A key was saved <LocalTime value={settings.meta_key_saved_at} />. It is never shown again.</> : "Needs the ads_read permission. Once saved, it is never shown again."}
            </p>
          </div>
        </div>
        <p className={`text-[12px] ${lastError ? "text-[var(--red)]" : "text-[var(--muted)]"}`}>
          {lastError ? `The last sync failed. ${lastError}` : lastSync ? <>Last synced: <LocalTime value={lastSync} />. Syncs every hour.</> : "Not synced yet."}
        </p>

        <fieldset className="flex flex-col gap-1.5">
          <legend className="section-label mb-1.5">Campaigns that belong to VERUS Operating Partners</legend>
          {campaigns.length ? (
            <>
              <p className="mb-1 text-[11.5px] text-[var(--muted)]">Ticked to start with: campaigns with an ad that leads to verusoperatingpartners.com, or a name that starts with VOP. Unticked campaigns are left out everywhere.</p>
              <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
                {campaigns.map((c) => (
                  <label key={`${c.id}:${c.included}`} className="flex min-h-9 cursor-pointer items-center gap-2 text-[12.5px] text-[var(--cream)]">
                    <input type="checkbox" name="campaigns" value={c.id} defaultChecked={c.included} className="h-4 w-4 shrink-0 accent-[var(--gold)]" />
                    {c.name} <span className="text-[var(--muted)]">{statusText(c.status)}</span>
                  </label>
                ))}
              </div>
            </>
          ) : (
            <p className="text-[12.5px] text-[var(--muted)]">Your campaigns appear here to tick after the first sync.</p>
          )}
        </fieldset>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <FormField label="Watch list: ad spend with no leads ($)" htmlFor="watch_spend_dollars">
            <Input id="watch_spend_dollars" name="watch_spend_dollars" type="number" min={1} max={100000} step="0.01" required defaultValue={String(settings.watch_spend_dollars)} />
          </FormField>
          <FormField label="Watch list: finished but not booked after (hours)" htmlFor="watch_booking_hours">
            <Input id="watch_booking_hours" name="watch_booking_hours" type="number" min={1} max={336} step={1} required defaultValue={String(settings.watch_booking_hours)} />
          </FormField>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" loading={busy === "save"} disabled={busy !== null}>
            Save marketing settings
          </Button>
          <Button type="button" onClick={test} loading={busy === "test"} disabled={busy !== null || !settings.meta_key_saved_at}>
            Test connection
          </Button>
          <p role="status" className={`text-[12.5px] ${message?.ok ? "text-[var(--green)]" : "text-[var(--red)]"}`}>
            {message?.text}
          </p>
        </div>
      </Card>
    </form>
  );
}
