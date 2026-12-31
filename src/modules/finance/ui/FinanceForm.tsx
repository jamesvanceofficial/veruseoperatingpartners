"use client";

import { useRouter } from "next/navigation";
import { useRef } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input, Select, Textarea } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";

export type Option = { value: string; label: string };
export type Field = { name: string; label: string; type?: "text" | "number" | "date" | "select" | "notes"; options?: Option[]; required?: boolean; value?: string | number | null; hint?: string; max?: string };

/** Adds or changes one Finance record. `id` makes it an edit. */
export function FinanceForm({ kind, id, title, fields, submit, backTo }: { kind: "costs" | "outside-clients" | "revenue"; id?: string; title: string; fields: Field[]; submit: string; /** Where to go after saving an edit, or a record started from a suggestion. */ backTo?: string }) {
  const { busy, message, run } = useAction();
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);

  async function save(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    const result = await run("save", id ? "PATCH" : "POST", `/api/finance/${kind}${id ? `/${id}` : ""}`, body, () => "Saved.");
    if (!result.ok) return;
    form.current?.reset();
    if (backTo) router.push(backTo, { scroll: false });
  }

  return (
    <form ref={form} onSubmit={save}>
      <Card className="flex flex-col gap-5">
        <h3 className="text-[17px] font-semibold text-[var(--text)]">{title}</h3>
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map((f) => {
            const key = `${kind}-${f.name}`;
            const common = { id: key, name: f.name, required: f.required, defaultValue: f.value ?? "" };
            return (
              <div key={f.name} className={f.type === "notes" ? "sm:col-span-2 lg:col-span-3" : undefined}>
                <FormField label={f.label} htmlFor={key} hint={f.hint}>
                  {f.type === "select" ? (
                    <Select {...common}>
                      {(f.options ?? []).map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </Select>
                  ) : f.type === "notes" ? (
                    <Textarea {...common} rows={2} />
                  ) : (
                    <Input {...common} type={f.type ?? "text"} max={f.max} {...(f.type === "number" ? { min: "0.01", step: "0.01", inputMode: "decimal" as const } : {})} />
                  )}
                </FormField>
              </div>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="primary" loading={busy === "save"}>
            {submit}
          </Button>
          {backTo ? (
            <Button type="button" variant="ghost" onClick={() => router.push(backTo, { scroll: false })}>
              Cancel
            </Button>
          ) : null}
          <ActionMessage message={message} />
        </div>
      </Card>
    </form>
  );
}
