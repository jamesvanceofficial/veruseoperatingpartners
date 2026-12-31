"use client";

import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input } from "@/shared/ui/FormField";
import { LocalTime } from "@/shared/ui/LocalTime";
import { useAction } from "@/shared/ui/useAction";
import { eventLabel, WEBHOOK_EVENTS } from "../events";
import { Heading } from "./Heading";
import { SecretOnce } from "./SecretOnce";

export type EndpointView = { id: string; name: string; url: string; events: string[]; secret_last4: string; active: boolean; failures_in_row: number; off_reason: string | null; last_ok_at: string | null };
const BASE = "/api/integrations/webhooks-out";
const SIGNING = "Every call is signed the Standard Webhooks way: the headers webhook-id, webhook-timestamp and webhook-signature, made with this secret.";

export function WebhooksOutPanel({ endpoints }: { endpoints: EndpointView[] }) {
  const [editing, setEditing] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const done = (made: string | null) => {
    setEditing(null);
    if (made) setSecret(made);
  };
  return (
    <Card className="flex flex-col gap-5">
      <Heading title="Destinations" note="COMPASS tells another system when something happens. A call that fails is tried up to six more times over about 17 hours. After 20 failures in a row the destination is switched off and you get an email." />
      {secret ? <SecretOnce title="Signing secret" note={SIGNING} secret={secret} onClose={() => setSecret(null)} /> : null}
      {endpoints.length ? (
        <ul className="flex flex-col divide-y divide-[var(--hairline)]">
          {endpoints.map((e) => (
            <li key={e.id} className="py-4 first:pt-0">
              {editing === e.id ? <EndpointForm now={e} onDone={done} /> : <Saved e={e} onEdit={() => setEditing(e.id)} onSecret={setSecret} />}
            </li>
          ))}
        </ul>
      ) : null}
      {editing === "new" ? (
        <EndpointForm now={null} onDone={done} />
      ) : (
        <Button type="button" variant={endpoints.length ? "secondary" : "primary"} className="self-start" onClick={() => setEditing("new")}>
          Add a destination
        </Button>
      )}
    </Card>
  );
}

function Saved({ e, onEdit, onSecret }: { e: EndpointView; onEdit: () => void; onSecret: (s: string) => void }) {
  const { busy, message, run } = useAction();
  return (
    <div className="flex flex-col gap-2 text-[14px]">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-[16px] font-semibold">{e.name}</h3>
        <Badge tone={e.active ? "green" : "red"}>{e.active ? "On" : "Off"}</Badge>
      </div>
      <p className="break-all text-[var(--muted)]">{e.url}</p>
      <p>{e.events.map(eventLabel).join(", ")}</p>
      <p className="text-[var(--muted)]">
        Secret ends in {e.secret_last4} · Last worked: <LocalTime value={e.last_ok_at} />
        {e.active && e.failures_in_row ? ` · ${e.failures_in_row} failed in a row` : ""}
      </p>
      {e.off_reason ? <p className="text-[var(--red)]">{e.off_reason}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" loading={busy === "test"} disabled={busy !== null} onClick={() => run<{ ok: boolean; message: string }>("test", "POST", `${BASE}/${e.id}/test`, {}, (r) => ({ ok: r.ok, text: r.message }))}>
          Send test event
        </Button>
        <Button type="button" disabled={busy !== null} onClick={() => run("active", "PATCH", `${BASE}/${e.id}`, { active: !e.active })}>
          {e.active ? "Switch off" : "Switch on"}
        </Button>
        <Button type="button" variant="ghost" disabled={busy !== null} aria-label={`Edit ${e.name}`} onClick={onEdit}>
          Edit
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy !== null}
          onClick={async () => {
            if (!window.confirm(`Make a new secret for ${e.name}? The old one stops working at once.`)) return;
            const r = await run<{ secret: string }>("secret", "PATCH", `${BASE}/${e.id}`, { new_secret: true });
            if (r.ok) onSecret(r.data.secret);
          }}
        >
          New secret
        </Button>
        <Button type="button" variant="ghost" disabled={busy !== null} aria-label={`Remove ${e.name}`} onClick={() => window.confirm(`Remove ${e.name}? Its log goes too.`) && run("remove", "DELETE", `${BASE}/${e.id}`)}>
          Remove
        </Button>
      </div>
      <ActionMessage message={message} />
    </div>
  );
}

function EndpointForm({ now, onDone }: { now: EndpointView | null; onDone: (secret: string | null) => void }) {
  const { busy, message, run } = useAction();
  const id = now?.id ?? "new";
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const r = await run<{ secret: string | null }>("save", now ? "PATCH" : "POST", now ? `${BASE}/${now.id}` : BASE, { name: form.get("name"), url: form.get("url"), events: form.getAll("events") });
        if (r.ok) onDone(r.data.secret);
      }}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label="Name" htmlFor={`out-name-${id}`}>
          <Input id={`out-name-${id}`} name="name" required maxLength={80} defaultValue={now?.name} />
        </FormField>
        <FormField label="Address to send to" htmlFor={`out-url-${id}`}>
          <Input id={`out-url-${id}`} name="url" type="url" required placeholder="https://" defaultValue={now?.url} />
        </FormField>
      </div>
      <fieldset>
        <legend className="section-label mb-2">Tell it about</legend>
        <div className="grid grid-cols-1 gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          {WEBHOOK_EVENTS.map((ev) => (
            <label key={ev.key} className="flex min-h-9 cursor-pointer items-center gap-2 text-[14px]">
              <input type="checkbox" name="events" value={ev.key} defaultChecked={now?.events.includes(ev.key)} className="h-4 w-4 shrink-0 accent-[var(--mark)]" />
              {ev.label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={busy === "save"}>
          Save
        </Button>
        <Button type="button" variant="ghost" onClick={() => onDone(null)}>
          Cancel
        </Button>
        <ActionMessage message={message} />
      </div>
    </form>
  );
}
