"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/ui/Button";
import { Input } from "@/shared/ui/FormField";

/** One click opens the reason; saving it ends the lead, deal or company. Render it for staff only, and never on a client. */
export function DisqualifyButton({ target }: { target: { leadId: string } | { opportunityId: string } | { orgId: string } }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const reason = String(new FormData(e.currentTarget).get("reason") ?? "");
    setSaving(true);
    setError(null);
    const res = await fetch("/api/disqualify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...target, reason }) }).catch(() => null);
    if (res?.ok) {
      setOpen(false);
      router.refresh();
    } else setError((await res?.json().catch(() => null))?.error ?? "That didn't save. Check your connection and try again.");
    setSaving(false);
  }

  if (!open) return <Button type="button" variant="secondary" onClick={() => setOpen(true)}>Disqualify</Button>;
  return (
    <form onSubmit={save} className="flex w-full max-w-xl flex-col gap-2">
      <label htmlFor="disqualify-reason" className="text-[14px] text-[var(--muted)]">
        Why isn&apos;t this a fit? The deal goes to Lost, follow-up email stops, and the company becomes inactive.
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Input id="disqualify-reason" name="reason" required maxLength={200} autoFocus placeholder="Short reason" className="min-w-0 flex-1" />
        <Button type="submit" variant="primary" loading={saving}>Disqualify</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
      {error ? <p role="alert" className="text-[14px] text-[var(--red)]">{error}</p> : null}
    </form>
  );
}
