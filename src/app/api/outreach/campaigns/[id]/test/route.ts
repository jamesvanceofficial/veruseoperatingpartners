import { isUuid } from "@/modules/automation/leads";
import { getCampaign, sendTest } from "@/modules/outreach/campaigns";
import { outreachProvider } from "@/modules/outreach/provider";
import { handle, problem } from "@/modules/outreach/route";
import { stepProblem } from "@/modules/outreach/rules";
import { getProspect } from "@/modules/outreach/state";

/** Stage 64 — "Send test to me": only ever to the owner's own address. The words on the screen go out, saved or not. */
export const POST = (request: Request, { params }: { params: Promise<{ id: string }> }) =>
  handle(request, "staff", "test email", async ({ admin, body }) => {
    const { id } = await params;
    const step = isUuid(id) ? (await getCampaign(admin, id))?.steps.find((s) => s.number === Number(body.number)) : null;
    if (!step) return problem("That email is no longer there. Reload the page.", 404);
    const words = { ...step, subject: String(body.subject ?? step.subject), body: String(body.body ?? step.body) };
    const wrong = stepProblem(words);
    if (wrong) return problem(wrong);
    await sendTest(admin, words, isUuid(body.prospect) ? await getProspect(admin, { id: body.prospect }) : null, outreachProvider());
    return { sent: true };
  });
