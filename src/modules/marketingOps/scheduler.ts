// Server-only. The hourly marketing job, started once per server process
// from src/instrumentation.ts (same pattern as the Stripe sync): copy the
// ad account, then check the watch list.
import { recordDisk } from "@/modules/server/disk";
import { createAdminClient } from "@/shared/supabase/admin";
import { runMetaSync } from "./meta/sync";
import { reconcileFunnel } from "./reconcile";
import { runWatchList } from "./watchRun";

const FIRST_RUN_DELAY_MS = 90 * 1000;
const INTERVAL_MS = 60 * 60 * 1000;
// On globalThis: the scheduler and the settings route may each load their own copy of this module.
const globalFlag = globalThis as unknown as { __verusMarketingSchedulerStarted?: boolean; __verusMarketingRun?: Promise<void> };

/** One pass. A second call while one is under way waits for it, then runs its own, so a setting saved mid-run is never missed. */
export function runMarketingJob(trigger: "schedule" | "manual"): Promise<void> {
  const mine: Promise<void> = (globalFlag.__verusMarketingRun ?? Promise.resolve()).then(() => pass(trigger)).finally(() => {
    if (globalFlag.__verusMarketingRun === mine) globalFlag.__verusMarketingRun = undefined;
  });
  globalFlag.__verusMarketingRun = mine;
  return mine;
}

/** Never throws: a failed sync is logged, recorded and shown on screen, and the watch list still runs. */
async function pass(trigger: "schedule" | "manual"): Promise<void> {
  const say = (err: unknown) => (err instanceof Error ? err.message : JSON.stringify(err));
  const admin = createAdminClient();
  // Stage 73: how full the server is, for the Dashboard.
  try {
    console.log(`[server] disk ok: ${await recordDisk(admin)} GB free`);
  } catch (err) {
    console.error("[server] disk check failed:", say(err));
  }
  await reconcileFunnel(admin);
  try {
    const r = await runMetaSync(admin, trigger);
    console.log(r ? `[marketing] ad sync ok: ${r.campaigns} campaigns, ${r.ads} ads` : "[marketing] ad sync skipped: no Meta access key saved");
  } catch (err) {
    console.error("[marketing] ad sync failed:", say(err));
  }
  try {
    console.log(`[marketing] watch list ok: ${await runWatchList(admin)} open`);
  } catch (err) {
    console.error("[marketing] watch list failed:", say(err));
  }
}

export function startMarketingScheduler(): void {
  if (globalFlag.__verusMarketingSchedulerStarted) return;
  globalFlag.__verusMarketingSchedulerStarted = true;
  const tick = () => void runMarketingJob("schedule");
  setTimeout(tick, FIRST_RUN_DELAY_MS).unref();
  setInterval(tick, INTERVAL_MS).unref();
}
