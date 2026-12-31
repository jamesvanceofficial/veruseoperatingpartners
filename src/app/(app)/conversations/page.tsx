import Link from "next/link";
import { STATUS_LABELS, type Status } from "@/modules/assistant/rules";
import { listConversations } from "@/modules/assistant/staff";
import { ConversationTable } from "@/modules/assistant/ui/ConversationTable";
import { requireStaffPage } from "@/shared/session";
import { createClient } from "@/shared/supabase/server";
import { EmptyState } from "@/shared/ui/EmptyState";
import { PageShell } from "@/shared/ui/PageShell";

export const metadata = { title: "Conversations" };

/** Stage 67 — everything the assistant is talking about, newest first. */
export default async function ConversationsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  await requireStaffPage();
  const { status } = await searchParams;
  const all = await listConversations(await createClient());
  const chosen = status && status in STATUS_LABELS ? (status as Status) : null;
  const rows = chosen ? all.filter((r) => r.status === chosen) : all;
  const chips: [string, string | null, number][] = [["All", null, all.length], ...(Object.keys(STATUS_LABELS) as Status[]).map((s): [string, string, number] => [STATUS_LABELS[s], s, all.filter((r) => r.status === s).length])];
  return (
    <PageShell title="Conversations" subtitle="Every chat, email and text conversation the assistant is part of.">
      <nav aria-label="Status" className="flex flex-wrap gap-2">
        {chips.map(([label, key, n]) => (
          <Link key={label} href={key ? `/conversations?status=${key}` : "/conversations"} aria-current={chosen === key ? "page" : undefined} className={`focus-ring inline-flex min-h-10 items-center rounded-full border px-4 text-[14px] ${chosen === key ? "border-[var(--mark)] text-[var(--accent-text)]" : "border-[var(--hairline-strong)] text-[var(--text)]"}`}>
            {label} ({n})
          </Link>
        ))}
      </nav>
      {rows.length ? <ConversationTable rows={rows} /> : <EmptyState title="No conversations" description={chosen ? "None with this status." : "They show here as soon as someone writes to the assistant."} />}
    </PageShell>
  );
}
