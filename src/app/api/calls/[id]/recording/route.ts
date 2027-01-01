import { NextResponse } from "next/server";
import { fetchRecording, readTwilio } from "@/modules/assistant/twilio";
import { isUuid } from "@/modules/automation/leads";
import { getCall } from "@/modules/calls/calls";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";

/** Stage 70 — plays a recording to VERUS staff. It is read from Twilio here, so nobody else ever gets an address for it. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;
  const { id } = await params;
  const admin = createAdminClient();
  const call = isUuid(id) ? await getCall(admin, id) : null;
  const account = call?.recording_sid ? await readTwilio(admin) : null;
  if (!call?.recording_sid || !account) return NextResponse.json({ error: "There is no recording of this call." }, { status: 404 });
  const res = await fetchRecording(account, call.recording_sid, request.headers.get("range")).catch(() => null);
  if (!res?.ok || !res.body) return NextResponse.json({ error: "Twilio didn't hand over the recording. Try again in a minute." }, { status: 502 });
  const headers = new Headers({ "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store" });
  for (const name of ["content-length", "content-range", "accept-ranges"]) if (res.headers.get(name)) headers.set(name, res.headers.get(name)!);
  return new Response(res.body, { status: res.status, headers });
}
