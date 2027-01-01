import { handle } from "@/modules/assistant/route";
import { StaffError } from "@/modules/assistant/staff";
import { saveWords } from "@/modules/callScript/data";
import { parseWords } from "@/modules/callScript/script";

/** Stage 72 — the one script behind every lead's. An empty body puts the original back. */
export const PATCH = (request: Request) =>
  handle(request, "owner", "the call script", async ({ admin, userId, body }) => {
    const parsed = parseWords(body);
    if (!parsed.ok) throw new StaffError(parsed.error);
    await saveWords(admin, parsed.value, userId);
    return { saved: true };
  });
