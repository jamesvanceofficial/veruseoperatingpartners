import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { finishAnswer } from "@/modules/proposals/afterAnswer";
import { getProposalByToken, recordProposalDecline } from "@/modules/proposals/data";
import { emptyToNull } from "@/shared/format";

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = createAdminClient();

  const proposal = await getProposalByToken(admin, token);
  if (!proposal) return NextResponse.json({ error: "This link isn't valid." }, { status: 404 });
  if (proposal.status === "accepted") return NextResponse.json({ error: "This proposal has already been accepted." }, { status: 400 });
  if (proposal.status === "declined") return NextResponse.json({ error: "This proposal was already declined." }, { status: 400 });

  if (proposal.status !== "sent") return NextResponse.json({ error: "This proposal isn't ready to answer yet." }, { status: 400 });

  const body = await request.json().catch(() => null);
  const reason = emptyToNull(body?.reason)?.slice(0, 2000) ?? null;

  try {
    if (!(await recordProposalDecline(admin, proposal.id, reason))) return NextResponse.json({ error: "This proposal has already been answered. Reload the page to see it." }, { status: 409 });
  } catch (err) {
    console.error("[proposals] decline not saved:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "We couldn't record that. Please try again." }, { status: 500 });
  }
  after(() => finishAnswer(admin, proposal.id).catch((err) => console.error("[proposals] decline steps failed:", err instanceof Error ? err.message : JSON.stringify(err))));
  return NextResponse.json({ data: { ok: true } });
}
