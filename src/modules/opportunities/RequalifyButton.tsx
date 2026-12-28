"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/ui/Button";

/** Brings a disqualified deal back. Staff only. */
export function RequalifyButton({ opportunityId }: { opportunityId: string }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!window.confirm("Requalify this lead? The deal goes back into the pipeline, the company becomes active, and follow-up email starts again from today.")) return;
    setSaving(true);
    setError(null);
    const res = await fetch("/api/requalify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ opportunityId }) }).catch(() => null);
    if (res?.ok) router.refresh();
    else setError((await res?.json().catch(() => null))?.error ?? "That didn't save. Check your connection and try again.");
    setSaving(false);
  }

  return (
    <>
      <Button type="button" variant="primary" loading={saving} onClick={save}>Requalify</Button>
      {error ? <p role="alert" className="w-full text-[14px] text-[var(--red)]">{error}</p> : null}
    </>
  );
}
