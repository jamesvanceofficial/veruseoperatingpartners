import { requireStaffPage } from "@/shared/session";
import { redirect } from "next/navigation";

/** The Stage 1 address of what became Subscriptions. */
export default async function SoftwareSupportPage() {
  await requireStaffPage();
  redirect("/subscriptions");
}
