// Server-only — started once per server process from src/instrumentation.ts.
// Same in-process pattern as the Stripe sync: it ships with every deploy.
import { runAutomation } from "./job";

const FIRST_RUN_DELAY_MS = 30 * 1000;
const INTERVAL_MS = 5 * 60 * 1000;
const globalFlag = globalThis as unknown as { __verusAutomationSchedulerStarted?: boolean };

/** Reminders, follow-ups and "did the call happen?": 30 seconds after boot, then every 5 minutes. Failures are logged, never thrown. */
export function startAutomationScheduler(): void {
  if (globalFlag.__verusAutomationSchedulerStarted) return;
  globalFlag.__verusAutomationSchedulerStarted = true;

  const tick = () => {
    runAutomation()
      .then((n) => {
        if (n > 0) console.log(`[automation] processed ${n} email${n === 1 ? "" : "s"}`);
      })
      .catch((err) => console.error("[automation] run failed:", err instanceof Error ? err.message : JSON.stringify(err)));
  };

  setTimeout(tick, FIRST_RUN_DELAY_MS).unref();
  setInterval(tick, INTERVAL_MS).unref();
}
