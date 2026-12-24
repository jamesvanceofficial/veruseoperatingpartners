import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { getSessionUser, getMyProfile } from "@/shared/session";
import { isVerusStaff } from "@/shared/roles";
import { getOrganizationById } from "@/modules/organizations/data";
import { ORG_TYPE_LABELS, ORG_STATUS_LABELS } from "@/modules/organizations/labels";
import { Badge } from "@/shared/ui/Badge";
import { LinkButton } from "@/shared/ui/LinkButton";
import { OrganizationTabs } from "@/modules/organizations/OrganizationTabs";

export default async function OrganizationLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createServerSupabase();
  const org = await getOrganizationById(supabase, id);
  if (!org) notFound();

  const user = await getSessionUser();
  const profileResult = user ? await getMyProfile(user.id) : ({ status: "not_configured" } as const);
  const canEdit = profileResult.status === "ok" && isVerusStaff(profileResult.profile.role);

  return (
    <div className="page-container flex flex-1 flex-col gap-6 py-7 sm:py-9">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/organizations" className="back-link">
            ← Organizations
          </Link>
          <h1 className="page-title">{org.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Badge tone="accent">{ORG_TYPE_LABELS[org.type]}</Badge>
            <Badge tone={org.status === "active" ? "green" : "neutral"}>{ORG_STATUS_LABELS[org.status]}</Badge>
          </div>
        </div>
        {canEdit ? <LinkButton href={`/organizations/${id}/edit`}>Edit organization</LinkButton> : null}
      </div>

      <OrganizationTabs orgId={id} staff={canEdit} />

      {children}
    </div>
  );
}
