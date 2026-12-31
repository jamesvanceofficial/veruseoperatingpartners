"use client";

import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input, Select, Textarea } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";
import { fillIn, outreachFooter } from "../rules";
import type { Step } from "../types";

export type PreviewPerson = { id: string; label: string; first_name: string | null; company: string | null };
type Words = Pick<Step, "number" | "day_offset" | "subject" | "body">;

/** The emails of a campaign, with what a real prospect would get beside each one. */
export function CampaignEditor({ id, name, steps, people, site, sent }: { id: string; name: string; steps: Step[]; people: PreviewPerson[]; site: string; sent: boolean }) {
  const [title, setTitle] = useState(name);
  const [words, setWords] = useState<Words[]>(steps.map(({ number, day_offset, subject, body }) => ({ number, day_offset, subject, body })));
  const [person, setPerson] = useState("");
  const { busy, message, run } = useAction();
  const who = people.find((p) => p.id === person) ?? { first_name: null, company: null };
  const change = (number: number, part: Partial<Words>) => setWords((all) => all.map((w) => (w.number === number ? { ...w, ...part } : w)));

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void run("save", "PATCH", `/api/outreach/campaigns/${id}`, { name: title, steps: words }, () => "Saved.");
      }}
    >
      <Card className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label="Campaign name" htmlFor="campaign-name">
          <Input id="campaign-name" value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={80} />
        </FormField>
        <FormField label="Preview with" htmlFor="campaign-person" hint={people.length ? undefined : "Import prospects to preview with a real one."}>
          <Select id="campaign-person" value={person} onChange={(e) => setPerson(e.target.value)}>
            <option value="">Nobody: how it reads without a name or company</option>
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </Select>
        </FormField>
        <p className="max-w-[80ch] text-[14px] text-[var(--muted)] sm:col-span-2">
          COMPASS fills in <code>{"{{first_name}}"}</code>, <code>{"{{company}}"}</code> and <code>{"{{link}}"}</code>, the prospect&apos;s own link to the free assessment. The address and the unsubscribe link are always added at the end.
          {sent ? " Emails that already went out keep the words they were sent with." : ""}
        </p>
      </Card>
      {words.map((w) => (
        <Card key={w.number} className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="flex min-w-0 flex-col gap-4">
            <h2 className="text-[17px] font-semibold">Email {w.number}</h2>
            <FormField label="Day" htmlFor={`day-${w.number}`} hint={w.number === 1 ? "The first email goes out on day 0." : "Counted from the first email."}>
              <Input id={`day-${w.number}`} type="number" min={0} max={90} required className="max-w-28" readOnly={w.number === 1} value={Number.isNaN(w.day_offset) ? "" : w.day_offset} onChange={(e) => change(w.number, { day_offset: e.target.valueAsNumber })} />
            </FormField>
            <FormField label="Subject" htmlFor={`subject-${w.number}`}>
              <Input id={`subject-${w.number}`} required maxLength={120} value={w.subject} onChange={(e) => change(w.number, { subject: e.target.value })} />
            </FormField>
            <FormField label="Text" htmlFor={`body-${w.number}`}>
              <Textarea id={`body-${w.number}`} required rows={18} maxLength={5000} value={w.body} onChange={(e) => change(w.number, { body: e.target.value })} />
            </FormField>
          </div>
          <div className="flex min-w-0 flex-col gap-3">
            <h3 className="section-label">What they get</h3>
            <div className="flex-1 rounded-[14px] bg-[var(--ground)] p-4 text-[14.5px] leading-relaxed">
              <p className="mb-3 border-b border-[var(--hairline)] pb-3">
                <span className="text-[var(--muted)]">James Vance, VERUS Operating Partners</span>
                <strong className="block font-semibold">{fillIn(w.subject, who, "")}</strong>
              </p>
              <p className="whitespace-pre-wrap break-words">{fillIn(w.body.trim(), who, `${site}/go/their-own-link`) + outreachFooter(`${site}/unsubscribe/their-own-link`)}</p>
            </div>
            <Button type="button" className="self-start" loading={busy === `test-${w.number}`} disabled={busy !== null} onClick={() => run(`test-${w.number}`, "POST", `/api/outreach/campaigns/${id}/test`, { number: w.number, subject: w.subject, body: w.body, prospect: person || null }, () => `Email ${w.number} is on its way to you.`)}>
              Send test to me
            </Button>
          </div>
        </Card>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={busy === "save"} disabled={busy !== null}>
          Save emails
        </Button>
        <ActionMessage message={message} />
      </div>
    </form>
  );
}
