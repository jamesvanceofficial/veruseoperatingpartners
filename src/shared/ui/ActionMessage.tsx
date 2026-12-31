import type { ActionMessage as Message } from "./useAction";

/** What came of the last button pressed. Read out by a screen reader as it changes. */
export function ActionMessage({ message }: { message: Message }) {
  return (
    <p role="status" className={`text-[14px] empty:hidden ${message?.ok ? "text-[var(--green)]" : "text-[var(--red)]"}`}>
      {message?.text}
    </p>
  );
}
