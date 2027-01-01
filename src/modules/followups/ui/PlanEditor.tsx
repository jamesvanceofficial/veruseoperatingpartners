"use client";

import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input, Select, Textarea } from "@/shared/ui/FormField";
import { Stat } from "@/shared/ui/Stat";
import { useAction } from "@/shared/ui/useAction";
import type { Plan, Results } from "../data";
import { KIND_LABELS, type PlanStep } from "../rules";

type Editing = string | null;

function StepForm({ step, busy, onSave, onCancel }: { step: Partial<PlanStep>; busy: boolean; onSave: (body: Record<string, unknown>) => void; onCancel: () => void }) {
  const id = step.id ?? "new";
  return (
    <form
      className="flex flex-col gap-3 rounded-[14px] border border-[var(--hairline-strong)] p-4"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(Object.fromEntries(new FormData(e.currentTarget)));
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <FormField label="Day" htmlFor={`day-${id}`} hint="Days after the plan starts for a lead.">
          <Input id={`day-${id}`} name="day" type="number" min={0} max={730} required defaultValue={step.day ?? ""} />
        </FormField>
        <FormField label="Kind" htmlFor={`kind-${id}`}>
          <Select id={`kind-${id}`} name="kind" defaultValue={step.kind ?? "email"}>
            <option value="email">Email</option>
            <option value="text">Text</option>
          </Select>
        </FormField>
      </div>
      <FormField label="What this message should do" htmlFor={`brief-${id}`} hint="The assistant writes the message from this and from what the lead told you.">
        <Textarea id={`brief-${id}`} name="brief" rows={3} required maxLength={500} defaultValue={step.brief ?? ""} />
      </FormField>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" loading={busy}>Save step</Button>
        <Button type="button" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

/** One plan: its switch, how it sends, its steps and what came of it. */
export function PlanEditor({ plan, steps, results: r, notes }: { plan: Plan; steps: PlanStep[]; results: Results; notes: string[] }) {
  const { busy, message, run } = useAction();
  const [editing, setEditing] = useState<Editing>(null);
  const url = `/api/follow-ups/plans/${plan.id}`;
  const save = (name: string, method: "POST" | "PATCH", to: string) => async (body: Record<string, unknown>) => {
    if ((await run(name, method, to, body, () => "Saved.")).ok) setEditing(null);
  };
  return (
    <Card className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-[70ch]">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-[20px] leading-tight text-[var(--text)]">{plan.name}</h2>
            <Badge tone={plan.on_at ? "green" : "yellow"}>{plan.on_at ? "On" : "Paused"}</Badge>
          </div>
          <p className="mt-1 text-[14px] text-[var(--muted)]">{plan.description}</p>
        </div>
        <Button
          type="button"
          variant={plan.on_at ? "secondary" : "primary"}
          loading={busy === "on"}
          disabled={busy !== null}
          onClick={() => {
            if (!plan.on_at && !window.confirm(`Turn on "${plan.name}"? ${plan.send_mode === "auto" ? "Its messages will go out without asking you." : "Each message will wait for your approval."}`)) return;
            void run("on", "PATCH", url, { on: !plan.on_at }, () => (plan.on_at ? "Paused. Nothing more goes out." : "On. New leads join it in a few minutes."));
          }}
        >
          {plan.on_at ? "Pause this plan" : "Turn on this plan"}
        </Button>
      </div>
      {notes.map((n) => (
        <p key={n} className="text-[14px] text-[var(--yellow)]">{n}</p>
      ))}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Leads in it" value={r.active} />
        <Stat label="Waiting for you" value={r.waiting} tone={r.waiting ? "yellow" : "neutral"} />
        <Stat label="Sent" value={r.sent} />
        <Stat label="Replied" value={r.replied} />
        <Stat label="Booked" value={r.booked} />
      </div>
      <FormField label="Sending" htmlFor={`mode-${plan.id}`}>
        <Select id={`mode-${plan.id}`} value={plan.send_mode} disabled={busy !== null} className="sm:max-w-[320px]" onChange={(e) => run("mode", "PATCH", url, { send_mode: e.target.value }, () => "Saved.")}>
          <option value="ask">Ask me first</option>
          <option value="auto">Send automatically</option>
        </Select>
      </FormField>
      <ol className="flex flex-col divide-y divide-[var(--hairline)]">
        {steps.map((s) =>
          editing === s.id ? (
            <li key={s.id} className="py-3">
              <StepForm step={s} busy={busy === s.id} onSave={save(s.id, "PATCH", `/api/follow-ups/steps/${s.id}`)} onCancel={() => setEditing(null)} />
            </li>
          ) : (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3">
              <p className="min-w-0 flex-1 basis-64 text-[14.5px] text-[var(--text)]">
                <span className="font-semibold">Day {s.day}, {KIND_LABELS[s.kind].toLowerCase()}.</span> {s.brief}
              </p>
              <div className="flex gap-2">
                <Button type="button" disabled={busy !== null} aria-label={`Edit the day ${s.day} ${s.kind}`} onClick={() => setEditing(s.id)}>Edit</Button>
                <Button type="button" loading={busy === `x${s.id}`} disabled={busy !== null} aria-label={`Remove the day ${s.day} ${s.kind}`} onClick={() => window.confirm(`Remove the day ${s.day} ${s.kind} from this plan? Messages already sent stay in the history.`) && void run(`x${s.id}`, "DELETE", `/api/follow-ups/steps/${s.id}`, {}, () => "Removed.")}>Remove</Button>
              </div>
            </li>
          )
        )}
        {steps.length ? null : <li className="py-3 text-[14px] text-[var(--muted)]">This plan has no steps yet. Add one below.</li>}
      </ol>
      {editing === "new" ? <StepForm step={{}} busy={busy === "new"} onSave={save("new", "POST", url)} onCancel={() => setEditing(null)} /> : <Button type="button" className="self-start" disabled={busy !== null} onClick={() => setEditing("new")}>Add a step</Button>}
      <ActionMessage message={message} />
    </Card>
  );
}
