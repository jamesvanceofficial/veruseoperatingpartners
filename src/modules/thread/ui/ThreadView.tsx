import type { SupabaseClient } from "@supabase/supabase-js";
import { getDeps } from "@/modules/assistant/setup";
import { CALL_COLUMNS, callsNotReady } from "@/modules/calls/calls";
import { CallDetails, type ShownCall } from "@/modules/calls/ui/CallDetails";
import type { Paged } from "@/shared/paging";
import { createAdminClient } from "@/shared/supabase/admin";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Pager } from "@/shared/ui/Pager";
import { waysToReply, type ThreadKey } from "../actions";
import { getThreadRow, listItems, type ThreadItem } from "../data";
import { AssistantState } from "./AssistantState";
import { ReplyBox } from "./ReplyBox";

export const KIND_TAGS: Record<ThreadItem["kind"], string> = { call: "CALL", text: "TEXT", email: "EMAIL", chat: "CHAT", note: "NOTE" };
const SENDERS = { james: "James", assistant: "The assistant", automatic: "COMPASS automatic", note: "VERUS" } as const;

export const KindTag = ({ kind }: { kind: ThreadItem["kind"] }) => <span className="rounded-full border border-[color-mix(in_srgb,var(--mark)_50%,transparent)] px-2 py-0.5 text-[12px] font-semibold tracking-[0.06em] text-[var(--accent-text)]">{KIND_TAGS[kind]}</span>;

export async function callsIn(db: SupabaseClient, items: { call_id: string | null }[]): Promise<Map<string, ShownCall>> {
  const ids = items.flatMap((i) => (i.call_id ? [i.call_id] : []));
  if (!ids.length) return new Map();
  const { data, error } = await db.from("calls").select(CALL_COLUMNS).in("id", ids);
  if (error) throw error;
  return new Map((data as unknown as ShownCall[]).map((c) => [c.id, c]));
}

function Item({ i, them, call }: { i: ThreadItem; them: string; call: ShownCall | undefined }) {
  const theirs = i.sender === "lead";
  return (
    <li className={`flex w-full max-w-[640px] flex-col gap-1.5 ${theirs ? "self-start" : "items-end self-end"}`}>
      <p className="flex flex-wrap items-center gap-2 text-[13px] text-[var(--muted)]">
        <KindTag kind={i.kind} />
        <span>
          {i.kind === "note" ? "Note" : theirs ? them : SENDERS[i.sender as keyof typeof SENDERS]}, <LocalTime value={i.at} />
          {i.status === "queued" || i.status === "sending" ? ", waiting to go out" : ""}
        </span>
      </p>
      <div className={`min-w-0 max-w-full rounded-[14px] border px-4 py-3 text-[14.5px] leading-relaxed [overflow-wrap:anywhere] ${theirs ? "border-[var(--hairline-strong)]" : i.kind === "note" ? "border-dashed border-[var(--yellow)]" : i.sender === "james" ? "border-[var(--mark)]" : "border-[var(--hairline)] bg-[var(--surface-strong)]"}`}>
        {call ? (
          <CallDetails call={call} />
        ) : (
          <>
            {i.subject ? <p className="mb-1 font-semibold text-[var(--text)]">{i.subject}</p> : null}
            <p className="whitespace-pre-wrap text-[var(--text)]">{i.body}</p>
          </>
        )}
      </div>
      {i.status === "failed" && !call ? <p className="text-[13px] text-[var(--red)]">{i.error ?? "Not sent"}</p> : null}
    </li>
  );
}

/** One thread, the same on Conversations and on the business page. */
export async function ThreadView({ db, thread, them, page, path, params, pageWord, hash, start }: { db: SupabaseClient; thread: ThreadKey; them: string; page: number; path: string; params?: Record<string, string | undefined>; pageWord: string; hash?: string; start?: "text" | "email" | "call" | "note" }) {
  const admin = createAdminClient();
  const [items, row, ways, calls, deps]: [Paged<ThreadItem>, Awaited<ReturnType<typeof getThreadRow>>, Awaited<ReturnType<typeof waysToReply>>, string | null, Awaited<ReturnType<typeof getDeps>>] = await Promise.all([
    listItems(db, thread.key, page), getThreadRow(db, thread.key), waysToReply(admin, thread), callsNotReady(admin), getDeps(admin),
  ]);
  const shown = await callsIn(db, items.rows);
  const lastSubject = [...items.rows].reverse().find((i) => i.kind === "email" && i.subject)?.subject;
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <AssistantState threadKey={thread.key} connected={Boolean(deps.ask)} on={row?.assistant_on ?? false} takenOver={row?.taken_over ?? false} waiting={row?.needs_reply ?? false} />
      {items.total ? (
        <>
          {/* Reversed, so it opens at the newest message with no script. */}
          <div tabIndex={0} role="region" aria-label="The conversation" className="focus-ring flex max-h-[65dvh] flex-col-reverse overflow-y-auto overscroll-contain pr-1">
            <ol aria-label="Everything said, oldest first" className="flex flex-col gap-5">
              {items.rows.map((i) => (
                <Item key={i.id} i={i} them={them} call={i.call_id ? shown.get(i.call_id) : undefined} />
              ))}
            </ol>
          </div>
          {items.total > items.rows.length ? (
            <div className="flex flex-col gap-1">
              <p className="text-[13px] text-[var(--muted)]">The newest are on the first page. Next shows older ones.</p>
              <Pager paged={items} path={path} params={params} name={pageWord} hash={hash} />
            </div>
          ) : null}
        </>
      ) : (
        <p className="text-[14px] text-[var(--muted)]">Nothing has been said yet.</p>
      )}
      <ReplyBox key={`${thread.key}:${start ?? ""}`} threadKey={thread.key} orgId={thread.orgId} ways={ways} calls={calls} subject={lastSubject ? `Re: ${lastSubject.replace(/^(re:\s*)+/i, "")}`.slice(0, 150) : ""} start={start} />
    </div>
  );
}
