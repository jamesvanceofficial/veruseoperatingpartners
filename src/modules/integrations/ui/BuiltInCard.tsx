"use client";

import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input } from "@/shared/ui/FormField";
import { LocalTime } from "@/shared/ui/LocalTime";
import { useAction } from "@/shared/ui/useAction";
import type { BuiltInView, TestResult } from "../connections";

const URL = "/api/integrations/connections/built-in";

export function BuiltInCard({ c }: { c: BuiltInView }) {
  const { busy, message, run } = useAction();
  const savable = c.kind === "meta" || c.kind === "apollo" || c.kind === "anthropic" || c.kind === "twilio";
  const twilio = c.kind === "twilio";
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-[17px] font-semibold">{c.name}</h3>
        <Badge tone={c.connected ? "green" : "neutral"}>{c.connected ? "Connected" : "Not connected"}</Badge>
      </div>
      <p className="text-[14px] text-[var(--muted)]">{c.about}</p>
      <dl className="flex flex-col gap-1 text-[14px]">
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-[var(--muted)]">Last worked</dt>
          <dd>
            <LocalTime value={c.lastOkAt} />
          </dd>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <dt className="text-[var(--muted)]">Key</dt>
          <dd>{c.connected ? (c.last4 ? `Ends in ${c.last4}` : savable ? "Saved" : "Kept on the server") : "None"}</dd>
        </div>
      </dl>
      {c.lastError && !message ? <p className="text-[14px] text-[var(--red)]">Last test: {c.lastError}</p> : null}
      {savable ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const saved = await run("save", "PATCH", URL, { kind: c.kind, ...Object.fromEntries(new FormData(form)) }, () => (c.kind === "meta" ? "Saved. Copying the ad figures now." : twilio ? "Saved. Press Test to check your registration." : "Saved."));
            if (saved.ok) form.reset();
          }}
        >
          {twilio ? (
            <>
              <FormField label="Account SID" htmlFor="twilio-sid">
                <Input id="twilio-sid" name="sid" autoComplete="off" spellCheck={false} required placeholder="AC..." />
              </FormField>
              <FormField label="Messaging service SID" htmlFor="twilio-service">
                <Input id="twilio-service" name="service" autoComplete="off" spellCheck={false} required placeholder="MG..." />
              </FormField>
            </>
          ) : null}
          <FormField label={twilio ? "Auth token" : c.connected ? "New key" : "Key"} htmlFor={`${c.kind}-secret`} hint={c.kind === "meta" ? "The key needs permission to read ads. Facebook lists it as \"ads_read\"." : undefined}>
            <Input id={`${c.kind}-secret`} name="secret" type="password" autoComplete="new-password" spellCheck={false} required placeholder={c.connected ? "Paste a new key to replace it" : "Paste the key here"} />
          </FormField>
          <Button type="submit" className="self-start" loading={busy === "save"} disabled={busy !== null}>
            {twilio ? "Save account" : "Save key"}
          </Button>
        </form>
      ) : null}
      <div className="mt-auto flex flex-wrap items-center gap-3 pt-1">
        <Button type="button" loading={busy === "test"} disabled={busy !== null || !c.connected} aria-label={`Test ${c.name}`} onClick={() => run<TestResult>("test", "POST", URL, { kind: c.kind }, (r) => ({ ok: r.ok, text: r.message }))}>
          Test
        </Button>
      </div>
      <ActionMessage message={message} />
    </Card>
  );
}
