"use client";

import { useState } from "react";
import { ActionMessage } from "@/shared/ui/ActionMessage";
import { Button } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { FormField, Input, Select, Textarea } from "@/shared/ui/FormField";
import { LocalTime } from "@/shared/ui/LocalTime";
import { useAction } from "@/shared/ui/useAction";
import type { AuthType, ConnectionView, TestResult } from "../connections";
import { Heading } from "./Heading";

const AUTH: { value: AuthType; label: string }[] = [
  { value: "header", label: "API key in a header" },
  { value: "bearer", label: "Bearer token" },
  { value: "basic", label: "User name and password" },
];

/** The connections the owner adds, or (kind "mcp") the outside MCP servers. */
export function ConnectionsPanel({ kind, connections }: { kind: "custom" | "mcp"; connections: ConnectionView[] }) {
  const [editing, setEditing] = useState<string | null>(null);
  const mcp = kind === "mcp";
  return (
    <Card className="flex flex-col gap-5">
      <Heading
        title={mcp ? "Outside MCP servers" : "Custom connections"}
        note={mcp ? "Saved for later use. COMPASS only talks to one when you press Test, which lists its tools." : "Any other service you want to keep the sign-in of. Test makes one read call to its base address."}
      />
      {connections.length ? (
        <ul className="flex flex-col divide-y divide-[var(--hairline)]">
          {connections.map((c) => (
            <li key={c.id} className="py-4 first:pt-0">
              {editing === c.id ? <ConnectionForm kind={kind} now={c} onDone={() => setEditing(null)} /> : <Saved c={c} mcp={mcp} onEdit={() => setEditing(c.id)} />}
            </li>
          ))}
        </ul>
      ) : null}
      {editing === "new" ? (
        <ConnectionForm kind={kind} now={null} onDone={() => setEditing(null)} />
      ) : (
        <Button type="button" variant={connections.length ? "secondary" : "primary"} className="self-start" onClick={() => setEditing("new")}>
          {mcp ? "Add an MCP server" : "Add a connection"}
        </Button>
      )}
    </Card>
  );
}

function Saved({ c, mcp, onEdit }: { c: ConnectionView; mcp: boolean; onEdit: () => void }) {
  const { busy, message, run } = useAction();
  const [tools, setTools] = useState<string[] | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 text-[14px]">
          <h3 className="text-[16px] font-semibold">{c.name}</h3>
          <p className="break-all text-[var(--muted)]">{c.base_url}</p>
          <p className="text-[var(--muted)]">
            {c.hasSecret ? (c.secret_last4 ? `Secret ends in ${c.secret_last4}` : "Secret saved") : "No secret"} · Last worked: <LocalTime value={c.last_ok_at} />
          </p>
          {c.notes ? <p className="mt-1 max-w-[80ch] whitespace-pre-wrap">{c.notes}</p> : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            loading={busy === "test"}
            disabled={busy !== null}
            aria-label={`Test ${c.name}`}
            onClick={async () => {
              setTools(null);
              const r = await run<TestResult>("test", "POST", `/api/integrations/connections/${c.id}/test`, {}, (t) => ({ ok: t.ok, text: t.message }));
              if (r.ok) setTools(r.data.tools ?? null);
            }}
          >
            Test
          </Button>
          <Button type="button" variant="ghost" disabled={busy !== null} onClick={onEdit} aria-label={`Edit ${c.name}`}>
            Edit
          </Button>
          <Button type="button" variant="ghost" disabled={busy !== null} aria-label={`Remove ${c.name}`} onClick={() => window.confirm(`Remove ${c.name}? Its saved secret goes too.`) && run("remove", "DELETE", `/api/integrations/connections/${c.id}`)}>
            Remove
          </Button>
        </div>
      </div>
      {c.last_error && !message ? <p className="text-[14px] text-[var(--red)]">Last test: {c.last_error}</p> : null}
      <ActionMessage message={message} />
      {mcp && tools?.length ? <p className="text-[14px] text-[var(--muted)]">{tools.join(", ")}</p> : null}
    </div>
  );
}

function ConnectionForm({ kind, now, onDone }: { kind: "custom" | "mcp"; now: ConnectionView | null; onDone: () => void }) {
  const { busy, message, run } = useAction();
  const [auth, setAuth] = useState<AuthType>(now?.auth_type ?? "header");
  const id = (name: string) => `${kind}-${now?.id ?? "new"}-${name}`;
  const mcp = kind === "mcp";
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const body = { kind, ...Object.fromEntries(new FormData(e.currentTarget)) };
        const r = await run("save", now ? "PATCH" : "POST", now ? `/api/integrations/connections/${now.id}` : "/api/integrations/connections", body);
        if (r.ok) onDone();
      }}
    >
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label="Name" htmlFor={id("name")}>
          <Input id={id("name")} name="name" required maxLength={80} defaultValue={now?.name} />
        </FormField>
        <FormField label={mcp ? "Address" : "Base address"} htmlFor={id("base_url")}>
          <Input id={id("base_url")} name="base_url" type="url" required placeholder="https://" defaultValue={now?.base_url ?? ""} />
        </FormField>
        {mcp ? null : (
          <FormField label="How it signs in" htmlFor={id("auth_type")}>
            <Select id={id("auth_type")} name="auth_type" value={auth} onChange={(e) => setAuth(e.target.value as AuthType)}>
              {AUTH.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </Select>
          </FormField>
        )}
        {!mcp && auth === "header" ? (
          <FormField label="Header name" htmlFor={id("header_name")}>
            <Input id={id("header_name")} name="header_name" required placeholder="x-api-key" defaultValue={now?.header_name ?? ""} />
          </FormField>
        ) : null}
        {!mcp && auth === "basic" ? (
          <FormField label="User name" htmlFor={id("username")}>
            <Input id={id("username")} name="username" required autoComplete="off" defaultValue={now?.username ?? ""} />
          </FormField>
        ) : null}
        <FormField label={mcp ? "Token" : auth === "basic" ? "Password" : "Secret"} htmlFor={id("secret")} hint={now?.hasSecret ? "Leave it empty to keep the saved one." : mcp ? "Leave it empty if the server needs none." : undefined}>
          <Input id={id("secret")} name="secret" type="password" autoComplete="new-password" spellCheck={false} required={!mcp && !now?.hasSecret} />
        </FormField>
      </div>
      {mcp ? null : (
        <FormField label="Notes" htmlFor={id("notes")}>
          <Textarea id={id("notes")} name="notes" rows={2} maxLength={1000} defaultValue={now?.notes ?? ""} />
        </FormField>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant="primary" loading={busy === "save"}>
          Save
        </Button>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <ActionMessage message={message} />
      </div>
    </form>
  );
}
