import { after } from "next/server";
import { channelError } from "@/modules/assistant/limits";
import { getDeps } from "@/modules/assistant/setup";
import { sendQueuedTexts, takeText, textReport, TWILIO_HOOK } from "@/modules/assistant/texts";
import { isFromTwilio, readTwilio } from "@/modules/assistant/twilio";
import { callStep, incomingCall, nameCaller } from "@/modules/calls/calls";
import { respond } from "@/modules/calls/twiml";
import { isUuid } from "@/modules/automation/leads";
import { createAdminClient } from "@/shared/supabase/admin";

const xml = (status = 200, body = respond()) => new Response(body, { status, headers: { "Content-Type": "text/xml" } });

/** Texts that come in and Twilio's reports on the ones we sent (Stage 67), and every step of a phone call (Stage 70). Signed by Twilio with the saved auth token; anything else is refused. */
export async function POST(request: Request) {
  const admin = createAdminClient();
  const account = await readTwilio(admin).catch(() => null);
  if (!account) return xml(404);
  // The signature covers the address with everything after its question mark.
  const { search: query, searchParams } = new URL(request.url);
  const params = Object.fromEntries(new URLSearchParams(await request.text()));
  if (!isFromTwilio(account.token, `${TWILIO_HOOK}${query}`, params, request.headers.get("x-twilio-signature")) || params.AccountSid !== account.sid) return xml(403);
  const [callId, at] = [searchParams.get("call"), searchParams.get("at")];
  if (callId && at) {
    if (!isUuid(callId)) return xml(404);
    try {
      return xml(200, await callStep(admin, callId, at, params));
    } catch (err) {
      console.error(`[calls] step ${at} failed:`, err instanceof Error ? err.message : JSON.stringify(err));
      return xml(500);
    }
  }
  if (params.CallSid && !params.MessageSid) {
    const { twiml, callId: id } = await incomingCall(admin, params);
    after(() => (id ? nameCaller(admin, id).catch((err) => channelError(admin, "Call", `A caller wasn't saved as a lead: ${err instanceof Error ? err.message : "unknown problem"}`)) : undefined));
    return xml(200, twiml);
  }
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
