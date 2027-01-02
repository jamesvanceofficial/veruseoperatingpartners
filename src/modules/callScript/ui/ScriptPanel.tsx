"use client";

import Link from "next/link";
import { useState } from "react";
import { formatDateTime, fromDatetimeLocalValue } from "@/shared/format";
import { formatPhone } from "@/shared/phone";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { buttonClassName } from "@/shared/ui/buttonStyles";
import { FormField, Input, Select, Textarea } from "@/shared/ui/FormField";
import { LinkButton } from "@/shared/ui/LinkButton";
import { useAction } from "@/shared/ui/useAction";
import { OUTCOME_WORDS, SHEET_FIELDS, type Outcome, type Script, type Sheet } from "../script";
import { Say } from "./Say";

type Props = {
  /** Where its buttons go. `slots` null: no lead to book for, so the call is scheduled by hand. */
  at: { url: string; call: Record<string, string>; slots: string | null; text: string | null; print?: string; schedule?: string };
  /** Somebody on a list, who isn't a lead yet. */
  cold?: { name: string; company: string; email: string };
  script: Script;
  known: [string, string][];
  /** The assistant wrote the two lines that are marked. */
  written: boolean;
  saved: Sheet;
  savedAt: string | null;
  heard: (Sheet & { at: string | null }) | null;
  phone: string | null;
  /** Why COMPASS can't place the call, or null. */
  callsOff: string | null;
  /** Why no text can be sent, or null. */
  textOff: string | null;
  tries: number;
  upcoming: string | null;
};
const ORDER: Outcome[] = ["booked", "call_back", "no_answer", "not_a_fit"];
const COLD_ORDER: Outcome[] = [...ORDER, "do_not_call"];

export function ScriptPanel(p: Props) {
  const withHeard = (mine: Sheet) => (p.heard ? (Object.fromEntries(SHEET_FIELDS.map(({ key }) => [key, mine[key] || p.heard![key]])) as Sheet) : mine);
  const [sheet, setSheet] = useState<Sheet>(() => withHeard(p.saved));
  // A breakdown that arrives while the page is open fills only what is still empty.
  const heardAt = p.heard?.at ?? null;
  const [seenAt, setSeenAt] = useState(heardAt);
  if (heardAt !== seenAt) {
    setSeenAt(heardAt);
    if (heardAt) setSheet(withHeard(sheet));
  }
  const [open, setOpen] = useState<Outcome | null>(null);
  const [slots, setSlots] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);
  const call = useAction();
  const notes = useAction();
  const after = useAction();
  const text = useAction();
  const url = p.at.url;
  const changed = SHEET_FIELDS.some(({ key }) => sheet[key] !== p.saved[key]);

  const save = () => notes.run("save", "PATCH", url, sheet, () => p.cold ? "Saved." : "Saved to Notes and What has happened.");
  async function finish(outcome: Outcome, more: Record<string, unknown> = {}) {
    // What was typed goes with it, so nothing is lost when the page moves on.
    if (changed && !(await save()).ok) return;
    const done = await after.run<{ message: string }>(outcome, "POST", url, { outcome, ...more }, (d) => d.message);
    if (done.ok) setOpen(outcome === "no_answer" ? "no_answer" : null);
  }
  async function choose(outcome: Outcome) {
    after.setMessage(null);
    if (outcome === "no_answer") return finish("no_answer");
    if (outcome === "do_not_call") return window.confirm("Mark this number do not call? It is never called again, whatever list it comes in on. This can't be undone here.") ? finish("do_not_call") : undefined;
    setOpen(outcome);
    if (outcome === "booked" && p.at.slots && !slots) {
      const got = await after.run<{ slots: string[] }>("slots", "POST", p.at.slots, { slots: true });
      if (got.ok) setSlots(got.data.slots);
      else setOpen(null);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(p.script.text);
      setCopied(true);
    } catch {
      text.setMessage({ ok: false, text: "Your browser didn't allow copying. Select the text and copy it yourself." });
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        {!p.phone ? (
          <p className="text-[14.5px] text-[var(--text)]">There is no phone number on file for them.</p>
        ) : p.callsOff && p.cold ? (
          <>
            {/* Tap to call where there is a phone to call with; the number to dial anywhere else. */}
            <span className="hidden [@media(pointer:coarse)]:contents"><a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className={buttonClassName({ variant: "primary", className: "min-h-11" })}>Call {formatPhone(p.phone)}</a></span>
            <span className="text-[20px] font-semibold tabular-nums [@media(pointer:coarse)]:hidden">{formatPhone(p.phone)}</span>
          </>
        ) : p.callsOff ? (
          <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`} className={buttonClassName({ variant: "primary" })}>Call {formatPhone(p.phone)}</a>
        ) : (
          <Button type="button" variant="primary" loading={call.busy === "call"} disabled={call.busy !== null} onClick={() => call.run<{ message: string }>("call", "POST", "/api/calls", p.at.call, (d) => d.message)}>Call {formatPhone(p.phone)}</Button>
        )}
        {p.at.print ? <LinkButton href={p.at.print}>Print view</LinkButton> : null}
        {p.phone && p.callsOff ? <p className="basis-full text-[14px] text-[var(--muted)]">This uses your own phone. {p.callsOff}</p> : null}
        <ActionMessage message={call.message} />
      </div>

      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 border-y border-[var(--hairline)] py-4 sm:grid-cols-2 xl:grid-cols-4">
        {p.known.map(([label, value]) => (
          <div key={label} className="min-w-0">
            <dt className="section-label">{label}</dt>
            <dd className="mt-0.5 text-[14.5px] text-[var(--text)] [overflow-wrap:anywhere]">{value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid grid-cols-1 items-start gap-8 xl:grid-cols-[minmax(0,1fr)_minmax(320px,400px)]">
        <div className="flex min-w-0 flex-col gap-6">
          <p className="text-[16px] font-semibold leading-snug text-[var(--accent-text)]">Goal: {p.script.goal}</p>
          <ol className="flex flex-col gap-6">
            {p.script.steps.map((s, i) => (
              <li key={s.title} className="flex gap-3.5">
                <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--mark)] text-[14px] font-bold text-[var(--ground)]">{i + 1}</span>
                <div className="flex min-w-0 flex-col gap-2.5">
                  <h3 className="pt-0.5 text-[15px] font-semibold leading-snug text-[var(--muted)]">{s.title}</h3>
                  {s.lines.map((l) => (
                    <p key={l.say} className="max-w-[72ch] text-[17px] leading-relaxed text-[var(--text)] [overflow-wrap:anywhere]">
                      {l.when ? <span className="block text-[14px] text-[var(--muted)]">{l.when}</span> : null}
                      <Say say={l.say} sheet={sheet} />
                    </p>
                  ))}
                </div>
              </li>
            ))}
          </ol>
          <p className="text-[14px] text-[var(--muted)]">{p.written ? "The assistant wrote the opening reason and the first question from their answers." : p.cold ? "The opening reason and the first question are prepared lines for someone you have never spoken to." : "The opening reason and the first question are prepared lines, picked by their weakest area or the ad they clicked."}</p>
          <div className="flex flex-col gap-3">
            <h3 className="text-[17px] leading-tight text-[var(--text)]">When they push back</h3>
            <p className="text-[14px] text-[var(--muted)]">Agree, ask one question, go back to booking.</p>
            <dl className="flex flex-col divide-y divide-[var(--hairline)]">
              {p.script.push.map((x) => (
                <div key={x.they} className="grid grid-cols-1 gap-x-5 gap-y-1 py-3 sm:grid-cols-[200px_minmax(0,1fr)]">
                  <dt className="text-[15px] font-semibold text-[var(--text)]">&ldquo;{x.they}&rdquo;</dt>
                  <dd className="text-[15.5px] leading-relaxed text-[var(--text)]"><Say say={x.say} sheet={sheet} /></dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-7 xl:sticky xl:top-20">
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <h3 className="text-[17px] leading-tight text-[var(--text)]">Write down during the call</h3>
            {p.heard ? <p className="rounded-[12px] border border-[color-mix(in_srgb,var(--mark)_45%,transparent)] px-4 py-3 text-[14px] leading-relaxed text-[var(--text)]">The assistant filled these in from your recorded call{p.heard.at ? ` of ${formatDateTime(p.heard.at)}` : ""}. Check them, then save.</p> : null}
            {SHEET_FIELDS.map((f) => (
              <FormField key={f.key} label={f.label} htmlFor={`sheet-${f.key}`} hint={f.hint}>
                <Textarea id={`sheet-${f.key}`} rows={2} maxLength={1000} value={sheet[f.key]} onChange={(e) => setSheet({ ...sheet, [f.key]: e.target.value })} />
              </FormField>
            ))}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" loading={notes.busy === "save"} disabled={notes.busy !== null || (!changed && !p.heard)}>{p.heard ? "They're right, save them" : "Save notes"}</Button>
              {p.savedAt && !changed && !notes.message ? <span className="text-[14px] text-[var(--muted)]">Saved {formatDateTime(p.savedAt)}</span> : null}
            </div>
            <ActionMessage message={notes.message} />
          </form>

          <section aria-label="After the call" className="flex flex-col gap-4 border-t border-[var(--hairline)] pt-6">
            <h3 className="text-[17px] leading-tight text-[var(--text)]">After the call</h3>
            <div className="grid grid-cols-2 gap-2">
              {(p.cold ? COLD_ORDER : ORDER).map((o) => (
                <Button key={o} type="button" aria-pressed={open === o} className="min-h-11" loading={after.busy === o || (o === "booked" && after.busy === "slots")} disabled={after.busy !== null || notes.busy !== null} onClick={() => choose(o)}>{OUTCOME_WORDS[o]}</Button>
              ))}
            </div>
            {open === "booked" ? (
              p.upcoming ? (
                <p className="text-[14.5px] text-[var(--text)]">They already have a call booked for {formatDateTime(p.upcoming)}. Open it under Calls to move it.</p>
              ) : !p.at.slots ? (
                <div className="flex flex-col items-start gap-3 text-[14.5px] text-[var(--text)]"><p>They didn&apos;t come in through a form, so schedule it by hand.</p>{p.at.schedule ? <LinkButton href={p.at.schedule}>Schedule the call</LinkButton> : null}</div>
              ) : slots && !slots.length ? (
                <p className="text-[14.5px] text-[var(--text)]">No open times in the next two weeks. Change your hours in Settings.</p>
              ) : slots ? (
                <form
                  className="flex flex-col gap-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void finish("booked", Object.fromEntries(new FormData(e.currentTarget)));
                  }}
                >
                  <FormField label="Time of the walkthrough, your time" htmlFor="walkthrough-at">
                    <Select id="walkthrough-at" name="at">{slots.map((s) => <option key={s} value={s}>{formatDateTime(s)}</option>)}</Select>
                  </FormField>
                  {p.cold ? (
                    <>
                      <FormField label="Their name" htmlFor="walkthrough-name"><Input id="walkthrough-name" name="name" required maxLength={120} defaultValue={p.cold.name} /></FormField>
                      <FormField label="Business" htmlFor="walkthrough-company"><Input id="walkthrough-company" name="company" required maxLength={160} defaultValue={p.cold.company} /></FormField>
                      <FormField label="Email for the invite" htmlFor="walkthrough-email" hint="Without one they get no invite and no reminder."><Input id="walkthrough-email" name="email" type="email" maxLength={200} defaultValue={p.cold.email} /></FormField>
                    </>
                  ) : null}
                  <Button type="submit" variant="primary" loading={after.busy === "booked"} disabled={after.busy !== null}>{p.cold ? "Book the walkthrough" : "Book it and send the invite"}</Button>
                </form>
              ) : null
            ) : null}
            {open === "call_back" ? (
              <form
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void finish("call_back", { at: fromDatetimeLocalValue(String(new FormData(e.currentTarget).get("at"))) });
                }}
              >
                <FormField label="When to call back, your time" htmlFor="call-back-at"><Input id="call-back-at" name="at" type="datetime-local" required /></FormField>
                <Button type="submit" variant="primary" loading={after.busy === "call_back"} disabled={after.busy !== null}>Save the call back</Button>
              </form>
            ) : null}
            {open === "not_a_fit" ? (
              <form
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void finish("not_a_fit", { reason: String(new FormData(e.currentTarget).get("reason")) });
                }}
              >
                <FormField label="Why aren't they a fit?" htmlFor="no-fit-reason" hint={p.cold ? "Their emails stop and they leave the call list for good." : "All follow-ups stop. You can undo it."}><Input id="no-fit-reason" name="reason" required maxLength={200} /></FormField>
                <Button type="submit" variant="primary" loading={after.busy === "not_a_fit"} disabled={after.busy !== null}>Mark as not a fit</Button>
              </form>
            ) : null}
            <ActionMessage message={after.message} />
            {p.tries ? <p className="text-[14px] text-[var(--muted)]">{p.tries === 1 ? "1 try" : `${p.tries} tries`} without an answer so far.{p.cold ? "" : " After three on three days, the follow-up plan takes over."}</p> : null}
          </section>

          <section aria-label="No answer" className={`flex flex-col gap-4 rounded-[14px] border p-4 ${open === "no_answer" ? "border-[var(--mark)]" : "border-[var(--hairline)]"}`}>
            <h3 className="text-[17px] leading-tight text-[var(--text)]">No answer</h3>
            <div>
              <h4 className="section-label">Voicemail</h4>
              <p className="mt-1 text-[15.5px] leading-relaxed text-[var(--text)]">{p.script.voicemail}</p>
            </div>
            <div>
              <h4 className="section-label">Then text</h4>
              <p className="mt-1 text-[15.5px] leading-relaxed text-[var(--text)]">{p.script.text}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={copy}>{copied ? "Copied" : "Copy the text"}</Button>
              <Button type="button" loading={text.busy === "text"} disabled={text.busy !== null || Boolean(p.textOff) || !p.at.text} onClick={() => text.run<{ message: string }>("text", "POST", p.at.text!, { action: "text", body: p.script.text }, (d) => d.message)}>Send text</Button>
            </div>
            {p.textOff ? <p className="text-[14px] text-[var(--muted)]">{p.textOff} {/Twilio|Settings/.test(p.textOff) ? <Link href="/settings/integrations" className="text-link">Open Integrations</Link> : null}</p> : null}
            <ActionMessage message={text.message} />
          </section>
        </div>
      </div>
    </div>
  );
}
