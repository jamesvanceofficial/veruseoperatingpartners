"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input, Textarea } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";
import { ListFields } from "./ImportForm";

const FIELDS = [
  { key: "phone", label: "Phone number", type: "tel", hint: "Any common way of writing it. This or an email is needed." },
  { key: "email", label: "Email", type: "email", hint: "Their own work address, not info@." },
  { key: "first_name", label: "First name" }, { key: "last_name", label: "Last name" },
  { key: "company", label: "Business" }, { key: "title", label: "Job title" },
  { key: "industry", label: "Business type", hint: "The call script says it: \"I work with roofing owners\"." }, { key: "website", label: "Website" },
  { key: "city", label: "City" }, { key: "state", label: "State" },
] as { key: string; label: string; type?: string; hint?: string }[];
type Saved = { id: string; known: boolean; note: string | null };

/** One person, typed in. The same checks as an import. */
export function AddProspectForm({ lists, list }: { lists: string[]; list?: string }) {
  const { busy, message, run } = useAction();
  const [saved, setSaved] = useState<Saved | null>(null);
  return (
    <Card>
      <form
        className="flex flex-col gap-5"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          setSaved(null);
          const r = await run<Saved>("add", "POST", "/api/outreach/prospects", { action: "add", ...Object.fromEntries(new FormData(form)) }, (d) => [d.known ? "COMPASS had them already. They are on the list now, with what was missing filled in." : "Added.", d.note].filter(Boolean).join(" "));
          if (!r.ok) return;
          setSaved(r.data);
          for (const f of FIELDS) (form.elements.namedItem(f.key) as HTMLInputElement).value = "";
          (form.elements.namedItem("why_fit") as HTMLTextAreaElement).value = "";
        }}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {FIELDS.map((f) => (
            <FormField key={f.key} label={f.label} htmlFor={`new-${f.key}`} hint={f.hint}>
              <Input id={`new-${f.key}`} name={f.key} type={f.type ?? "text"} autoComplete="off" maxLength={200} />
            </FormField>
          ))}
        </div>
        <FormField label="Why they fit" htmlFor="new-why"><Textarea id="new-why" name="why_fit" rows={2} maxLength={500} /></FormField>
        <ListFields lists={lists} id="new" suggested={list} />
        <Button type="submit" variant="primary" className="min-h-11 self-start" loading={busy === "add"} disabled={busy !== null}>Add them</Button>
        <ActionMessage message={message} />
        {saved ? <Link href={`/marketing/outreach/prospects/${saved.id}`} className="text-link inline-flex min-h-11 items-center self-start text-[14.5px]">Open their page</Link> : null}
      </form>
    </Card>
  );
}
