import { notFound, redirect } from "next/navigation";
import { PageShell } from "@/shared/ui/PageShell";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { getSessionUser, getMyProfile } from "@/shared/session";
import { isVerusStaff } from "@/shared/roles";
import { listOrgOptions } from "@/modules/organizations/data";
import { TicketForm } from "@/modules/support/TicketForm";

export default async function NewSupportTicketPage({ searchParams }: { searchParams: Promise<{ org_id?: string }> }) {
  const { org_id } = await searchParams;

  const user = await getSessionUser();
  if (!user) redirect("/login?next=/support-tickets/new");
  const profileResult = await getMyProfile(user.id);
  const staff = profileResult.status === "ok" && isVerusStaff(profileResult.profile.role);

  if (profileResult.status !== "ok") notFound();

  let orgOptions: { id: string; name: string }[] | undefined;
  if (staff) {
    const supabase = await createServerSupabase();
    orgOptions = await listOrgOptions(supabase);
  }

  return (
    <PageShell
      title={staff ? "New Support Ticket" : "New ticket"}
      subtitle={staff ? "Log a request on behalf of a client." : "Tell us what isn't working or what you want changed. We reply within the time your plan promises."}
    >
      <div className="max-w-[1100px]">
        <TicketForm orgOptions={orgOptions} defaultOrgId={org_id} />
      </div>
    </PageShell>
  );
}
