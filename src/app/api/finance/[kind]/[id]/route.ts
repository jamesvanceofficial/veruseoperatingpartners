import { deleteItem, updateItem } from "@/modules/finance/actions";
import { asOwner } from "@/modules/finance/route";

type Context = { params: Promise<{ kind: string; id: string }> };

export async function PATCH(request: Request, { params }: Context) {
  const { kind, id } = await params;
  return asOwner(request, (admin, body) => updateItem(admin, kind, id, body));
}

export async function DELETE(request: Request, { params }: Context) {
  const { kind, id } = await params;
  return asOwner(request, (admin) => deleteItem(admin, kind, id));
}
