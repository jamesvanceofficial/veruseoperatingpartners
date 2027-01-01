"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/ui/Button";

/** Brings a disqualified business back: "Undo" when a rule did it, "Requalify" when a person did. Staff only. */
export function RequalifyButton({ opportunityId, automatic }: { opportunityId: string; automatic: boolean }) {
  const label = automatic ? "Undo" : "Bring them back";
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (!window.confirm(`${label === "Undo" ? "Undo this" : "Bring this business back"}? The business goes back to the stage it was at, and follow-up email starts again from today.`)) return;
    setSaving(true);
    setError(null);
    const res = await fetch("/api/requalify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ opportunityId }) }).catch(() => null);
    if (res?.ok) router.refresh();
    else setError((await res?.json().catch(() => null))?.error ?? "That didn't save. Check your connection and try again.");
    setSaving(false);
  }

  return (
    <>
      <Button type="button" variant="primary" loading={saving} onClick={save}>{label}</Button>
      {error ? <p role="alert" className="w-full text-[14px] text-[var(--red)]">{error}</p> : null}
    </>
  );
}
