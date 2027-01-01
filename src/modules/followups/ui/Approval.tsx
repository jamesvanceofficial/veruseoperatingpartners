"use client";

import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { FormField, Input, Textarea } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";

/** A message that waits for a yes. Staff can change the words first. */
export function Approval({ id, enrollmentId, stepId, kind, subject, body }: { id: string; enrollmentId: string; stepId: string; kind: "email" | "text"; subject: string | null; body: string | null }) {
  const [title, setTitle] = useState(subject ?? "");
  const [text, setText] = useState(body ?? "");
  const { busy, message, run } = useAction();
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void run("send", "PATCH", `/api/follow-ups/messages/${id}`, { subject: title, body: text }, () => "Approved. It goes out within sending hours.");
      }}
    >
      {kind === "email" ? (
        <FormField label="Subject" htmlFor={`s-${id}`}>
          <Input id={`s-${id}`} value={title} maxLength={150} required onChange={(e) => setTitle(e.target.value)} />
        </FormField>
      ) : null}
      <Textarea aria-label="The message" rows={kind === "text" ? 3 : 6} value={text} maxLength={kind === "text" ? 1000 : 5000} required onChange={(e) => setText(e.target.value)} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={busy === "send"} disabled={busy !== null}>Approve and send</Button>
        <Button type="button" loading={busy === "skip"} disabled={busy !== null} onClick={() => run("skip", "PATCH", `/api/follow-ups/enrollments/${enrollmentId}`, { action: "skip", stepId }, () => "Skipped.")}>Skip it</Button>
        <ActionMessage message={message} />
      </div>
    </form>
  );
}
