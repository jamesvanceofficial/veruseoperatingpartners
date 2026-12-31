export async function register() {
  // Node server only, and never during `next build` (no long-lived timers in a build worker).
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  // The owner's time zone, before the first page or email formats a date.
  const { loadOwnerZone } = await import("./shared/ownerTimeServer");
  await loadOwnerZone();
  const { startStripeScheduler } = await import("./modules/stripe/scheduler");
  startStripeScheduler();
  // Stage 50 — lead follow-up, call reminders, "did the call happen?".
  const { startAutomationScheduler } = await import("./modules/automation/scheduler");
  startAutomationScheduler();
  // Stage 54 — the hourly Meta ads sync (read only) and the marketing watch list.
  const { startMarketingScheduler } = await import("./modules/marketingOps/scheduler");
  startMarketingScheduler();
  // Stage 64 — webhooks to other systems, and outreach.
  const { startWebhookScheduler } = await import("./modules/integrations/scheduler");
  startWebhookScheduler();
  const { startOutreachScheduler } = await import("./modules/outreach/scheduler");
  startOutreachScheduler();
  // Stage 67 — the AI assistant: texts, follow-ups, unfinished assessments, replies.
  const { startAssistantScheduler } = await import("./modules/assistant/scheduler");
  startAssistantScheduler();
}
