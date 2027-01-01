import { handle } from "@/modules/assistant/route";
import { saveCallSettings } from "@/modules/calls/calls";

export const PATCH = (request: Request) =>
  handle(request, "owner", "save the call settings", async ({ admin, body }) => {
    await saveCallSettings(admin, body);
    return {};
  });
