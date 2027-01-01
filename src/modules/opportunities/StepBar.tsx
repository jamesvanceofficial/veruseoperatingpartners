"use client";

import { ActionMessage } from "@/shared/ui/ActionMessage";
import { useAction } from "@/shared/ui/useAction";
import { PathBar } from "./PathParts";

/** The path bar with every other step one click away. */
export function StepBar({ step, opportunityId }: { step: number; opportunityId: string | null }) {
  const { busy, message, run } = useAction();
  if (!opportunityId) return <PathBar step={step} />;
  return (
    <div className="flex flex-col gap-2">
      <PathBar
        step={step}
        action={(to, label) => (
          <button
            type="button"
            disabled={busy !== null}
            aria-label={`Move to ${label}`}
            onClick={() => void run(`step-${to}`, "PATCH", `/api/opportunities/${opportunityId}/step`, { step: to }, () => `Moved to ${label}.`)}
            className="focus-ring -mx-3 -my-2 inline-flex xl:-mt-2.5 min-h-11 items-center rounded-[10px] px-3 text-[13px] text-[var(--muted)] underline underline-offset-2 hover:text-[var(--text)] disabled:opacity-50"
          >
            {busy === `step-${to}` ? "Moving" : "Move"}
          </button>
        )}
      />
      <ActionMessage message={message} />
    </div>
  );
}
