"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { DisqualifyButton } from "./DisqualifyButton";

/** Stage 62: a lead that waits for a decision, why, and the two answers. Staff only. */
export function ReviewPanel({ leadId, reason }: { leadId: string; reason: string }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function approve() {
    setSaving(true);
    setError(null);
    const res = await fetch("/api/approve-lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leadId }) }).catch(() => null);
    if (res?.ok) router.refresh();
    else setError((await res?.json().catch(() => null))?.error ?? "That didn't save. Check your connection and try again.");
    setSaving(false);
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col items-start gap-2">
        <Badge tone="yellow">Needs review</Badge>
        <p className="max-w-[80ch] text-[14px] leading-relaxed text-[var(--text)]">{reason}</p>
        <p className="max-w-[80ch] text-[14px] leading-relaxed text-[var(--muted)]">They have been sent nothing. Approve sends them the first email any lead gets, and starts the follow-ups from today.</p>
      </div>
      <div className="flex flex-wrap items-start gap-2">
        <Button type="button" variant="primary" loading={saving} onClick={approve}>Approve</Button>
        <DisqualifyButton target={{ leadId }} />
      </div>
      {error ? <p role="alert" className="text-[14px] text-[var(--red)]">{error}</p> : null}
    </Card>
  );
}
