"use client";

import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input } from "@/shared/ui/FormField";
import { LocalTime } from "@/shared/ui/LocalTime";
import { useAction } from "@/shared/ui/useAction";
import { Heading } from "./Heading";
import { SecretOnce } from "./SecretOnce";

export type KeyView = { id: string; name: string; last4: string; permissions: string[]; created_at: string; last_used_at: string | null; revoked_at: string | null };

export function ApiKeysPanel({ keys, permissions, perMinute }: { keys: KeyView[]; permissions: { key: string; label: string }[]; perMinute: number }) {
  const { busy, message, run } = useAction();
  const [secret, setSecret] = useState<string | null>(null);
  const label = (p: string) => permissions.find((x) => x.key === p)?.label ?? p;
  return (
    <Card className="flex flex-col gap-5">
      <Heading title="API keys" note={`For your own tools and for the MCP address. Each key may make ${perMinute} calls a minute. No key can send email, launch a campaign, change Stripe or Meta, or delete anything.`} />
      {secret ? <SecretOnce title="Your new API key" note="Send it as the header Authorization: Bearer, followed by the key." secret={secret} onClose={() => setSecret(null)} /> : null}
      {keys.length ? (
        <ul className="flex flex-col divide-y divide-[var(--hairline)]">
          {keys.map((k) => (
            <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-[14px] first:pt-0">
              <div>
                <h3 className="flex flex-wrap items-center gap-2 text-[16px] font-semibold">
                  {k.name} {k.revoked_at ? <Badge tone="red">Revoked</Badge> : null}
                </h3>
                <p>{k.permissions.map(label).join(", ")}</p>
                <p className="text-[var(--muted)]">
                  Ends in {k.last4} · Last used: <LocalTime value={k.last_used_at} />
                </p>
              </div>
              {k.revoked_at ? null : (
                <Button type="button" disabled={busy !== null} aria-label={`Revoke ${k.name}`} onClick={() => window.confirm(`Revoke ${k.name}? Anything using it stops working at once. This can't be undone.`) && run("revoke", "DELETE", `/api/integrations/api-keys/${k.id}`, {}, () => "Revoked.")}>
                  Revoke
                </Button>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <form
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          const r = await run<{ secret: string }>("add", "POST", "/api/integrations/api-keys", { name: data.get("name"), permissions: data.getAll("permissions") });
          if (!r.ok) return;
          setSecret(r.data.secret);
          form.reset();
        }}
      >
        <div className="max-w-md">
          <FormField label="Name of the new key" htmlFor="key-name" hint="What will use it.">
            <Input id="key-name" name="name" required maxLength={80} />
          </FormField>
        </div>
        <fieldset className="flex flex-wrap gap-x-6">
          <legend className="section-label mb-1">What it may do</legend>
          {permissions.map((p) => (
            <label key={p.key} className="flex min-h-9 cursor-pointer items-center gap-2 text-[14px]">
              <input type="checkbox" name="permissions" value={p.key} defaultChecked={p.key === "read"} className="h-4 w-4 accent-[var(--mark)]" />
              {p.label}
            </label>
          ))}
        </fieldset>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" loading={busy === "add"} disabled={busy !== null}>
            Make a key
          </Button>
          <ActionMessage message={message} />
        </div>
      </form>
    </Card>
  );
}
