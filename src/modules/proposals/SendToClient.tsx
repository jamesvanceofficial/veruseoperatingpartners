"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/ui/Button";
import { FormField, Input } from "@/shared/ui/FormField";
import { formatDateTime } from "@/shared/format";
import type { LastSend, Recipient } from "./send";

/** Stage 59: who it goes to, then one click. Sending again asks first. */
export function SendToClient({ proposalId, recipient, onProposal, lastSentAt, lastSend }: { proposalId: string; recipient: Recipient; onProposal: string | null; lastSentAt: string | null; lastSend: LastSend | null }) {
  const router = useRouter();
  const [to, setTo] = useState(recipient);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    if (lastSentAt && !window.confirm(`This proposal was last sent ${formatDateTime(lastSentAt)}${lastSend ? ` to ${lastSend.recipient}` : ""}. Send it again to ${to.email.trim() || "the client"}? The reminders start over from today.`)) return;
    setSending(true);
    setError(null);
    const res = await fetch(`/api/proposals/${proposalId}/email`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...to, lastSentAt }) }).catch(() => null);
    if (res?.ok) router.refresh();
    else setError((await res?.json().catch(() => null))?.error ?? "We couldn't tell if that went through. Reload the page before you try again.");
    setSending(false);
  }

  return (
    <form onSubmit={send} noValidate className="flex flex-col gap-4">
      <h2 className="text-[17px] font-semibold text-[var(--text)]">Send to client</h2>
      {recipient.email ? null : <p className="text-[14px] text-[var(--yellow)]">This company has no contact email, so the proposal can&apos;t be sent yet. Type the client&apos;s address here, or add it to the company&apos;s contact.</p>}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label="Name" htmlFor="send-name">
          <Input id="send-name" value={to.name} autoComplete="off" onChange={(e) => setTo({ ...to, name: e.target.value })} />
        </FormField>
        <FormField label="Email" htmlFor="send-email" hint={onProposal && onProposal !== to.email.trim().toLowerCase() ? `The proposal has ${onProposal} on it now. Sending changes that to the address here.` : undefined}>
          <Input id="send-email" type="email" value={to.email} autoComplete="off" onChange={(e) => setTo({ ...to, email: e.target.value })} />
        </FormField>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button type="submit" variant="primary" loading={sending} disabled={!to.email.trim()}>
          {lastSentAt ? "Send again" : "Send to client"}
        </Button>
        {lastSentAt ? (
          <p className="text-[14px] text-[var(--muted)]">
            Last sent {formatDateTime(lastSentAt)}
            {lastSend ? ` to ${lastSend.recipient}` : ", marked by hand"}.
          </p>
        ) : null}
      </div>
      {lastSend?.status === "waiting" ? <p role="status" className="text-[14px] text-[var(--yellow)]">That email hasn&apos;t gone through yet. COMPASS keeps trying. {lastSend.error ? `Reason: ${lastSend.error}` : ""}</p> : null}
      {lastSend?.status === "failed" ? <p role="alert" className="text-[14px] text-[var(--red)]">That email could not be delivered. Check the address and send it again. {lastSend.error ? `Reason: ${lastSend.error}` : ""}</p> : null}
      {error ? <p role="alert" className="text-[14px] text-[var(--red)]">{error}</p> : null}
    </form>
  );
}
