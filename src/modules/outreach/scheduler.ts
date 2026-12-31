// Server-only. The outreach job, started once per server process from
// src/instrumentation.ts.
import { createAdminClient } from "@/shared/supabase/admin";
import { outreachProvider } from "./provider";
import { checkReports } from "./reports";
import { runOutreach } from "./send";

const FIRST_RUN_DELAY_MS = 45 * 1000;
const INTERVAL_MS = 2 * 60 * 1000;
const SAY_AGAIN_MS = 60 * 60 * 1000;
const globalFlag = globalThis as unknown as { __verusOutreachSchedulerStarted?: boolean };

export function startOutreachScheduler(): void {
  if (globalFlag.__verusOutreachSchedulerStarted) return;
  globalFlag.__verusOutreachSchedulerStarted = true;
  let busy = false;
  let said = { note: "", at: 0 };
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const admin = createAdminClient();
      await checkReports(admin, outreachProvider());
      const { note } = await runOutreach(admin);
      // Once per change and once an hour: enough to see it is alive.
      if (note !== said.note || Date.now() - said.at > SAY_AGAIN_MS) {
        console.log(`[outreach] job ok: ${note}`);
        said = { note, at: Date.now() };
      }
    } catch (err) {
      console.error("[outreach] run failed:", err instanceof Error ? err.message : JSON.stringify(err));
    } finally {
      busy = false;
    }
  };
  setTimeout(tick, FIRST_RUN_DELAY_MS).unref();
  setInterval(tick, INTERVAL_MS).unref();
}
