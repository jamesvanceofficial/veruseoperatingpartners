"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/ui/Button";
import { saveChange } from "@/shared/ui/SaveSelect";

/** Staff mark a payment paid or unpaid. It changes COMPASS only, never Stripe. */
export function PaidButton({ id, paid, label }: { id: string; paid: boolean; label: string }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change() {
    if (paid && !window.confirm(`Mark "${label}" as not paid? Its reminders start again.`)) return;
    setSaving(true);
    setError(await saveChange(`/api/client-payments/${id}`, "PATCH", { paid: !paid }));
    setSaving(false);
    router.refresh();
  }

  return (
    <span className="flex flex-col gap-1">
      <Button type="button" loading={saving} onClick={change} aria-label={`${paid ? "Mark unpaid" : "Mark paid"}: ${label}`}>{paid ? "Mark unpaid" : "Mark paid"}</Button>
      {error ? <span role="alert" className="text-[13px] text-[var(--red)]">{error}</span> : null}
    </span>
  );
}
