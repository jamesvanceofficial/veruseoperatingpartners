"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input, Select } from "@/shared/ui/FormField";
import { LocalTime } from "@/shared/ui/LocalTime";
import { SaveSelect } from "@/shared/ui/SaveSelect";
import type { ClientLogin, ClientRole } from "./logins";

const ROLES: { value: ClientRole; label: string }[] = [
  { value: "client_owner", label: "Owner" },
  { value: "client_user", label: "User" },
];

/** Staff only: who at this company can sign in to see their build. */
export function LoginsPanel({ orgId, logins }: { orgId: string; logins: ClientLogin[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const base = `/api/organizations/${orgId}/logins`;

  async function send(key: string, url: string, method: string, body: unknown, done: string): Promise<boolean> {
    setBusy(key);
    setMessage(null);
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
    const payload = await res?.json().catch(() => null);
    setBusy(null);
    if (!res?.ok) {
      setMessage({ text: payload?.error ?? "That didn't save. Check your connection and try again.", bad: true });
      return false;
    }
    const unsent = payload?.data?.emailed === false;
    setMessage({ text: unsent ? "Saved, but the email didn't go out. Use Send a new link to try again." : done, bad: unsent });
    router.refresh();
    return true;
  }

  async function add(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    if (await send("add", base, "POST", values, `Invite sent to ${values.email}.`)) form.reset();
  }

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h2 className="text-[17px] font-semibold text-[var(--text)]">Client logins</h2>
        <p className="mt-1 text-[14px] text-[var(--muted)]">People here see this company&apos;s build, projects, meetings and support tickets, and nothing else. They can read the notes on this company&apos;s meetings, except sales calls and internal VERUS reviews.</p>
      </div>
      {message ? <p role={message.bad ? "alert" : "status"} className={`text-[14px] ${message.bad ? "text-[var(--red)]" : "text-[var(--green)]"}`}>{message.text}</p> : null}

      {logins.map((l) => (
        <Card key={l.id} className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="flex flex-wrap items-center gap-2 text-[15px] font-medium text-[var(--text)]">
              {l.full_name ?? l.email}
              {l.access_removed_at ? <Badge tone="red">Access removed</Badge> : l.signedInAt ? null : <Badge tone="yellow">Not signed in yet</Badge>}
            </p>
            <p className="break-words text-[14px] text-[var(--muted)]">
              {l.email}
              {l.signedInAt ? <>. Last signed in <LocalTime value={l.signedInAt} /></> : null}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {l.access_removed_at ? (
              <Button variant="secondary" loading={busy === l.id} onClick={() => send(l.id, `${base}/${l.id}`, "PATCH", { invite: true }, "Access is back, and a new link was sent.")}>Give access back</Button>
            ) : (
              <>
                <SaveSelect label={`Role of ${l.full_name ?? l.email}`} value={l.role} options={ROLES} url={`${base}/${l.id}`} body={(role) => ({ role })} />
                <Button variant="secondary" loading={busy === l.id} onClick={() => send(l.id, `${base}/${l.id}`, "PATCH", { invite: true }, `A new link was sent to ${l.email}.`)}>Send a new link</Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    if (window.confirm(`Remove access for ${l.full_name ?? l.email}? They can't sign in any more. Nothing they wrote is deleted.`)) void send(l.id, `${base}/${l.id}`, "DELETE", null, "Access removed.");
                  }}
                >
                  Remove access
                </Button>
              </>
            )}
          </div>
        </Card>
      ))}
      {logins.length === 0 ? <p className="text-[14px] text-[var(--muted)]">Nobody at this company has a login yet.</p> : null}

      <Card>
        <form onSubmit={add} className="flex flex-col gap-4">
          <h3 className="text-[16px] font-semibold text-[var(--text)]">Add a client login</h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <FormField label="Name" htmlFor="login-name"><Input id="login-name" name="name" required maxLength={120} /></FormField>
            <FormField label="Email" htmlFor="login-email"><Input id="login-email" name="email" type="email" required /></FormField>
            <FormField label="Owner or user" htmlFor="login-role">
              <Select id="login-role" name="role" defaultValue="client_owner">
                {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </Select>
            </FormField>
          </div>
          <p className="text-[14px] text-[var(--muted)]">They get an email with a button to set their password. Owners and users see the same screens.</p>
          <Button type="submit" variant="primary" loading={busy === "add"} className="self-start">Send invite</Button>
        </form>
      </Card>
    </div>
  );
}
