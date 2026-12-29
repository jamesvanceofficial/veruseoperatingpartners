// What a client login sees: Home, Projects, Meetings, Support. Plain words, their own company only. Staff screens never import these.
import Link from "next/link";
import { notFound } from "next/navigation";
import { PaymentSchedule } from "@/modules/proposals/PaymentSchedule";
import { TicketReplyForm } from "@/modules/support/TicketReplyForm";
import { formatCurrency, formatDate } from "@/shared/format";
import { createAdminClient } from "@/shared/supabase/admin";
import { Badge, type Tone } from "@/shared/ui/Badge";
import { Card } from "@/shared/ui/Card";
import { LinkButton } from "@/shared/ui/LinkButton";
import { LocalTime } from "@/shared/ui/LocalTime";
import { PageShell } from "@/shared/ui/PageShell";
import { getClientHome, getClientMeeting, getClientProject, getClientTicket, listClientMeetings, listClientProjects, listClientTickets, type ClientMeeting, type ClientTask, type ClientTicket } from "./data";
import { PROJECT_WORDS, TASK_WORDS, TICKET_WORDS } from "./rules";

const Quiet = ({ children }: { children: React.ReactNode }) => <p className="text-[14px] text-[var(--muted)]">{children}</p>;
const statusTone = (status: string): Tone => (status === "complete" || status === "resolved" ? "green" : status === "in_progress" || status === "open" ? "accent" : status === "blocked" || status === "on_hold" || status === "waiting_on_client" ? "yellow" : "neutral");

function Bar({ pct, label }: { pct: number; label: string }) {
  return (
    <div role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label} className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-strong)]">
      <div className="h-full rounded-full bg-[var(--mark)]" style={{ width: `${pct}%` }} />
    </div>
  );
}

function Block({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[18px] leading-tight text-[var(--text)]">{title}</h2>
        {action}
      </div>
      {children}
    </Card>
  );
}

const List = ({ children }: { children: React.ReactNode }) => <ul className="flex flex-col divide-y divide-[var(--hairline)]">{children}</ul>;

function Line({ href, title, note, end }: { href?: string; title: string; note?: React.ReactNode; end?: React.ReactNode }) {
  const inside = (
    <>
      <span className="min-w-0">
        <span className="break-words text-[15px] font-medium text-[var(--text)]">{title}</span>
        {note ? <span className="block text-[14px] text-[var(--muted)]">{note}</span> : null}
      </span>
      {end}
    </>
  );
  const look = "flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5";
  return <li>{href ? <Link href={href} className={`focus-ring rounded-[8px] ${look} hover:text-[var(--accent-text)]`}>{inside}</Link> : <div className={look}>{inside}</div>}</li>;
}

const TaskLine = ({ t }: { t: ClientTask }) => <Line title={t.title} note={t.due_date ? `Due ${formatDate(t.due_date)}` : undefined} end={<Badge tone={statusTone(t.status)}>{TASK_WORDS[t.status] ?? t.status}</Badge>} />;
const TicketLine = ({ t }: { t: ClientTicket }) => <Line href={`/support-tickets/${t.id}`} title={t.subject} note={<>Sent <LocalTime value={t.opened_at} /></>} end={<Badge tone={statusTone(t.status)}>{TICKET_WORDS[t.status] ?? t.status}</Badge>} />;
const MeetingLine = ({ m }: { m: ClientMeeting }) => <Line href={`/meetings/${m.id}`} title={m.title} note={m.scheduled_at ? <LocalTime value={m.scheduled_at} /> : "No time set yet"} end={m.cancelled_at ? <Badge tone="red">Cancelled</Badge> : undefined} />;
const NewTicket = () => <LinkButton href="/support-tickets/new" variant="primary">New ticket</LinkButton>;

/** Home shows the next few; the rest are under Projects. */
const HOME_TASKS = 6;

export async function ClientHome({ orgId }: { orgId: string }) {
  const home = await getClientHome(createAdminClient(), orgId);
  const { build, nextMeeting, tasks, tickets, plan } = home;
  return (
    <PageShell title="Your build" subtitle={`Where everything stands for ${home.company}.`}>
      <Block title={build ? build.label : "Your build"} action={build ? <span className="text-[15px] font-semibold text-[var(--text)]">{build.pct}% done</span> : undefined}>
        {build ? (
          <>
            <Bar pct={build.pct} label="Your whole build" />
            {build.startDate || build.targetDate ? (
              <Quiet>{[build.startDate ? `Starts ${formatDate(build.startDate)}` : null, build.targetDate ? `Planned to finish ${formatDate(build.targetDate)}` : null].filter(Boolean).join(". ")}.</Quiet>
            ) : null}
            {build.phases.length ? (
              <ol className="flex flex-col divide-y divide-[var(--hairline)]">
                {build.phases.map((p) => (
                  <li key={p.id} className="py-3">
                    <details>
                      <summary className="focus-ring flex min-h-11 cursor-pointer list-none flex-col justify-center gap-2 rounded-[8px] [&::-webkit-details-marker]:hidden">
                        <span className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                          <span className="text-[15px] font-medium text-[var(--text)]">{p.name}</span>
                          <span className="text-[14px] text-[var(--muted)]">
                            {p.week_start === p.week_end ? `Week ${p.week_start}` : `Weeks ${p.week_start} to ${p.week_end}`}, {p.done} of {p.items.length} done
                          </span>
                        </span>
                        <Bar pct={p.pct} label={p.name} />
                      </summary>
                      <List>
                        {p.items.map((i) => (
                          <Line key={i.id} title={i.description} end={<Badge tone={statusTone(i.status)}>{PROJECT_WORDS[i.status] ?? i.status}</Badge>} />
                        ))}
                      </List>
                    </details>
                  </li>
                ))}
              </ol>
            ) : null}
          </>
        ) : (
          <Quiet>Your build plan shows here once it&apos;s set.</Quiet>
        )}
      </Block>

      {home.payments.length ? <Block title="Your payments"><PaymentSchedule payments={home.payments} /></Block> : null}

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <Block title="Next meeting">{nextMeeting ? <List><MeetingLine m={nextMeeting} /></List> : <Quiet>No meeting is set right now.</Quiet>}</Block>
        <Block title="Open tasks">
          {tasks.length ? <List>{tasks.slice(0, HOME_TASKS).map((t) => <TaskLine key={t.id} t={t} />)}</List> : <Quiet>No open tasks.</Quiet>}
          {tasks.length > HOME_TASKS ? <Link href="/projects" className="text-link inline-flex min-h-11 items-center self-start text-[14px]">See all {tasks.length} in Projects</Link> : null}
        </Block>
        <Block title="Support tickets" action={<NewTicket />}>{tickets.length ? <List>{tickets.map((t) => <TicketLine key={t.id} t={t} />)}</List> : <Quiet>You have no open tickets.</Quiet>}</Block>
        <Block title="Your monthly support plan">
          {plan ? (
            <div className="flex flex-col gap-1">
              <p className="text-[20px] font-semibold text-[var(--text)]">{plan.name}{plan.monthly ? `, ${formatCurrency(plan.monthly)} a month` : ""}</p>
              {plan.responseTime ? <Quiet>We reply to tickets within: {plan.responseTime.toLowerCase()}.</Quiet> : null}
              {plan.active ? plan.firstBillingDate ? <Quiet>First bill: {formatDate(plan.firstBillingDate)}.</Quiet> : null : <Quiet>It starts after your build is handed over.</Quiet>}
            </div>
          ) : (
            <Quiet>No support plan is set up yet.</Quiet>
          )}
        </Block>
        {home.reportId ? (
          <Block title="Your report">
            <Quiet>Your Business Assessment: your score, what is holding the business back, and the plan.</Quiet>
            <div>
              <LinkButton href={`/business-assessments/${home.reportId}/report`} variant="secondary">Open your report</LinkButton>
            </div>
          </Block>
        ) : null}
      </div>
    </PageShell>
  );
}

export async function ClientProjects({ orgId }: { orgId: string }) {
  const projects = await listClientProjects(createAdminClient(), orgId);
  return (
    <PageShell title="Projects" subtitle="Each part of the work, and how far along it is.">
      {projects.length ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {projects.map((p) => (
            <Card key={p.id} className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Link href={`/projects/${p.id}`} className="text-link text-[16px] font-semibold">{p.name}</Link>
                <Badge tone={statusTone(p.status)}>{PROJECT_WORDS[p.status] ?? p.status}</Badge>
              </div>
              <Bar pct={p.pct} label={p.name} />
              <Quiet>{p.done} of {p.total} tasks done{p.due_date ? `. Due ${formatDate(p.due_date)}` : ""}.</Quiet>
            </Card>
          ))}
        </div>
      ) : (
        <Card><Quiet>No projects yet. They show here once the work is planned out.</Quiet></Card>
      )}
    </PageShell>
  );
}

export async function ClientProject({ orgId, id }: { orgId: string; id: string }) {
  const found = await getClientProject(createAdminClient(), orgId, id);
  if (!found) notFound();
  const { project: p, tasks } = found;
  return (
    <PageShell title={p.name} subtitle={[PROJECT_WORDS[p.status] ?? p.status, p.start_date ? `starts ${formatDate(p.start_date)}` : null, p.due_date ? `due ${formatDate(p.due_date)}` : null].filter(Boolean).join(", ")}>
      <Link href="/projects" className="back-link">← Projects</Link>
      <Block title="Tasks" action={<span className="text-[15px] font-semibold text-[var(--text)]">{p.pct}% done</span>}>
        <Bar pct={p.pct} label={p.name} />
        {tasks.length ? <List>{tasks.map((t) => <TaskLine key={t.id} t={t} />)}</List> : <Quiet>No tasks yet.</Quiet>}
      </Block>
    </PageShell>
  );
}

export async function ClientMeetings({ orgId }: { orgId: string }) {
  const meetings = await listClientMeetings(createAdminClient(), orgId);
  // The page is rendered per request, so "now" is the time they opened it.
  const now = new Date().toISOString();
  const ahead = meetings.filter((m) => !m.scheduled_at || Date.parse(m.scheduled_at) >= Date.parse(now)).reverse();
  const past = meetings.filter((m) => m.scheduled_at && Date.parse(m.scheduled_at) < Date.parse(now));
  return (
    <PageShell title="Meetings" subtitle="What is coming up, and what we covered.">
      <Block title="Coming up">{ahead.length ? <List>{ahead.map((m) => <MeetingLine key={m.id} m={m} />)}</List> : <Quiet>No meeting is set right now.</Quiet>}</Block>
      <Block title="Past meetings">{past.length ? <List>{past.map((m) => <MeetingLine key={m.id} m={m} />)}</List> : <Quiet>None yet.</Quiet>}</Block>
    </PageShell>
  );
}

export async function ClientMeetingPage({ orgId, id }: { orgId: string; id: string }) {
  const m = await getClientMeeting(createAdminClient(), orgId, id);
  if (!m) notFound();
  const parts: [string, string | null][] = [["Agenda", m.agenda], ["Notes", m.notes], ["Decisions", m.decisions]];
  const items = m.action_items.filter((a) => a.status !== "cancelled");
  return (
    <PageShell title={m.title}>
      <Link href="/meetings" className="back-link">← Meetings</Link>
      <p className="flex flex-wrap items-center gap-3 text-[15px] text-[var(--text)]">
        {m.scheduled_at ? <LocalTime value={m.scheduled_at} /> : "No time set yet"}
        {m.cancelled_at ? <Badge tone="red">Cancelled</Badge> : null}
      </p>
      {parts.map(([title, words]) => (words ? <Block key={title} title={title}><p className="whitespace-pre-wrap text-[15px] leading-relaxed text-[var(--text)]">{words}</p></Block> : null))}
      {items.length ? (
        <Block title="Next steps">
          <List>{items.map((a) => <Line key={a.id} title={a.description} note={a.due_date ? `Due ${formatDate(a.due_date)}` : undefined} end={<Badge tone={statusTone(a.status)}>{TASK_WORDS[a.status] ?? a.status}</Badge>} />)}</List>
        </Block>
      ) : null}
    </PageShell>
  );
}

export async function ClientTickets({ orgId }: { orgId: string }) {
  const tickets = await listClientTickets(createAdminClient(), orgId);
  const open = tickets.filter((t) => t.status !== "resolved" && t.status !== "closed");
  const done = tickets.filter((t) => !open.includes(t));
  return (
    <PageShell title="Support" subtitle="Send us anything that isn't working, or that you want changed." actions={<NewTicket />}>
      <Block title="Open tickets">{open.length ? <List>{open.map((t) => <TicketLine key={t.id} t={t} />)}</List> : <Quiet>You have no open tickets.</Quiet>}</Block>
      {done.length ? <Block title="Finished tickets"><List>{done.map((t) => <TicketLine key={t.id} t={t} />)}</List></Block> : null}
    </PageShell>
  );
}

export async function ClientTicketPage({ orgId, id }: { orgId: string; id: string }) {
  const found = await getClientTicket(createAdminClient(), orgId, id);
  if (!found) notFound();
  const { ticket: t, replies } = found;
  const waiting = !t.first_responded_at && t.response_due_at && t.status !== "resolved" && t.status !== "closed";
  return (
    <PageShell title={t.subject}>
      <Link href="/support-tickets" className="back-link">← Support</Link>
      <p className="flex flex-wrap items-center gap-3 text-[14px] text-[var(--muted)]">
        <Badge tone={statusTone(t.status)}>{TICKET_WORDS[t.status] ?? t.status}</Badge>
        <span>Sent <LocalTime value={t.opened_at} />{waiting ? <>. You will hear from us by <LocalTime value={t.response_due_at!} /></> : null}</span>
      </p>
      {t.description ? <Block title="What you sent"><p className="whitespace-pre-wrap text-[15px] leading-relaxed text-[var(--text)]">{t.description}</p></Block> : null}
      <Block title="Replies">
        {replies.length ? (
          replies.map((r) => (
            <div key={r.id} className="flex flex-col gap-1 border-t border-[var(--hairline)] pt-4 first:border-0 first:pt-0">
              <span className="text-[14px] text-[var(--muted)]">{r.from}, <LocalTime value={r.created_at} /></span>
              <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-[var(--text)]">{r.body}</p>
            </div>
          ))
        ) : (
          <Quiet>No replies yet.</Quiet>
        )}
        <div className="border-t border-[var(--hairline)] pt-4"><TicketReplyForm ticketId={t.id} canLeaveInternalNotes={false} /></div>
      </Block>
    </PageShell>
  );
}
