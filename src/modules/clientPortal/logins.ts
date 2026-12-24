// Server-only. Client logins for one company: invite, change, remove, bring back. Nothing here ever deletes a person or their records.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { deliverEmail, normalizeEmail, queueEmail } from "@/modules/automation/email";
import { clientInvite } from "@/modules/automation/templates";
import { SITE_URL } from "@/modules/marketing/siteUrl";
import { isVerusStaff } from "@/shared/roles";

export class LoginError extends Error {}
export type ClientRole = "client_owner" | "client_user";
export type ClientLogin = { id: string; full_name: string | null; email: string | null; role: ClientRole; access_removed_at: string | null; signedInAt: string | null };
/** Supabase's way to shut a sign-in for good; "none" opens it again. */
const FOREVER = "876000h";

export async function listLogins(admin: SupabaseClient, orgId: string): Promise<ClientLogin[]> {
  const { data, error } = await admin.from("profiles").select("id, full_name, email, role, access_removed_at").eq("org_id", orgId).in("role", ["client_owner", "client_user"]).order("created_at");
  if (error) throw error;
  return Promise.all(
    (data ?? []).map(async (p) => {
      const { data: auth } = await admin.auth.admin.getUserById(p.id as string);
      return { ...(p as Omit<ClientLogin, "signedInAt">), signedInAt: auth?.user?.last_sign_in_at ?? null };
    })
  );
}

async function sendInvite(admin: SupabaseClient, orgId: string, to: { name: string; email: string }, tokenHash: string, type: "invite" | "recovery"): Promise<boolean> {
  const { data: org } = await admin.from("organizations").select("name").eq("id", orgId).maybeSingle();
  // After the #, so the one-time code never reaches a server log. The page uses it only when the button is pressed: mail scanners that open links can't spend it.
  const url = `${SITE_URL}/update-password#invite=${encodeURIComponent(tokenHash)}&type=${type}`;
  const id = await queueEmail(admin, {
    key: `client_invite:${createHash("sha256").update(tokenHash).digest("hex").slice(0, 32)}`,
    kind: "client_invite",
    audience: "client",
    to: to.email,
    orgId,
    content: clientInvite({ name: to.name, company: (org?.name as string) ?? "", url }),
    expiresAt: new Date(Date.now() + 24 * 3_600_000),
  });
  if (!id) return false;
  await deliverEmail(admin, id);
  const { data: sent } = await admin.from("automated_emails").select("status").eq("id", id).maybeSingle();
  return sent?.status === "sent";
}

/** A new way in for someone who already has a login: their first link ran out, or their access is back. */
async function newLink(admin: SupabaseClient, orgId: string, person: { name: string; email: string }): Promise<boolean> {
  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email: person.email });
  if (error) throw error;
  return sendInvite(admin, orgId, person, data.properties.hashed_token, "recovery");
}

export async function addLogin(admin: SupabaseClient, orgId: string, input: { name: string; email: string; role: ClientRole }): Promise<{ emailed: boolean }> {
  const email = normalizeEmail(input.email);
  const { data: existing, error } = await admin.from("profiles").select("id, role, org_id, access_removed_at").ilike("email", email.replace(/[\\%_]/g, "\\$&")).limit(1).maybeSingle();
  if (error) throw error;
  if (existing) {
    if (isVerusStaff(existing.role as string)) throw new LoginError("That email belongs to a VERUS login, so it can't be a client login.");
    if (!existing.access_removed_at) throw new LoginError(existing.org_id === orgId ? "That person already has a login here." : "That email already has a login for another company.");
    // Someone whose access was removed: the same person comes back, with the same history.
    await restore(admin, existing.id as string, { org_id: orgId, role: input.role, full_name: input.name });
    return { emailed: await newLink(admin, orgId, { name: input.name, email }) };
  }
  const { data, error: inviteError } = await admin.auth.admin.generateLink({ type: "invite", email });
  if (inviteError) {
    if (/already/i.test(inviteError.message)) throw new LoginError("That email is already in use for a login that isn't set up as a client. Use another address.");
    throw inviteError;
  }
  const { error: profileError } = await admin.from("profiles").insert({ id: data.user.id, full_name: input.name, email, role: input.role, org_id: orgId });
  if (profileError) {
    // Made a moment ago by this very call, and useless without a profile.
    await admin.auth.admin.deleteUser(data.user.id);
    throw profileError;
  }
  return { emailed: await sendInvite(admin, orgId, { name: input.name, email }, data.properties.hashed_token, "invite") };
}

/** The login, only if it is a client's and belongs to this company: a staff login can never be changed from here. */
async function find(admin: SupabaseClient, orgId: string, id: string) {
  const { data, error } = await admin.from("profiles").select("id, full_name, email, role, access_removed_at").eq("id", id).eq("org_id", orgId).in("role", ["client_owner", "client_user"]).maybeSingle();
  if (error) throw error;
  if (!data) throw new LoginError("That login is no longer there. Reload the page.");
  return data as { id: string; full_name: string | null; email: string | null; role: ClientRole; access_removed_at: string | null };
}

async function restore(admin: SupabaseClient, id: string, change: Record<string, unknown> = {}) {
  const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: "none" });
  if (error) throw error;
  const { error: profileError } = await admin.from("profiles").update({ ...change, access_removed_at: null }).eq("id", id);
  if (profileError) throw profileError;
}

export async function changeLoginRole(admin: SupabaseClient, orgId: string, id: string, role: ClientRole): Promise<void> {
  await find(admin, orgId, id);
  const { error } = await admin.from("profiles").update({ role }).eq("id", id);
  if (error) throw error;
}

export async function removeAccess(admin: SupabaseClient, orgId: string, id: string): Promise<void> {
  await find(admin, orgId, id);
  // The mark comes first: it shuts every screen, route and table at once, even for a browser that is still signed in.
  const { error } = await admin.from("profiles").update({ access_removed_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
  const { error: banError } = await admin.auth.admin.updateUserById(id, { ban_duration: FOREVER });
  if (banError) throw banError;
}

/** "Send a new link", or "Give access back" when it had been removed. */
export async function resendInvite(admin: SupabaseClient, orgId: string, id: string): Promise<{ emailed: boolean }> {
  const login = await find(admin, orgId, id);
  if (!login.email) throw new LoginError("This login has no email address on file.");
  if (login.access_removed_at) await restore(admin, id);
  return { emailed: await newLink(admin, orgId, { name: login.full_name ?? "", email: login.email }) };
}
