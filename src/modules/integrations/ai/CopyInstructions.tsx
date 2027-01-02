"use client";

import { useState } from "react";
import { Button } from "@/shared/ui/Button";

/** Puts the instructions on the clipboard. `text` holds no key. */
export function CopyInstructions({ text }: { text: string }) {
  const [said, setSaid] = useState<string | null>(null);
  return (
    <>
      <Button type="button" variant="primary" onClick={() => navigator.clipboard.writeText(text).then(() => setSaid("Copied. Paste it into the AI, and give it the key as well."), () => setSaid("Your browser didn't allow copying. Use the PDF."))}>
        Copy instructions for the AI
      </Button>
      <p role="status" className="text-[14px] text-[var(--muted)]">{said}</p>
    </>
  );
}
