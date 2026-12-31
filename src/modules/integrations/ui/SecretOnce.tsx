"use client";

import { useState } from "react";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";

/** A secret straight after it is made. It lives only on this screen: closing it is the last time anyone sees it. */
export function SecretOnce({ title, note, secret, onClose }: { title: string; note: string; secret: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Card className="flex flex-col gap-3 border-[var(--mark)]!">
      <h3 className="text-[16px] font-semibold">{title}</h3>
      <p className="text-[14px] text-[var(--muted)]">{note} It is shown only this once.</p>
      <code className="break-all rounded-[10px] bg-[var(--ground)] px-3 py-2 text-[14px]">{secret}</code>
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          variant="primary"
          onClick={async () => {
            await navigator.clipboard.writeText(secret).then(() => setCopied(true), () => setCopied(false));
          }}
        >
          {copied ? "Copied" : "Copy"}
        </Button>
        <Button type="button" onClick={onClose}>
          I saved it
        </Button>
      </div>
    </Card>
  );
}
