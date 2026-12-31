import { redirect } from "next/navigation";
import { requireStaffPage } from "@/shared/session";
import { oldPageUrl } from "@/modules/organizations/tabs";

/** Any other address under a business opens the business. */
export default async function OldCompanyTab({ params }: { params: Promise<{ id: string; tab: string }> }) {
  await requireStaffPage();
  const { id, tab } = await params;
  redirect(oldPageUrl(id, tab));
}
