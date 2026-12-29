import { NextResponse } from "next/server";
import { requireStaff } from "@/shared/apiGuards";
import { createAdminClient } from "@/shared/supabase/admin";
import { ProposalError } from "@/modules/proposals/data";
import { sendProposal } from "@/modules/proposals/send";

/** "Send to client". Marking it sent by hand, with no email, is the /send route. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const guard = await requireStaff();
  if (!guard.ok) return guard.response;

  const { id } = await params;
  const body = await request.json().catch(() => null);
  const field = (key: string) => (typeof body?.[key] === "string" ? (body[key] as string).trim().slice(0, 200) : "");
  try {
    const sent = await sendProposal(createAdminClient(), id, { name: field("name"), email: field("email") }, field("lastSentAt") || null, guard.userId);
    return NextResponse.json({ data: sent });
  } catch (err) {
    if (err instanceof ProposalError) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error("[proposals] not sent:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "Something went wrong, so nothing was sent. Reload the page and try again." }, { status: 500 });
  }
}
