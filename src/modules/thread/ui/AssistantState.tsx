"use client";

import Link from "next/link";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { useAction } from "@/shared/ui/useAction";

/** Who answers this thread now, and the button that changes it. */
export function AssistantState({ threadKey, connected, on, takenOver, waiting }: { threadKey: string; /** The AI model has a key. */ connected: boolean; on: boolean; takenOver: boolean; waiting: boolean }) {
  const { busy, message, run } = useAction();
  const press = (action: string) => () => run<{ message: string }>(action, "POST", `/api/threads/${encodeURIComponent(threadKey)}`, { action }, (d) => d.message);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Badge tone={takenOver ? "accent" : connected && on ? "green" : "neutral"}>{takenOver ? "You are answering" : !connected ? "Assistant off" : on ? "The assistant is answering" : "The assistant isn't in this conversation"}</Badge>
        {takenOver ? (
          <Button type="button" loading={busy === "hand_back"} disabled={busy !== null} onClick={press("hand_back")}>
            Hand back
          </Button>
        ) : (
          <Button type="button" loading={busy === "take_over"} disabled={busy !== null || !connected} onClick={press("take_over")}>
            Take over
          </Button>
        )}
        {waiting ? (
          <Button type="button" loading={busy === "answered"} disabled={busy !== null} onClick={press("answered")}>
            Nothing to answer
          </Button>
        ) : null}
      </div>
      {connected ? null : (
        <p className="flex flex-wrap items-center gap-x-3 text-[14px] text-[var(--muted)]">
          The assistant answers once the AI model is connected.
          <Link href="/settings/integrations" className="text-link inline-flex min-h-11 items-center">Open Settings &gt; Integrations</Link>
        </p>
      )}
      <ActionMessage message={message} />
    </div>
  );
}
