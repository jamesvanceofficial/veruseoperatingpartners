"use client";

import { formatPhone } from "@/shared/phone";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { LinkButton } from "@/shared/ui/LinkButton";
import { formatCallTime } from "./time";
import type { MeetingBooking } from "./data";
import type { Outcome } from "./outcome";

/** Staff only, on a meeting someone booked online: who it's with, whether it happened, and the link to move or cancel it. */
export function CallPanel({ meetingId, booking, outcome, cancelled, started }: { meetingId: string; booking: MeetingBooking; outcome: Outcome | null; cancelled: boolean; started: boolean }) {
  const router = useRouter();
  const [saving, setSaving] = useState<Outcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function mark(next: Outcome) {
    setSaving(next);
    setError(null);
    const res = await fetch(`/api/meetings/${meetingId}/outcome`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ outcome: next }) }).catch(() => null);
    if (res?.ok) router.refresh();
    else setError((await res?.json().catch(() => null))?.error ?? "That didn't save. Check your connection and try again.");
    setSaving(null);
  }

  const status = cancelled
    ? "This call was cancelled and its time is open again."
    : outcome === "held"
      ? "Marked as held."
      : outcome === "no_show"
        ? "Marked as a no-show."
        : started
          ? "Not marked, so it counts as held. Marking a no-show emails them to offer a new time."
          : "After the call you'll get an email asking if it happened.";

  return (
    <Card className="flex flex-col gap-3">
      <p className="section-label">Booked Online</p>
      <p className="text-[14px] text-[var(--text)]">
        {booking.visitor_name} · {booking.visitor_phone ? formatPhone(booking.visitor_phone) : "no phone given"} · {booking.visitor_email || "no email given"}
      </p>
      <p className="text-[14px] text-[var(--muted)]">
        Their time: {formatCallTime(booking.starts_at, booking.visitor_time_zone)}. {status}
      </p>
      {cancelled ? null : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant={outcome ? "secondary" : "primary"} loading={saving === "held"} disabled={saving !== null || outcome === "held"} onClick={() => mark("held")}>
            Mark as held
          </Button>
          {started ? (
            <Button type="button" loading={saving === "no_show"} disabled={saving !== null || outcome === "no_show"} onClick={() => mark("no_show")}>
              Mark as no-show
            </Button>
          ) : (
            <LinkButton href={`/call/${booking.manage_token}`}>Reschedule or cancel</LinkButton>
          )}
        </div>
      )}
      {error ? <p className="text-[14px] text-[var(--red)]">{error}</p> : null}
    </Card>
  );
}
