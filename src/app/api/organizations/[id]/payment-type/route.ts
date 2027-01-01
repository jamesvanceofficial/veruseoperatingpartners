import { handle } from "@/modules/assistant/route";
import { StaffError } from "@/modules/assistant/staff";
import { isUuid } from "@/modules/automation/leads";
import { PAYMENT_TYPES } from "@/modules/billing/data";

/** Stage 70 — how a client pays. Empty goes back to what their payments say. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return handle(request, "staff", "a payment type", async ({ admin, body }) => {
    const type = body.type === "" ? null : PAYMENT_TYPES.find((t) => t === body.type);
    if (!isUuid(id) || type === undefined) throw new StaffError("Choose how they pay from the list.");
    const { data, error } = await admin.from("organizations").update({ payment_type: type }).eq("id", id).select("id");
    if (error) throw error;
    if (!data.length) throw new StaffError("That business is no longer there. Reload the page.");
    return { type };
  });
}
