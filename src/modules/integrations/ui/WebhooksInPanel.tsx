"use client";

import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input, Select } from "@/shared/ui/FormField";
import { LocalTime } from "@/shared/ui/LocalTime";
import { useAction } from "@/shared/ui/useAction";
import { PURPOSES, TARGET_FIELDS, type FieldMapping, type Purpose } from "../mapping";
import { Heading } from "./Heading";
import { SecretOnce } from "./SecretOnce";

export type InboundView = { id: string; name: string; purpose: Purpose; address: string; secret_last4: string; mapping: FieldMapping; active: boolean; last_used_at: string | null; /** Where the last call had values, and our first guess. */ paths: string[]; suggested: FieldMapping };
const BASE = "/api/integrations/webhooks-in";
const HOW = "The other system sends it as the header x-webhook-secret or as a bearer token, or signs each call with it the Standard Webhooks way.";

export function WebhooksInPanel({ hooks }: { hooks: InboundView[] }) {
  const { busy, message, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  return (
    <Card className="flex flex-col gap-5">
      <Heading title="Inbound addresses" note="Another system adds something to COMPASS. Each address does one thing and has its own secret. Leads that come in this way go through the same qualifying rules as the forms on the site, and are never reported to Meta." />
      {secret ? <SecretOnce title="Secret for this address" note={HOW} secret={secret} onClose={() => setSecret(null)} /> : null}
      {hooks.length ? (
        <ul className="flex flex-col divide-y divide-[var(--hairline)]">
          {hooks.map((h) => (
            <li key={h.id} className="py-5 first:pt-0">
              <Saved h={h} onSecret={setSecret} />
            </li>
          ))}
        </ul>
      ) : null}
      {adding ? (
        <form
          className="grid grid-cols-1 items-end gap-4 sm:grid-cols-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await run<{ secret: string }>("add", "POST", BASE, Object.fromEntries(new FormData(e.currentTarget)));
            if (!r.ok) return;
            setSecret(r.data.secret);
            setAdding(false);
          }}
        >
          <FormField label="Name" htmlFor="in-name" hint="Shown as the source of what it adds.">
            <Input id="in-name" name="name" required maxLength={80} />
          </FormField>
          <FormField label="What it does" htmlFor="in-purpose" hint="Can't be changed later.">
            <Select id="in-purpose" name="purpose">
              {Object.entries(PURPOSES).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </FormField>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <Button type="submit" variant="primary" loading={busy === "add"}>
              Make the address
            </Button>
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <ActionMessage message={message} />
          </div>
        </form>
      ) : (
        <Button type="button" variant={hooks.length ? "secondary" : "primary"} className="self-start" onClick={() => setAdding(true)}>
          Add an inbound address
        </Button>
      )}
    </Card>
  );
}

function Saved({ h, onSecret }: { h: InboundView; onSecret: (s: string) => void }) {
  const { busy, message, run } = useAction();
  const url = `${BASE}/${h.id}`;
  const mapped = Object.keys(h.mapping).length > 0;
  return (
    <div className="flex flex-col gap-3 text-[14px]">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="text-[16px] font-semibold">{h.name}</h3>
        <Badge>{PURPOSES[h.purpose]}</Badge>
        <Badge tone={h.active ? "green" : "red"}>{h.active ? "On" : "Off"}</Badge>
      </div>
      <code className="break-all rounded-[10px] bg-[var(--ground)] px-3 py-2">{h.address}</code>
      <p className="text-[var(--muted)]">
        Secret ends in {h.secret_last4} · Last worked: <LocalTime value={h.last_used_at} />
      </p>
      <details open={!mapped}>
        <summary className="cursor-pointer py-1 font-medium">Fields</summary>
        <form
          className="mt-3 flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void run("map", "PATCH", url, { mapping: Object.fromEntries(new FormData(e.currentTarget)) }, () => "Fields saved.");
          }}
        >
          <p className="max-w-[80ch] text-[var(--muted)]">
            Say where each value is in what the other system sends, for example <code>contact.email</code>. For a value that never changes, start with an equals sign, for example <code>=owner</code>.{" "}
            {h.paths.length ? "The fields of the last call it received are offered as you type." : "Send one call first and its fields are offered here, even if that call fails."}
          </p>
          <datalist id={`paths-${h.id}`}>
            {h.paths.map((p) => (
              <option key={p} value={p} />
            ))}
          </datalist>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {TARGET_FIELDS[h.purpose].map((f) => (
              <FormField key={f.key} label={f.required ? `${f.label} (needed)` : f.label} htmlFor={`${h.id}-${f.key}`} hint={f.hint}>
                <Input id={`${h.id}-${f.key}`} name={f.key} list={`paths-${h.id}`} maxLength={200} autoComplete="off" defaultValue={h.mapping[f.key] ?? (mapped ? "" : (h.suggested[f.key] ?? ""))} />
              </FormField>
            ))}
          </div>
          <Button type="submit" variant={mapped ? "secondary" : "primary"} className="self-start" loading={busy === "map"} disabled={busy !== null}>
            Save fields
          </Button>
        </form>
      </details>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy !== null} onClick={() => run("active", "PATCH", url, { active: !h.active })}>
          {h.active ? "Switch off" : "Switch on"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={busy !== null}
          onClick={async () => {
            if (!window.confirm(`Make a new secret for ${h.name}? The old one stops working at once.`)) return;
            const r = await run<{ secret: string }>("secret", "PATCH", url, { new_secret: true });
            if (r.ok) onSecret(r.data.secret);
          }}
        >
          New secret
        </Button>
        <Button type="button" variant="ghost" disabled={busy !== null} aria-label={`Remove ${h.name}`} onClick={() => window.confirm(`Remove ${h.name}? Its log goes too. What it added to COMPASS stays.`) && run("remove", "DELETE", url)}>
          Remove
        </Button>
      </div>
      <ActionMessage message={message} />
    </div>
  );
}
