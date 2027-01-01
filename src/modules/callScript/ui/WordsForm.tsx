"use client";

import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Textarea } from "@/shared/ui/FormField";
import { useAction } from "@/shared/ui/useAction";
import { BLANKS, DEFAULT_WORDS, PARTS, type Words } from "../script";

/** Settings > Assistant > Call script. */
export function WordsForm({ words }: { words: Words }) {
  const { busy, message, run } = useAction();
  const [now, setNow] = useState(words);
  return (
    <section aria-labelledby="call-script">
      <Card className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h2 id="call-script" className="scroll-mt-24 text-[17px] font-semibold text-[var(--text)]">Call script</h2>
          <p className="max-w-[80ch] text-[14px] leading-relaxed text-[var(--muted)]">
            One script drives every lead. COMPASS fills in the blanks from their record: {BLANKS.map((b) => `[${b}]`).join(", ")}. Leave prices out; those belong in the proposal.
          </p>
        </div>
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            void run("save", "PATCH", "/api/assistant/call-script", now, () => "Saved. Every lead's script uses it from now on.");
          }}
        >
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            {PARTS.map((p) => (
              <FormField key={p.key} label={p.title} htmlFor={`script-${p.key}`} hint={p.note}>
                <Textarea id={`script-${p.key}`} rows={Math.min(8, Math.max(2, Math.ceil(now[p.key].length / 62) + (now[p.key].match(/\n/g)?.length ?? 0)))} value={now[p.key]} onChange={(e) => setNow({ ...now, [p.key]: e.target.value })} />
              </FormField>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" variant="primary" loading={busy === "save"} disabled={busy !== null}>Save the script</Button>
            <Button
              type="button"
              loading={busy === "reset"}
              disabled={busy !== null}
              onClick={async () => {
                if (!window.confirm("Put the original script back? Your changes to it are lost.")) return;
                if ((await run("reset", "PATCH", "/api/assistant/call-script", {}, () => "The original script is back.")).ok) setNow(DEFAULT_WORDS);
              }}
            >
              Put the original back
            </Button>
          </div>
          <ActionMessage message={message} />
        </form>
      </Card>
    </section>
  );
}
