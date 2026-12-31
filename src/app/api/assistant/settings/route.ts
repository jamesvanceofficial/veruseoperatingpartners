import { handle } from "@/modules/assistant/route";
import { getAssistantSettings, parseAssistantSettings, saveAssistantSettings } from "@/modules/assistant/settings";
import { StaffError } from "@/modules/assistant/staff";
import { textNotReady } from "@/modules/assistant/texts";

export const PATCH = (request: Request) =>
  handle(request, "owner", "settings", async ({ admin, body }) => {
    const before = await getAssistantSettings(admin);
    const parsed = parseAssistantSettings(body, await textNotReady(admin, before));
    if (!parsed.ok) throw new StaffError(parsed.error);
    await saveAssistantSettings(admin, parsed.value, before);
    return { saved: true };
  });
