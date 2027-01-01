"use client";

import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { Input } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";
import type { AdNameKind } from "../names";

/** Gives a campaign, ad set or ad the name you know it by. Nothing changes at Facebook. */
export function RenameAd({ kind, code, name }: { kind: AdNameKind; code: string; name: string | null }) {
  const { busy, message, run } = useAction();
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} aria-label={name ? `Rename ${name}` : `Name ${code}`} className="focus-ring min-h-11 shrink-0 rounded-[8px] px-2 text-[13px] font-medium text-[var(--accent-text)] underline underline-offset-4">
        Rename
      </button>
    );
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if ((await run("save", "PATCH", "/api/ad-names", { kind, code, name: new FormData(e.currentTarget).get("name") })).ok) setOpen(false);
      }}
    >
      <Input name="name" aria-label="New name" defaultValue={name ?? ""} required maxLength={120} autoFocus className="w-56 max-w-full" />
      <Button type="submit" variant="primary" loading={busy === "save"}>Save</Button>
      <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      <ActionMessage message={message} />
    </form>
  );
}
