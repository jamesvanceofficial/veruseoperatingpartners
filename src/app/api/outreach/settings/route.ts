import { handle, problem } from "@/modules/outreach/route";
import { parseOutreachSettings } from "@/modules/outreach/settings";

/** Stage 64 — the daily limit and the pause limits. */
export const PATCH = (request: Request) =>
  handle(request, "owner", "settings", async ({ admin, body }) => {
    const parsed = parseOutreachSettings(body);
    if (!parsed.ok) return problem(parsed.error);
    const { error } = await admin.from("outreach_settings").update({ ...parsed.value, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) throw error;
    return { saved: true };
  });
