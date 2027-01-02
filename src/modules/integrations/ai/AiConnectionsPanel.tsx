"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input } from "@/shared/ui/FormField";
import { LinkButton } from "@/shared/ui/LinkButton";
import { LocalTime } from "@/shared/ui/LocalTime";
import { useAction } from "@/shared/ui/useAction";
import { Heading } from "../ui/Heading";
import { SecretOnce } from "../ui/SecretOnce";
import type { AiConnection } from "./connections";

const KEY_NOTE = "Give it to the AI together with the instructions.";

export function AiConnectionsPanel({ connections }: { connections: AiConnection[] }) {
  const { busy, message, run } = useAction();
  const [secret, setSecret] = useState<string | null>(null);
  return (
    <Card className="flex flex-col gap-5">
      <Heading title="AI connections" note="Lets an AI like Muse build lists of prospects in COMPASS. It can't send anything, start a campaign, delete or export, or see your leads, clients, money or settings. Every list waits for your review." />
      {secret ? <SecretOnce title="The key of the new connection" note={KEY_NOTE} secret={secret} onClose={() => setSecret(null)} /> : null}
      {connections.length ? (
        <ul className="flex flex-col divide-y divide-[var(--hairline)]">
          {connections.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-4 text-[14px] first:pt-0">
              <div className="min-w-0">
                <h3 className="flex flex-wrap items-center gap-2 text-[16px] font-semibold"><Link href={`/settings/integrations/ai/${c.id}`} className="text-link">{c.name}</Link> <Badge tone={c.active ? "green" : "red"}>{c.active ? "On" : "Off"}</Badge></h3>
                <p className="text-[var(--muted)]">{c.key ? `Key ends in ${c.key.last4}` : "No key yet"} · Last used: {c.last_used_at ? <LocalTime value={c.last_used_at} /> : "never"} · {c.today.toLocaleString("en-US")} of {c.per_day.toLocaleString("en-US")} calls today</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <LinkButton href={`/settings/integrations/ai/${c.id}/connect`}>Connect an AI</LinkButton>
                <LinkButton href={`/settings/integrations/ai/${c.id}`}>Key, limits and log</LinkButton>
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <form className="flex flex-wrap items-end gap-3" onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const r = await run<{ secret: string }>("add", "POST", "/api/integrations/ai", { name: new FormData(form).get("name") });
        if (!r.ok) return;
        setSecret(r.data.secret);
        form.reset();
      }}>
        <div className="w-full sm:w-80"><FormField label="Name of a new connection" htmlFor="ai-name"><Input id="ai-name" name="name" required maxLength={60} placeholder="Muse AI" /></FormField></div>
        <Button type="submit" variant="primary" loading={busy === "add"} disabled={busy !== null}>Make the connection</Button>
      </form>
      <ActionMessage message={message} />
    </Card>
  );
}

/** One connection: its switch, its key, its limits. */
export function AiConnectionControls({ c, limits }: { c: AiConnection; limits: { per_minute: { min: number; max: number }; per_day: { min: number; max: number } } }) {
  const { busy, message, run } = useAction();
  const [secret, setSecret] = useState<string | null>(null);
  const url = `/api/integrations/ai/${c.id}`;
  const off = busy !== null;
  return (
    <Card className="flex flex-col gap-5">
      {secret ? <SecretOnce title={`The new key of ${c.name}`} note={KEY_NOTE} secret={secret} onClose={() => setSecret(null)} /> : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-[60ch] text-[14.5px]">{c.active ? "It is on. Switching it off stops it at once; its lists stay." : "It is off. Every call is turned away."}</p>
        <Button type="button" variant={c.active ? "secondary" : "primary"} loading={busy === "active"} disabled={off} onClick={() => run("active", "PATCH", url, { active: !c.active }, () => (c.active ? "Switched off." : "Switched on."))}>{c.active ? "Switch it off" : "Switch it on"}</Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--hairline)] pt-5">
        <p className="max-w-[60ch] text-[14.5px]">{c.key ? <>The key ends in {c.key.last4}, made <LocalTime value={c.key.created_at} />. It can&apos;t be shown again.</> : "It has no key yet."}</p>
        <Button type="button" loading={busy === "key"} disabled={off} onClick={async () => {
          if (c.key && !window.confirm(`Make a new key for ${c.name}? The old one stops working at once.`)) return;
          const r = await run<{ secret: string }>("key", "POST", `${url}/key`);
          if (r.ok) setSecret(r.data.secret);
        }}>Make a new key</Button>
      </div>
      <form className="flex flex-wrap items-end gap-3 border-t border-[var(--hairline)] pt-5" onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        void run("limits", "PATCH", url, { name: f.get("name"), per_minute: f.get("per_minute"), per_day: f.get("per_day") }, () => "Saved.");
      }}>
        <div className="w-full sm:w-64"><FormField label="Name" htmlFor="c-name"><Input id="c-name" name="name" required maxLength={60} defaultValue={c.name} /></FormField></div>
        <div className="w-full sm:w-44"><FormField label="Calls a minute" htmlFor="c-min"><Input id="c-min" name="per_minute" type="number" required min={limits.per_minute.min} max={limits.per_minute.max} defaultValue={c.per_minute} /></FormField></div>
        <div className="w-full sm:w-44"><FormField label="Calls a day" htmlFor="c-day"><Input id="c-day" name="per_day" type="number" required min={limits.per_day.min} max={limits.per_day.max} defaultValue={c.per_day} /></FormField></div>
        <Button type="submit" loading={busy === "limits"} disabled={off}>Save</Button>
      </form>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 border-t border-[var(--hairline)] pt-5 text-[14.5px]">
        <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--mark)]" checked={c.warm_leads} disabled={off} onChange={() => run("warm", "PATCH", url, { warm_leads: !c.warm_leads }, () => "Saved.")} />
        <span>May also add warm leads<span className="block text-[14px] text-[var(--muted)]">People who want to hear from you, added to the pipeline by the same rules as your forms. Nobody is written to automatically unless the AI sends proof that they agreed to texts and emails.</span></span>
      </label>
      <ActionMessage message={message} />
    </Card>
  );
}
