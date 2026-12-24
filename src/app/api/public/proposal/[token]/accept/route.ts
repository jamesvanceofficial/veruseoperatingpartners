import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/shared/supabase/admin";
import { finishAnswer } from "@/modules/proposals/afterAnswer";
import { getProposalByToken, recordProposalAcceptance } from "@/modules/proposals/data";

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = createAdminClient();

  const proposal = await getProposalByToken(admin, token);
  if (!proposal) return NextResponse.json({ error: "This link isn't valid." }, { status: 404 });
  if (proposal.status === "accepted") return NextResponse.json({ error: "This proposal has already been accepted." }, { status: 400 });
  if (proposal.status === "declined") return NextResponse.json({ error: "This proposal was declined — contact us to get a new one." }, { status: 400 });

  if (proposal.status !== "sent") return NextResponse.json({ error: "This proposal isn't ready to accept yet." }, { status: 400 });

  const body = await request.json().catch(() => null);
  const signedName = typeof body?.signedName === "string" ? body.signedName.trim() : "";
  const signedTitle = typeof body?.signedTitle === "string" ? body.signedTitle.trim() : "";
  if (!signedName) return NextResponse.json({ error: "A printed name is required to accept." }, { status: 400 });

  try {
    if (!(await recordProposalAcceptance(admin, proposal.id, { signedName: signedName.slice(0, 200), signedTitle: signedTitle.slice(0, 200) }))) {
      return NextResponse.json({ error: "This proposal has already been answered. Reload the page to see it." }, { status: 409 });
    }
  } catch (err) {
    console.error("[proposals] acceptance not saved:", err instanceof Error ? err.message : JSON.stringify(err));
    return NextResponse.json({ error: "We couldn't record that. Please try again." }, { status: 500 });
  }
  // The signature is saved. A problem from here on is picked up by the background job, and never shown to the client.
  after(() => finishAnswer(admin, proposal.id).catch((err) => console.error("[proposals] acceptance steps failed:", err instanceof Error ? err.message : JSON.stringify(err))));
  return NextResponse.json({ data: { paymentUrl: proposal.payment_link } });
}
