import { requireStaffPage } from "@/shared/session";

export default async function OrganizationLayout({ children }: { children: React.ReactNode }) {
  await requireStaffPage();
  return <div className="page-container flex flex-1 flex-col gap-8 py-7 sm:py-9">{children}</div>;
}
