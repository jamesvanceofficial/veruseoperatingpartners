"use client";

import { Button } from "@/shared/ui/Button";
import { toCsv, type Cell } from "../rules";

/** Saves the table beside it as a file any spreadsheet opens. */
export function CsvButton({ name, rows }: { name: string; rows: Cell[][] }) {
  function save() {
    const url = URL.createObjectURL(new Blob(["\ufeff", toCsv(rows)], { type: "text/csv;charset=utf-8" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: `${name}.csv` });
    a.click();
    URL.revokeObjectURL(url);
  }
  return (
    <Button type="button" variant="secondary" onClick={save} aria-label={`Export ${name} as CSV`}>
      Export CSV
    </Button>
  );
}
