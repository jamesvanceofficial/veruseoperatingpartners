// Server-only. Sends the webhooks the database queued, once a minute.
import { getAutomationSettings } from "@/modules/automation/settings";
import { dateIn } from "@/modules/automation/time";
import { createAdminClient } from "@/shared/supabase/admin";
import { queueDuePayments, runDeliveries } from "./webhooksOut";

const FIRST_RUN_DELAY_MS = 40 * 1000;
const INTERVAL_MS = 60 * 1000;
const globalFlag = globalThis as unknown as { __verusWebhookSchedulerStarted?: boolean };

export function startWebhookScheduler(): void {
  if (globalFlag.__verusWebhookSchedulerStarted) return;
  globalFlag.__verusWebhookSchedulerStarted = true;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const admin = createAdminClient();
      await queueDuePayments(admin, dateIn(new Date(), (await getAutomationSettings(admin)).booking_time_zone));
      const { sent, failed } = await runDeliveries(admin);
      if (sent || failed) console.log(`[integrations] webhooks: ${sent} delivered, ${failed} failed`);
    } catch (err) {
      console.error("[integrations] webhook run failed:", err instanceof Error ? err.message : JSON.stringify(err));
    } finally {
      busy = false;
    }
  };
  setTimeout(tick, FIRST_RUN_DELAY_MS).unref();
  setInterval(tick, INTERVAL_MS).unref();
}
