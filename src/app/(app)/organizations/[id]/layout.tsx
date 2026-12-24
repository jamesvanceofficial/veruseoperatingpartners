import { notFound } from "next/navigation";
import Link from "next/link";
import { createClient as createServerSupabase } from "@/shared/supabase/server";
import { requireStaffPage } from "@/shared/session";
import { getOrganizationById } from "@/modules/organizations/data";
import { ORG_TYPE_LABELS, ORG_STATUS_LABELS } from "@/modules/organizations/labels";
import { Badge } from "@/shared/ui/Badge";
import { LinkButton } from "@/shared/ui/LinkButton";
import { DisqualifyButton } from "@/modules/opportunities/DisqualifyButton";
import { OrganizationTabs } from "@/modules/organizations/OrganizationTabs";

export default async function OrganizationLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  await requireStaffPage();
  const { id } = await params;
  const supabase = await createServerSupabase();
  const org = await getOrganizationById(supabase, id);
  if (!org) notFound();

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
            {org.is_demo ? <Badge tone="yellow">Demo</Badge> : null}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <LinkButton href={`/organizations/${id}/edit`}>Edit organization</LinkButton>
          {org.status === "active" && org.type === "prospect" && !org.is_demo ? <DisqualifyButton target={{ orgId: id }} /> : null}
        </div>
      </div>

      <OrganizationTabs orgId={id} />

      {children}
    </div>
  );
}
