"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { LinkButton } from "@/shared/ui/LinkButton";
import { formatCallTime } from "./time";
import type { MeetingBooking } from "./data";

/** Staff only, on a meeting someone booked online: who it's with, whether it was held, and the link to move or cancel it. */
export function CallPanel({ meetingId, booking, heldAt, cancelled }: { meetingId: string; booking: MeetingBooking; heldAt: string | null; cancelled: boolean }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function setHeld(held: boolean) {
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/meetings/${meetingId}/held`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ held }) }).catch(() => null);
    if (res?.ok) router.refresh();
    else setError((await res?.json().catch(() => null))?.error ?? "That didn't save. Check your connection and try again.");
    setSaving(false);
  }

  return (
    <Card className="flex flex-col gap-3">
      <p className="section-label">Booked Online</p>
      <p className="text-[13px] text-[var(--cream)]">
        {booking.visitor_name} · {booking.visitor_phone ?? "no phone given"} · {booking.visitor_email}
      </p>
      <p className="text-[12.5px] text-[var(--muted)]">
        Their time: {formatCallTime(booking.starts_at, booking.visitor_time_zone)}.{" "}
        {cancelled ? "This call was cancelled and its time is open again." : heldAt ? "Marked as held." : "If this isn't marked as held, they get a missed-call email the next morning."}
      </p>
      {cancelled ? null : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant={heldAt ? "secondary" : "primary"} loading={saving} onClick={() => setHeld(!heldAt)}>
            {heldAt ? "Not held" : "Mark as held"}
          </Button>
          <LinkButton href={`/call/${booking.manage_token}`}>Reschedule or cancel</LinkButton>
        </div>
      )}
      {error ? <p className="text-[12px] text-[var(--red)]">{error}</p> : null}
    </Card>
  );
}
