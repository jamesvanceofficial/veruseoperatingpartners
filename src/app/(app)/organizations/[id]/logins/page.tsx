import { listLogins } from "@/modules/clientPortal/logins";
import { LoginsPanel } from "@/modules/clientPortal/LoginsPanel";
import { requireStaffPage } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";

export default async function OrganizationLoginsPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  return <LoginsPanel orgId={id} logins={await listLogins(createAdminClient(), id)} />;
}
