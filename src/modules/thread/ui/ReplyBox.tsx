"use client";

import { formatPhone } from "@/shared/phone";
import Link from "next/link";
import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { FormField, Input, Textarea } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";
import type { Ways } from "../actions";

type Way = "text" | "email" | "chat" | "call" | "note";
const LABELS: Record<Way, string> = { text: "Text", email: "Email", chat: "Website chat", call: "Call", note: "Note" };
const SEND: Record<Way, string> = { text: "Send text", email: "Send email", chat: "Send", call: "Call now", note: "Save note" };

/** One box for every way to answer. A way that can't be used says why, and where to switch it on. */
export function ReplyBox({ threadKey, orgId, ways, calls, subject, start }: { threadKey: string; orgId: string | null; ways: Ways; /** Why calling is off, or null. */ calls: string | null; subject: string; start?: Way }) {
  const shown: Way[] = orgId ? ["text", "email", ...(ways.chat ? [] : (["chat"] as const)), "call", "note"] : ["chat"];
  const off: Record<Way, string | null> = { text: ways.text, email: ways.email, chat: ways.chat, call: calls, note: null };
  const [way, setWay] = useState<Way>(start && shown.includes(start) ? start : (shown.find((w) => !off[w] && w !== "call") ?? "note"));
  const [body, setBody] = useState("");
  const [title, setTitle] = useState(subject);
  const { busy, message, run, setMessage } = useAction();
  const url = `/api/threads/${encodeURIComponent(threadKey)}`;
  const problem = off[way];
  const canConnect = way === "call" ? true : way === "text" && !ways.textIsTheirs;

  async function send() {
    if (way === "call") return void run<{ message: string }>("send", "POST", "/api/calls", { orgId }, (d) => d.message);
    const sent = await run<{ message: string }>("send", "POST", url, { action: way, body, ...(way === "email" ? { subject: title } : {}) }, (d) => d.message);
    if (sent.ok) setBody("");
  }
  async function draft() {
    const made = await run<{ draft: string }>("draft", "POST", url, { action: "draft", channel: way });
    if (made.ok) {
      setBody(made.data.draft);
      setMessage({ ok: true, text: "Here is a draft. Check it, change what you like, then send it." });
    }
  }

  return (
    <form
      id="reply"
      className="flex scroll-mt-24 flex-col gap-3 border-t border-[var(--hairline)] pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <div role="group" aria-label="How to answer" className="flex flex-wrap gap-2">
        {shown.map((w) => (
          <button key={w} type="button" aria-pressed={way === w} onClick={() => setWay(w)} className={`focus-ring inline-flex min-h-11 items-center rounded-full border px-4 text-[14px] font-medium ${way === w ? "border-[var(--mark)] text-[var(--accent-text)]" : "border-[var(--hairline-strong)] text-[var(--text)]"} ${off[w] ? "opacity-60" : ""}`}>
            {LABELS[w]}
            {off[w] ? " (off)" : ""}
          </button>
        ))}
      </div>
      {problem ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[14px] text-[var(--muted)]">
          <p>{problem}</p>
          {canConnect ? <Link href="/settings/integrations" className="text-link inline-flex min-h-11 items-center">Open Settings &gt; Integrations</Link> : null}
          {way === "call" && ways.phone ? <a href={`tel:${ways.phone.replace(/[^\d+]/g, "")}`} className="text-link inline-flex min-h-11 items-center">Call {formatPhone(ways.phone)} from your own phone</a> : null}
        </div>
      ) : null}
      {way === "call" ? (
        problem ? null : <p className="text-[14px] text-[var(--muted)]">Your own phone rings first. Pick up and press any key, and COMPASS connects them.</p>
      ) : (
        <>
          {way === "email" && !problem ? (
            <FormField label="Subject" htmlFor={`subject-${threadKey}`}>
              <Input id={`subject-${threadKey}`} value={title} maxLength={150} onChange={(e) => setTitle(e.target.value)} />
            </FormField>
          ) : null}
          <Textarea aria-label={way === "note" ? "Your note" : "Your message"} rows={4} value={body} disabled={Boolean(problem)} maxLength={way === "text" ? 1500 : 5000} placeholder={way === "note" ? "Only VERUS sees this" : "Write your message"} onChange={(e) => setBody(e.target.value)} />
        </>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={busy === "send"} disabled={busy !== null || Boolean(problem) || (way !== "call" && !body.trim())}>
          {SEND[way]}
        </Button>
        {way !== "note" && way !== "call" ? (
          <Button type="button" loading={busy === "draft"} disabled={busy !== null || Boolean(ways.draft) || Boolean(problem)} onClick={draft}>
            Have the assistant draft it
          </Button>
        ) : null}
        {ways.draft && way !== "note" && way !== "call" ? (
          <span className="flex flex-wrap items-center gap-x-3 text-[14px] text-[var(--muted)]">
            {ways.draft}
            <Link href="/settings/integrations" className="text-link inline-flex min-h-11 items-center">Connect it</Link>
          </span>
        ) : null}
      </div>
      <ActionMessage message={message} />
    </form>
  );
}
