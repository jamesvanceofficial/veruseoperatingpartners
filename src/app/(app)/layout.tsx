import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getSessionUser, getMyProfile } from "@/shared/session";
import { AppShell } from "@/shared/ui/AppShell";
import { BrandMark } from "@/shared/ui/BrandMark";
import { OwnerZone } from "@/shared/ui/OwnerZone";
import { loadOwnerZone } from "@/shared/ownerTimeServer";
import { navFor } from "@/shared/nav";

export const metadata: Metadata = { title: "COMPASS | VERUS", robots: { index: false } };

const ROLE_LABELS: Record<string, string> = {
  verus_admin: "Verus Admin",
  verus_staff: "Verus Staff",
  client_owner: "Client Owner",
  client_user: "Client User",
};

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/login");

  const [profileResult, zone] = await Promise.all([getMyProfile(user.id), loadOwnerZone()]);

  // "not_configured" is a database without its migrations; "not_found" is a
  // login with no profile row. Only the first gets the banner: the shell
  // still renders either way.
  const notConfigured = profileResult.status === "not_configured";
  const profile = profileResult.status === "ok" ? profileResult.profile : null;

  return (
    <OwnerZone zone={zone}>
      <AppShell
        navEntries={navFor(profile?.role)}
        brand={<BrandMark size="sm" />}
        userName={profile?.full_name ?? profile?.email ?? user.email ?? "Signed in"}
        roleLabel={profile ? (ROLE_LABELS[profile.role] ?? profile.role) : "Unassigned"}
        banner={
          notConfigured ? (
            <div className="border-b border-[var(--hairline)] bg-[color-mix(in_srgb,var(--yellow)_10%,transparent)]">
              <div className="page-container py-2 text-[14px] text-[var(--yellow)]">Database not set up yet. Run the migrations in supabase/migrations against DATABASE_URL to unlock roles and company access.</div>
            </div>
          ) : undefined
        }
      >
        {children}
      </AppShell>
    </OwnerZone>
  );
}
