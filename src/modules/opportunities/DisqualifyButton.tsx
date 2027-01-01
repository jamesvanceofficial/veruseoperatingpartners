"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/ui/Button";
import { Input } from "@/shared/ui/FormField";

/** One click opens the reason; saving it ends the lead or business. Render it for staff only, and never on a client. */
export function DisqualifyButton({ target, asLink }: { /** The small link under the next step on a business page. */ asLink?: boolean; target: { leadId: string } | { opportunityId: string } | { orgId: string } }) {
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

  if (!open && asLink) return <button type="button" onClick={() => setOpen(true)} className="text-link inline-flex min-h-11 items-center self-start text-[14px]">Not a fit? Mark as not a fit and say why</button>;
  if (!open) return <Button type="button" variant="secondary" onClick={() => setOpen(true)}>Not a fit</Button>;
  return (
    <form onSubmit={save} className="flex w-full max-w-xl flex-col gap-2">
      <label htmlFor="disqualify-reason" className="text-[14px] text-[var(--muted)]">
        Why isn&apos;t this a fit? All follow-ups stop, and it leaves the list of open businesses. You can undo it.
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <Input id="disqualify-reason" name="reason" required maxLength={200} autoFocus placeholder="Short reason" className="min-w-0 flex-1" />
        <Button type="submit" variant="primary" loading={saving}>Mark as not a fit</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
      {error ? <p role="alert" className="text-[14px] text-[var(--red)]">{error}</p> : null}
    </form>
  );
}
