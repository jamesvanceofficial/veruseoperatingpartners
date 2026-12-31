"use client";

import { useEffect, useRef } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Textarea } from "@/shared/ui/FormField";
import { LocalTime } from "@/shared/ui/LocalTime";
import { useAction } from "@/shared/ui/useAction";
import { CHANNEL_LABELS, STATUS_LABELS, STATUS_TONE } from "../rules";
import type { Thread as ThreadData } from "../staff";

/** One conversation: every message with who sent it, and the owner's controls. */
export function Thread({ thread, assistant, markAsRead }: { thread: ThreadData; assistant: string; markAsRead?: boolean }) {
  const { conversation: c, messages } = thread;
  const { busy, message, run } = useAction();
  const url = `/api/assistant/conversations/${c.id}`;
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages.length]);
  useEffect(() => {
    if (markAsRead && c.unread) void fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "read" }) });
  }, [markAsRead, c.unread, url]);

  const who = { assistant, owner: "You", lead: c.lead?.full_name ?? "Visitor", note: "Note" };
  const mine = Boolean(c.taken_over_at);
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-1 text-[16px] font-semibold text-[var(--text)]">{CHANNEL_LABELS[c.channel]}</h3>
        <Badge tone={STATUS_TONE[c.status]}>{STATUS_LABELS[c.status]}</Badge>
        {mine ? <Badge tone="accent">You took over</Badge> : null}
        <span className="text-[14px] text-[var(--muted)]">From {c.source}. Started <LocalTime value={c.created_at} />.</span>
      </div>
      {c.status_reason ? <p className="text-[14px] text-[var(--muted)]">Why: {c.status_reason}.</p> : null}
      <ol ref={list} className="flex max-h-[520px] flex-col gap-3 overflow-y-auto pr-1" tabIndex={0} aria-label="Messages, oldest first">
        {messages.map((m) => (
          <li key={m.id} className={m.sender === "note" ? "text-center text-[13px] text-[var(--muted)]" : `flex max-w-[88%] flex-col gap-1 sm:max-w-[70%] ${m.sender === "lead" ? "self-start" : "items-end self-end"}`}>
            {m.sender === "note" ? (
              m.body
            ) : (
              <>
                <span className="text-[13px] text-[var(--muted)]">
                  {who[m.sender]}, <LocalTime value={m.created_at} />
                  {m.status === "queued" || m.status === "sending" ? ", waiting to go out" : m.status === "delivered" ? ", delivered" : ""}
                </span>
                <p className={`whitespace-pre-wrap rounded-[14px] border px-4 py-2.5 text-[14.5px] leading-relaxed text-[var(--text)] ${m.sender === "lead" ? "border-[var(--hairline)]" : m.sender === "owner" ? "border-[var(--mark)]" : "border-[var(--hairline-strong)] bg-[var(--surface-strong)]"}`}>{m.body}</p>
                {m.status === "failed" ? <span className="text-[13px] text-[var(--red)]">{m.error ?? "Not sent"}</span> : null}
              </>
            )}
          </li>
        ))}
        {messages.length ? null : <li className="text-[14px] text-[var(--muted)]">No messages yet.</li>}
      </ol>
      {c.status === "stopped" ? (
        <p className="text-[14px] text-[var(--muted)]">Nothing more can be sent here.</p>
      ) : mine ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const sent = await run<{ message: string }>("reply", "POST", url, { text: new FormData(form).get("text") }, (d) => d.message);
            if (sent.ok) form.reset();
          }}
        >
          <label htmlFor={`reply-${c.id}`} className="section-label">
            Your reply, sent as {c.channel === "web" ? "a chat message" : c.channel === "text" ? "a text" : "an email"}
          </label>
          <Textarea id={`reply-${c.id}`} name="text" rows={3} required maxLength={c.channel === "text" ? 1500 : 5000} />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" loading={busy === "reply"} disabled={busy !== null}>
              Send
            </Button>
            <Button type="button" loading={busy === "back"} disabled={busy !== null} onClick={() => run("back", "PATCH", url, { action: "hand_back" }, () => "Handed back. The assistant answers from the next message on.")}>
              Hand back
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="primary" loading={busy === "take"} disabled={busy !== null} onClick={() => run("take", "PATCH", url, { action: "take_over" }, () => "It's yours. The assistant is quiet until you hand it back.")}>
            Take over
          </Button>
          {c.status === "needs_you" ? (
            <Button type="button" loading={busy === "back"} disabled={busy !== null} onClick={() => run("back", "PATCH", url, { action: "hand_back" }, () => "Handed back. The assistant answers from the next message on.")}>
              Hand back
            </Button>
          ) : null}
        </div>
      )}
      <ActionMessage message={message} />
    </div>
  );
}
