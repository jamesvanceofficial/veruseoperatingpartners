import Link from "next/link";
import { businessUrl } from "@/modules/organizations/tabs";
import { stepLabel } from "@/modules/opportunities/path";
import { readKey } from "@/modules/thread/actions";
import { countThreads, getThreadRow, listThreads, VIEWS } from "@/modules/thread/data";
import { KindTag, ThreadView } from "@/modules/thread/ui/ThreadView";
import { listParams, loadList, pageNumber } from "@/shared/paging";
import { requireStaffPage } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { AutoRefresh } from "@/shared/ui/AutoRefresh";
import { Badge } from "@/shared/ui/Badge";
import { Button } from "@/shared/ui/Button";
import { buttonClassName } from "@/shared/ui/buttonStyles";
import { Card } from "@/shared/ui/Card";
import { cn } from "@/shared/ui/cn";
import { Input } from "@/shared/ui/FormField";
import { LinkButton } from "@/shared/ui/LinkButton";
import { LocalTime } from "@/shared/ui/LocalTime";
import { Pager } from "@/shared/ui/Pager";
import { PageShell } from "@/shared/ui/PageShell";

export const metadata = { title: "Conversations" };

const EMPTY = { needs: "Nobody is waiting for a reply.", all: "Nothing has been said yet. Calls, texts and emails show here by themselves.", assistant: "The assistant isn't answering anyone right now." };

/** Stage 70 — one inbox: every business on the left, its whole thread on the right. */
export default async function ConversationsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage();
  const params = await listParams(searchParams);
  // Staff only, checked just above. This client skips a check per row, which a long inbox would feel.
  const supabase = createAdminClient();
  const view = VIEWS.find((v) => v.key === params.view)?.key ?? "needs";
  const open = params.open ? readKey(params.open) : null;
  const [paged, counts, current] = await Promise.all([loadList("conversations", () => listThreads(supabase, { view, q: params.q, page: pageNumber(params.page) })), countThreads(supabase, params.q).catch(() => null), open ? getThreadRow(supabase, open.key) : null]);
  const href = (change: Record<string, string | undefined>) => `/conversations?${new URLSearchParams(Object.entries({ view, q: params.q, page: params.page, ...change }).filter((e): e is [string, string] => Boolean(e[1])))}`;
  return (
    <PageShell title="Conversations" subtitle="Every call, text and email with a business, in one place.">
      <AutoRefresh seconds={30} />
      <nav aria-label="Which conversations" className="flex flex-wrap gap-2">
        {VIEWS.map((v) => (
          <Link key={v.key} href={href({ view: v.key, page: undefined, open: undefined })} aria-current={view === v.key ? "page" : undefined} className={buttonClassName({ variant: view === v.key ? "primary" : "secondary" })}>
            {v.label}{counts ? ` (${counts[v.key].toLocaleString("en-US")})` : ""}
          </Link>
        ))}
      </nav>
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div className={cn("flex min-w-0 flex-col gap-3", open && "hidden lg:flex")}>
          <form method="GET" action="/conversations" className="flex gap-2">
            <input type="hidden" name="view" value={view} />
            <Input type="search" name="q" aria-label="Search name, email or phone" placeholder="Search name, email or phone" defaultValue={params.q ?? ""} className="min-w-0 flex-1" />
            <Button type="submit">Show</Button>
          </form>
          {!paged ? (
            <p className="text-[14px] text-[var(--muted)]">This list couldn&apos;t be loaded. Nothing is lost. Reload the page in a minute.</p>
          ) : !paged.total ? (
            <p className="py-3 text-[14px] text-[var(--muted)]">{params.q ? "Nothing matches those words." : EMPTY[view]}</p>
          ) : (
            <>
              <ul className="flex flex-col gap-2">
                {paged.rows.map((t) => (
                  <li key={t.thread_key}>
                    <Link href={href({ open: t.thread_key })} aria-current={open?.key === t.thread_key ? "true" : undefined} className={cn("focus-ring flex min-h-11 flex-col gap-1.5 rounded-[14px] border px-4 py-3", open?.key === t.thread_key ? "border-[var(--mark)] bg-[var(--surface-strong)]" : "border-[var(--hairline)] hover:bg-[var(--surface-strong)]")}>
                      <span className="flex items-start justify-between gap-3">
                        <span className="min-w-0 font-semibold text-[var(--text)]">{t.name}</span>
                        <span className="shrink-0 text-[13px] text-[var(--muted)]"><LocalTime value={t.last_at} /></span>
                      </span>
                      <span className="flex flex-wrap items-center gap-2">
                        <KindTag kind={t.last_kind as Parameters<typeof KindTag>[0]["kind"]} />
                        <span className="text-[13px] text-[var(--muted)]">{t.step ? stepLabel(t.step) : "Not in the pipeline yet"}</span>
                        {t.needs_reply ? <Badge tone="yellow">Needs a reply</Badge> : null}
                      </span>
                      <span className="line-clamp-2 text-[14px] text-[var(--muted)] [overflow-wrap:anywhere]">{t.last_body || (t.last_kind === "call" ? "Phone call" : "")}</span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Pager paged={paged} path="/conversations" params={{ view, q: params.q }} />
            </>
          )}
        </div>
        <div className={cn("min-w-0", !open && "hidden lg:block")}>
          {open && (current || open.orgId) ? (
            <Card className="flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-[20px] leading-tight text-[var(--text)]">{current?.name ?? "No conversation yet"}</h2>
                  {current?.contact_name ? <p className="text-[14px] text-[var(--muted)]">{current.contact_name}</p> : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <LinkButton href={href({})} className="lg:hidden">Back to the list</LinkButton>
                  {open.orgId ? <LinkButton href={businessUrl(open.orgId)}>Open business page</LinkButton> : null}
                </div>
              </div>
              <ThreadView db={supabase} thread={open} them={current?.contact_name ?? "Visitor"} page={pageNumber(params.older)} path="/conversations" params={{ view, q: params.q, page: params.page, open: open.key }} pageWord="older" />
            </Card>
          ) : (
            <Card>
              <p className="text-[14px] text-[var(--muted)]">{params.open ? "That conversation is no longer there. Choose another one on the left." : "Choose a business on the left to read everything said with them."}</p>
            </Card>
          )}
        </div>
      </div>
    </PageShell>
  );
}
