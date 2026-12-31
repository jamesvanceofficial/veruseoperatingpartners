import { redirect } from "next/navigation";
import { requireStaffPage } from "@/shared/session";
import { oldPageUrl } from "./tabs";

/** A page that is now a section of the business page. */
export function toSection(page: string) {
  return async function OldCompanyPage({ params }: { params: Promise<{ id: string }> }): Promise<never> {
    await requireStaffPage();
    redirect(oldPageUrl((await params).id, page));
  };
}
