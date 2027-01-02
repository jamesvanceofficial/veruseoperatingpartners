"use client";

import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input, Select } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";
import { IMPORT_FIELDS, matchColumns, parseCsv, type Mapping } from "../csv";
import type { ImportSummary } from "../importer";
import { ImportResult } from "./ImportResult";

type File_ = { name: string; text: string; headers: string[]; rows: string[][] };

/** Choose a file, check which column is which, import. Nobody is emailed by an import. */
export function ImportForm({ lists }: { lists: string[] }) {
  const { busy, message, setMessage, run } = useAction();
  const [file, setFile] = useState<File_ | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [result, setResult] = useState<ImportSummary | null>(null);

  async function choose(chosen: File | undefined) {
    setResult(null);
    setMessage(null);
    setFile(null);
    if (!chosen) return;
    const text = await chosen.text();
    const [headers, ...rows] = parseCsv(text);
    if (!headers || !rows.length) return setMessage({ ok: false, text: "That file has no rows COMPASS can read. Export it as CSV and try again." });
    setMapping(matchColumns(headers));
    setFile({ name: chosen.name, text, headers, rows });
  }

  return (
    <Card className="flex flex-col gap-5">
      <div>
        <h2 className="text-[18px] font-semibold">From a CSV file</h2>
        <p className="max-w-[80ch] text-[14px] text-[var(--muted)]">An Apollo export is matched by itself. For any other file, check the columns below. People COMPASS knows already join the list without a second record. Each person needs a phone number or an email, or both. Duplicates, bad or shared addresses, and anyone who is already a lead, client or contact, disqualified or on the stop list are left out.</p>
      </div>
      <FormField label="File" htmlFor="import-file">
        <input id="import-file" type="file" accept=".csv,text/csv" className="text-[14px] file:mr-3 file:min-h-10 file:cursor-pointer file:rounded-full file:border file:border-solid file:border-[var(--hairline)] file:bg-transparent file:px-4 file:font-semibold file:text-[var(--text)]" onChange={(e) => choose(e.target.files?.[0])} />
      </FormField>
      {file ? (
        <form
          className="flex flex-col gap-5"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            const r = await run<ImportSummary>("import", "POST", "/api/outreach/import", { csv: file.text, file_name: file.name, mapping, list: form.get("list"), tags: form.get("tags") });
            if (!r.ok) return;
            setResult(r.data);
            setFile(null);
          }}
        >
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-3 text-[14.5px]">
              {file.rows.length.toLocaleString("en-US")} {file.rows.length === 1 ? "row" : "rows"} in {file.name}. Which column is which?
            </legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {IMPORT_FIELDS.map((f) => {
                const at = mapping[f.key];
                const example = at === undefined ? null : file.rows.map((r) => r[at]).find(Boolean);
                return (
                  <FormField key={f.key} label={f.key === "email" || f.key === "phone" ? `${f.label} (one of these two is needed)` : f.label} htmlFor={`map-${f.key}`} hint={at === undefined ? undefined : example ? `For example: ${example.slice(0, 60)}` : "This column is empty."}>
                    <Select id={`map-${f.key}`} value={at ?? ""} onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value === "" ? undefined : Number(e.target.value) }))}>
                      <option value="">Not in the file</option>
                      {file.headers.map((h, i) => (
                        <option key={i} value={i}>
                          {h || `Column ${i + 1}`}
                        </option>
                      ))}
                    </Select>
                  </FormField>
                );
              })}
            </div>
          </fieldset>
          <ListFields lists={lists} id="csv" suggested={file.name.replace(/\.csv$/i, "")} />
          <Button type="submit" variant="primary" className="self-start" loading={busy === "import"} disabled={busy !== null || (mapping.email === undefined && mapping.phone === undefined)}>
            Import
          </Button>
          {busy === "import" ? <p className="text-[14px] text-[var(--muted)]">Checking every address. A large file can take a minute or two.</p> : null}
        </form>
      ) : null}
      <ActionMessage message={message} />
      {result ? <ImportResult r={result} /> : null}
    </Card>
  );
}

export function ListFields({ lists, id, suggested }: { lists: string[]; id: string; suggested?: string }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <FormField label="Put them on the list" htmlFor={`${id}-list`} hint="A new name makes a new list.">
        <Input id={`${id}-list`} name="list" list={`${id}-lists`} required maxLength={80} autoComplete="off" defaultValue={suggested} />
        <datalist id={`${id}-lists`}>
          {lists.map((l) => (
            <option key={l} value={l} />
          ))}
        </datalist>
      </FormField>
      <FormField label="Tags" htmlFor={`${id}-tags`} hint="Separate them with commas.">
        <Input id={`${id}-tags`} name="tags" autoComplete="off" />
      </FormField>
    </div>
  );
}
