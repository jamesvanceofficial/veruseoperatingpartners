import { createItem } from "@/modules/finance/actions";
import { asOwner } from "@/modules/finance/route";

type Context = { params: Promise<{ kind: string }> };

/** Adds a cost, an outside client, one-off revenue or a business line; marks a month; dismisses a suggestion. */
export async function POST(request: Request, { params }: Context) {
  const { kind } = await params;
  return asOwner(request, (admin, body, userId) => createItem(admin, kind, body, userId));
}
