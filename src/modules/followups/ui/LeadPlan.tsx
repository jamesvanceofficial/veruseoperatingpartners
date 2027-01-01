"use client";

import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { LocalTime } from "@/shared/ui/LocalTime";
import { useAction } from "@/shared/ui/useAction";
import type { LeadPlan as Plan } from "../data";
import { KIND_LABELS } from "../rules";
import { Approval } from "./Approval";
import { STATE_WORDS } from "./parts";

/** One follow-up plan as it stands for one lead. */
export function LeadPlan({ p }: { p: Plan }) {
  const { busy, message, run } = useAction();
  const e = p.enrollment;
  if (!e) return null;
  const url = `/api/follow-ups/enrollments/${e.id}`;
  const open = e.status === "active" || e.status === "paused";
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h3 className="text-[16px] font-semibold text-[var(--text)]">{p.plan.name}</h3>
          <Badge tone={e.status === "active" ? "green" : e.status === "paused" ? "yellow" : "neutral"}>{e.status === "active" ? (p.plan.on_at ? "Running" : "The plan is off") : e.status === "paused" ? "Paused for them" : e.status === "finished" ? "Finished" : `Stopped: ${e.stop_reason ?? "ended"}`}</Badge>
        </div>
        {open ? (
          <Button type="button" loading={busy === "pause"} disabled={busy !== null} onClick={() => run("pause", "PATCH", url, { action: e.status === "paused" ? "resume" : "pause" }, () => (e.status === "paused" ? "Going again." : "Paused for them."))}>
            {e.status === "paused" ? "Resume" : "Pause for this lead"}
          </Button>
        ) : null}
      </div>
      <ol className="flex flex-col divide-y divide-[var(--hairline)]">
        {p.steps.map((s) => (
          <li key={s.stepId} className="flex flex-col gap-3 py-3">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="min-w-0 flex-1 basis-64">
                <p className="text-[14.5px] text-[var(--text)]">
                  <span className="font-semibold">Day {s.day}, {KIND_LABELS[s.kind].toLowerCase()}.</span> {s.brief}
                </p>
                <p className="text-[13px] text-[var(--muted)]">
                  {s.state === "skipped" ? (s.reason ?? "Skipped") : s.reason ? `${s.reason}. ` : null}
                  {s.state === "skipped" ? null : <LocalTime value={s.at} />}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Badge tone={STATE_WORDS[s.state].tone}>{STATE_WORDS[s.state].label}</Badge>
                {open && ["scheduled", "paused", "off", "writing", "approved"].includes(s.state) ? (
                  <Button type="button" loading={busy === s.stepId} disabled={busy !== null} aria-label={`Skip the day ${s.day} ${s.kind}`} onClick={() => run(s.stepId, "PATCH", url, { action: "skip", stepId: s.stepId }, () => "Skipped.")}>Skip</Button>
                ) : null}
              </div>
            </div>
            {s.state === "waiting" && s.message ? <Approval key={s.message.id} id={s.message.id} enrollmentId={e.id} stepId={s.stepId} kind={s.kind} subject={s.message.subject} body={s.message.body} /> : null}
          </li>
        ))}
      </ol>
      <ActionMessage message={message} />
    </div>
  );
}
