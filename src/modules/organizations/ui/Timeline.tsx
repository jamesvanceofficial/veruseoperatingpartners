import { CallDetails, type ShownCall } from "@/modules/calls/ui/CallDetails";
import type { Paged } from "@/shared/paging";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Pager } from "@/shared/ui/Pager";
import { moveWords, type Event } from "../timeline";

const TAGS: Record<Event["kind"], string> = { call: "CALL", text: "TEXT", email: "EMAIL", chat: "CHAT", note: "NOTE", form: "FORM", assessment: "ASSESSMENT", booking: "CALENDAR", proposal: "PROPOSAL", payment: "PAYMENT", move: "STEP", build: "BUILD", support: "SUPPORT" };
const SAID = ["call", "text", "email", "chat", "note"];
const who = (e: Event, them: string) => (e.kind === "move" ? (e.who === "automatic" ? "By itself" : `By ${e.who}`) : !SAID.includes(e.kind) ? null : e.who === "lead" ? them : ({ james: "James", assistant: "The assistant", automatic: "COMPASS automatic", note: "VERUS" }[e.who ?? ""] ?? null));
const LONG = 220;

/** Everything that happened with one business, oldest first. */
export function Timeline({ paged, calls, them, path, params }: { paged: Paged<Event>; calls: Map<string, ShownCall>; them: string; path: string; params: Record<string, string | undefined> }) {
  if (!paged.total) return <p className="text-[14px] text-[var(--muted)]">Nothing yet.</p>;
  return (
    <div className="flex flex-col gap-4">
      <ol className="flex flex-col divide-y divide-[var(--hairline)]">
        {paged.rows.map((e) => {
          const title = e.kind === "move" ? moveWords(e.title ?? "") : e.title;
          const call = e.call_id ? calls.get(e.call_id) : undefined;
          const body = e.body?.trim() ?? "";
          const by = who(e, them);
          return (
            <li key={e.id} className="grid grid-cols-1 gap-x-5 gap-y-1 py-3 md:grid-cols-[170px_110px_minmax(0,1fr)]">
              <span className="text-[13px] text-[var(--muted)]"><LocalTime value={e.at} /></span>
              <span className="text-[12px] font-semibold tracking-[0.06em] text-[var(--accent-text)]">{TAGS[e.kind]}</span>
              <div className="min-w-0 text-[14.5px] leading-relaxed [overflow-wrap:anywhere]">
                {title || by || e.about ? (
                  <p className="text-[var(--text)]">
                    {title ? <span className="font-medium">{title}</span> : null}
                    {e.about ? <>{title ? " for " : null}<LocalTime value={e.about} /></> : null}
                    {by ? <span className="text-[var(--muted)]">{title || e.about ? ". " : ""}{by}</span> : null}
                  </p>
                ) : null}
                {call ? (
                  <CallDetails call={call} />
                ) : body.length > LONG ? (
                  <details>
                    <summary className="flex min-h-11 cursor-pointer items-center text-[var(--muted)]"><span className="line-clamp-2">{body.slice(0, LONG)}…</span></summary>
                    <p className="whitespace-pre-wrap text-[var(--text)]">{body}</p>
                  </details>
                ) : body ? (
                  <p className="whitespace-pre-wrap text-[var(--muted)]">{body}</p>
                ) : null}
                {e.status === "failed" && !call ? <p className="text-[13px] text-[var(--red)]">{e.error ?? "Not sent"}</p> : null}
              </div>
            </li>
          );
        })}
      </ol>
      <Pager paged={paged} path={path} params={params} name="events" hash="#timeline" />
    </div>
  );
}
