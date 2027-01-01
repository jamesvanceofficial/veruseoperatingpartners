"use client";

import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { Textarea } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";
import { LocalTime } from "@/shared/ui/LocalTime";
import { OUTCOME_WORDS } from "@/modules/callScript/script";
import type { Call } from "../calls";
import { lengthWords, STATUS_WORDS } from "../twiml";

export type ShownCall = Pick<Call, "id" | "direction" | "status" | "error" | "recording_sid" | "words_status" | "words_problem" | "transcript" | "breakdown" | "breakdown_status" | "breakdown_problem" | "notes" | "seconds" | "recorded" | "own_phone" | "outcome" | "call_back_at" | "handed_over">;

/** What came of one call: its length, recording, words and breakdown, or why one of them is missing. */
export function CallDetails({ call: c }: { call: ShownCall }) {
  const { busy, message, run } = useAction();
  const [writing, setWriting] = useState(false);
  const [notes, setNotes] = useState(c.notes ?? "");
  const url = `/api/calls/${c.id}`;
  const length = lengthWords(c.seconds);
  const missing = c.words_status === "failed" ? `The call wasn't written down. ${c.words_problem ?? ""}`.trim() : c.breakdown_status === "failed" ? `No breakdown yet. ${c.breakdown_problem ?? ""}`.trim() : null;
  return (
    <div className="flex flex-col gap-2 text-[14.5px] leading-relaxed">
      <p className="text-[var(--text)]">
        {c.direction === "in" ? "They called." : c.own_phone ? "You called from your own phone." : "You called."} {STATUS_WORDS[c.status]}
        {length ? `, ${length}` : ""}.
      </p>
      {c.outcome && c.outcome !== "no_answer" ? <p className="font-medium text-[var(--text)]">{OUTCOME_WORDS[c.outcome]}{c.call_back_at ? <>: <LocalTime value={c.call_back_at} /></> : null}.</p> : null}
      {c.handed_over ? <p className="text-[14px] text-[var(--muted)]">Third day without an answer, so the follow-up plan took over.</p> : null}
      {c.error ? <p className="text-[14px] text-[var(--muted)]">{c.error}.</p> : null}
      {c.recording_sid ? <audio controls preload="none" src={`${url}/recording`} className="w-full max-w-[420px]" aria-label="Recording of the call" /> : null}
      {c.words_status === "waiting" && c.status === "completed" ? <p className="text-[14px] text-[var(--muted)]">Twilio is writing down what was said.</p> : null}
      {c.breakdown_status === "waiting" ? <p className="text-[14px] text-[var(--muted)]">The assistant is writing the breakdown.</p> : null}
      {c.breakdown ? <p className="whitespace-pre-wrap text-[var(--text)]">{c.breakdown}</p> : null}
      {missing ? <p className="text-[14px] text-[var(--muted)]">{missing.replace(/\.?$/, ".")}</p> : null}
      {c.transcript ? (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-[14px] font-medium">Every word</summary>
          <p className="whitespace-pre-wrap text-[14px] text-[var(--muted)]">{c.transcript}</p>
        </details>
      ) : null}
      {c.notes && !writing ? <p className="whitespace-pre-wrap text-[var(--text)]">Your notes: {c.notes}</p> : null}
      {writing ? (
        <form
          className="flex flex-col gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if ((await run("notes", "PATCH", url, { notes }, () => "Saved.")).ok) setWriting(false);
          }}
        >
          <Textarea aria-label="Notes about this call" rows={4} value={notes} maxLength={10000} onChange={(e) => setNotes(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" variant="primary" loading={busy === "notes"}>Save notes</Button>
            <Button type="button" onClick={() => setWriting(false)}>Cancel</Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => setWriting(true)}>{c.notes ? "Change notes" : "Add notes"}</Button>
          {c.breakdown_status === "failed" ? <Button type="button" loading={busy === "write"} onClick={() => run("write", "PATCH", url, { action: "write" }, () => "The assistant will write it in the next few minutes.")}>Write the breakdown now</Button> : null}
        </div>
      )}
      <ActionMessage message={message} />
    </div>
  );
}
