"use client";

import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input, Select } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";
import type { ImportSummary } from "../importer";
import { ListFields } from "./ImportForm";
import { ImportResult } from "./ImportResult";

/** Count first, for free; then pull, which spends Apollo credits. */
export function ApolloPull({ lists }: { lists: string[] }) {
  const { busy, message, run } = useAction();
  const [count, setCount] = useState<number | null>(null);
  const [result, setResult] = useState<ImportSummary | null>(null);
  const [want, setWant] = useState("25");
  return (
    <Card className="flex flex-col gap-5">
      <div>
        <h2 className="text-[18px] font-semibold">Pull from Apollo</h2>
        <p className="max-w-[80ch] text-[14px] text-[var(--muted)]">Counting is free. Pulling uses one Apollo credit for each person whose email it finds. Separate several values with commas.</p>
      </div>
      <form
        className="flex flex-col gap-5"
        onChange={(e) => {
          // Other filters are another count.
          if ((e.target as HTMLElement).dataset.filter) setCount(null);
        }}
        onSubmit={async (e) => {
          e.preventDefault();
          setResult(null);
          const filters = Object.fromEntries(new FormData(e.currentTarget));
          if (count === null) {
            const r = await run<{ count: number }>("count", "POST", "/api/outreach/apollo", { ...filters, action: "count" });
            if (r.ok) setCount(r.data.count);
            return;
          }
          const r = await run<ImportSummary>("pull", "POST", "/api/outreach/apollo", { ...filters, action: "pull" });
          if (r.ok) setResult(r.data);
        }}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <FormField label="Job title" htmlFor="ap-titles">
            <Input id="ap-titles" name="titles" data-filter="1" placeholder="Owner, President" />
          </FormField>
          <FormField label="Industry" htmlFor="ap-industries">
            <Input id="ap-industries" name="industries" data-filter="1" placeholder="Construction" />
          </FormField>
          <FormField label="State" htmlFor="ap-states">
            <Input id="ap-states" name="states" data-filter="1" placeholder="Indiana, Ohio" />
          </FormField>
          <FormField label="Employees from" htmlFor="ap-from">
            <Input id="ap-from" name="employees_from" data-filter="1" type="number" min={1} />
          </FormField>
          <FormField label="Employees to" htmlFor="ap-to">
            <Input id="ap-to" name="employees_to" data-filter="1" type="number" min={1} />
          </FormField>
        </div>
        {count === null ? (
          <Button type="submit" className="self-start" loading={busy === "count"} disabled={busy !== null}>
            Count them
          </Button>
        ) : (
          <>
            <p className="text-[15px]">
              Apollo has <strong className="font-semibold">{count.toLocaleString("en-US")}</strong> people who fit.
            </p>
            {count ? (
              <>
                <div className="w-full sm:w-60">
                  <FormField label="How many to pull" htmlFor="ap-want">
                    <Select id="ap-want" name="want" value={want} onChange={(e) => setWant(e.target.value)}>
                      {["10", "25", "50", "100"].map((n) => (
                        <option key={n}>{n}</option>
                      ))}
                    </Select>
                  </FormField>
                </div>
                <ListFields lists={lists} id="ap" />
                <Button type="submit" variant="primary" className="self-start" loading={busy === "pull"} disabled={busy !== null}>
                  Pull {want}, using up to {want} credits
                </Button>
              </>
            ) : null}
          </>
        )}
      </form>
      <ActionMessage message={message} />
      {result ? <ImportResult r={result} /> : null}
    </Card>
  );
}
