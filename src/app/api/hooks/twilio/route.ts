import { after } from "next/server";
import { channelError } from "@/modules/assistant/limits";
import { getDeps } from "@/modules/assistant/setup";
import { sendQueuedTexts, takeText, textReport, TWILIO_HOOK } from "@/modules/assistant/texts";
import { isFromTwilio, readTwilio } from "@/modules/assistant/twilio";
import { createAdminClient } from "@/shared/supabase/admin";

const xml = (status = 200) => new Response('<?xml version="1.0" encoding="UTF-8"?><Response></Response>', { status, headers: { "Content-Type": "text/xml" } });

/** Stage 67 — texts that come in, and Twilio's reports on the ones we sent. Signed by Twilio with the saved auth token; anything else is refused. */
export async function POST(request: Request) {
  const admin = createAdminClient();
  const account = await readTwilio(admin).catch(() => null);
  if (!account) return xml(404);
  const params = Object.fromEntries(new URLSearchParams(await request.text()));
  if (!isFromTwilio(account.token, TWILIO_HOOK, params, request.headers.get("x-twilio-signature")) || params.AccountSid !== account.sid) return xml(403);
  if (params.MessageStatus && !params.Body) {
    await textReport(admin, params.MessageSid, params.MessageStatus, params.ErrorCode ?? null);
    return xml();
  }
  // Twilio waits fifteen seconds; the assistant may need longer. It sends its answer as a text of its own.
  after(async () => {
    try {
      const deps = await getDeps(admin);
      await takeText(admin, deps, { sid: params.MessageSid, from: params.From ?? "", body: params.Body ?? "", optOutType: params.OptOutType ?? null });
      await sendQueuedTexts(admin, deps);
    } catch (err) {
      await channelError(admin, "Text", `A text that came in wasn't handled: ${err instanceof Error ? err.message : "unknown problem"}`);
    }
  });
  return xml();
}
