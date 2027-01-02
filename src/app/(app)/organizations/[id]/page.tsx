import { formatPhone } from "@/shared/phone";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isUuid } from "@/modules/automation/leads";
import { LeadSourceCard } from "@/modules/automation/LeadSourceCard";
import { getLeadSource } from "@/modules/automation/data";
import { getSheet } from "@/modules/callScript/data";
import { SHEET_FIELDS } from "@/modules/callScript/script";
import { ScriptSection } from "@/modules/callScript/ui/ScriptSection";
import { getNameFinder } from "@/modules/marketingOps/nameStore";
import { listCallsOf } from "@/modules/calls/calls";
import { CallDetails } from "@/modules/calls/ui/CallDetails";
import { getLeadPlans, listSteps } from "@/modules/followups/data";
import { KIND_LABELS } from "@/modules/followups/rules";
import { LeadPlan } from "@/modules/followups/ui/LeadPlan";
import { revenueRange } from "@/modules/marketingOps/leadStatus";
import { getOpportunityDeletePreview, listRecordsOf, listStatusReasons } from "@/modules/opportunities/data";
import { getBusiness } from "@/modules/opportunities/pipeline";
import { PLACE_LABELS, PLACE_TONE } from "@/modules/opportunities/path";
import { CloseMeter } from "@/modules/opportunities/PathParts";
import { StepBar } from "@/modules/opportunities/StepBar";
import { getOrganizationDeletePreview, getOrganizationOverview, listContacts } from "@/modules/organizations/data";
import { businessUrl, type SectionId } from "@/modules/organizations/tabs";
import { listEvents } from "@/modules/organizations/timeline";
import { BookForThem } from "@/modules/organizations/ui/BookForThem";
import { Timeline } from "@/modules/organizations/ui/Timeline";
import { readKey } from "@/modules/thread/actions";
import { getThreadRow } from "@/modules/thread/data";
import { callsIn, ThreadView } from "@/modules/thread/ui/ThreadView";
import { AssessmentListTable } from "@/modules/assessments/AssessmentListTable";
import { listAssessments } from "@/modules/assessments/data";
import { BuildPackageListTable } from "@/modules/buildPackages/BuildPackageListTable";
import { CreateBuildPackageButton } from "@/modules/buildPackages/CreateBuildPackageButton";
import { listBuildPackages } from "@/modules/buildPackages/data";
import { listLogins } from "@/modules/clientPortal/logins";
import { LoginsPanel } from "@/modules/clientPortal/LoginsPanel";
import { loadFinance, receivedFrom } from "@/modules/finance/data";
import { totalsOf } from "@/modules/finance/rules";
import { getLead } from "@/modules/marketingOps/data";
import { CallPrepCard, RepeatForms } from "@/modules/marketingOps/ui/CallPrepCard";
import { Website } from "@/modules/marketingOps/ui/Website";
import { listMeetings } from "@/modules/meetings/data";
import { MeetingListTable } from "@/modules/meetings/MeetingListTable";
import { DisqualifyButton } from "@/modules/opportunities/DisqualifyButton";
import { RequalifyButton } from "@/modules/opportunities/RequalifyButton";
import { ReviewPanel } from "@/modules/opportunities/ReviewPanel";
import { mainRecord } from "@/modules/opportunities/status";
import { StatusNote } from "@/modules/opportunities/StatusNote";
import { ContactsPanel } from "@/modules/organizations/ContactsPanel";
import { HEALTH_LABELS, ORG_TYPE_LABELS } from "@/modules/organizations/labels";
import { nextStep } from "@/modules/organizations/nextStep";
import { listProjects } from "@/modules/projects/data";
import { ProjectListTable } from "@/modules/projects/ProjectListTable";
import { getDealProposalState, listProposals } from "@/modules/proposals/data";
import { GenerateProposalButton } from "@/modules/proposals/GenerateProposalButton";
import { PaymentSchedule } from "@/modules/proposals/PaymentSchedule";
import { ProposalListTable } from "@/modules/proposals/ProposalListTable";
import { listPayments } from "@/modules/proposals/schedule";
import { businessTypeLabel, roleLabel, teamSizeLabel } from "@/modules/qualify/rules";
import { listStripeSubscriptionsForOrg } from "@/modules/stripe/data";
import { BusinessSubscriptions } from "@/modules/subscriptions/BusinessSubscriptions";
import { listSubscriptionsForOrg } from "@/modules/subscriptions/data";
import { listTickets } from "@/modules/support/data";
import { TicketListTable } from "@/modules/support/TicketListTable";
import { listTasks } from "@/modules/tasks/data";
import { TaskListTable } from "@/modules/tasks/TaskListTable";
import { ownerToday } from "@/shared/ownerTime";
import { formatCurrency, formatDate, formatMoney, formatNumber } from "@/shared/format";
import { getViewer, requireStaffPage } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { createClient } from "@/shared/supabase/server";
import { LocalTime } from "@/shared/ui/LocalTime";
import { listParams, pageNumber } from "@/shared/paging";
import { Badge } from "@/shared/ui/Badge";
import { Card } from "@/shared/ui/Card";
import { DangerZone } from "@/shared/ui/DangerZone";
import { LinkButton } from "@/shared/ui/LinkButton";

const Quiet = ({ children }: { children: React.ReactNode }) => <p className="text-[14px] text-[var(--muted)]">{children}</p>;

function Section({ id, title, actions, children }: { id: SectionId; title: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="flex scroll-mt-20 flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={`${id}-title`} className="text-[20px] leading-tight text-[var(--text)]">{title}</h2>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
      {children}
    </section>
  );
}

function Facts({ items, wide }: { items: [string, React.ReactNode][]; wide?: boolean }) {
  return (
    <dl className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${wide ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
      {items.map(([label, value]) => (
        <div key={label} className="min-w-0">
          <dt className="section-label">{label}</dt>
          <dd className="mt-0.5 break-words text-[14px] text-[var(--text)]">{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Money received is the owner's to see, like Finance. A failure here must not take the page with it. */
async function received(orgId: string) {
  try {
    return receivedFrom(await loadFinance(createAdminClient()), orgId);
  } catch (err) {
    console.error("[finance] payments of a business not loaded:", (err as { message?: string })?.message ?? "unknown error");
    return null;
  }
}

/** Notes written by hand, newest first. */
async function notesOf(db: Awaited<ReturnType<typeof createClient>>, orgId: string) {
  const { data, error } = await db.from("communication_log").select("id, body, occurred_at").eq("org_id", orgId).eq("type", "note").order("occurred_at", { ascending: false });
  if (error) throw error;
  return data as { id: string; body: string; occurred_at: string }[];
}
async function wasOpened(db: Awaited<ReturnType<typeof createClient>>, proposalId: string | undefined): Promise<boolean> {
  if (!proposalId) return false;
  const { data, error } = await db.from("proposal_views").select("id").eq("proposal_id", proposalId).limit(1);
  if (error) throw error;
  return data.length > 0;
}

const REPLIES = ["call", "text", "email", "note"] as const;

/** The one page for a business: where they stand, what to do next, everything said and everything on file (Stage 70). */
export default async function BusinessPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireStaffPage();
  const { id } = await params;
  const words = await listParams(searchParams);
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const admin = createAdminClient();
  const overview = await getOrganizationOverview(supabase, id);
  if (!overview) notFound();
  const { org } = overview;
  const owner = (await getViewer()).profile?.role === "verus_admin";

  const [business, records, contacts, logins, source, assessments, meetings, proposals, schedule, packages, projects, tasks, tickets, subscriptions, stripeSubs, orgPreview, money, calls, notes, events, thread, findName, sheet] = await Promise.all([
    getBusiness(supabase, id),
    listRecordsOf(supabase, id),
    listContacts(supabase, id),
    listLogins(admin, id),
    getLeadSource(supabase, { orgId: id }),
    listAssessments(supabase, { orgId: id }).then((p) => p.rows),
    listMeetings(supabase, { orgId: id }).then((p) => p.rows),
    listProposals(supabase, { orgId: id }).then((p) => p.rows),
    listPayments(supabase, { orgId: id }),
    listBuildPackages(supabase, { orgId: id }).then((p) => p.rows),
    listProjects(supabase, { orgId: id }).then((p) => p.rows),
    listTasks(supabase, { orgId: id }).then((p) => p.rows),
    listTickets(supabase, { orgId: id }).then((p) => p.rows),
    listSubscriptionsForOrg(supabase, id),
    listStripeSubscriptionsForOrg(supabase, id),
    getOrganizationDeletePreview(admin, id),
    owner ? received(id) : null,
    listCallsOf(supabase, id),
    notesOf(supabase, id),
    listEvents(admin, id, owner, pageNumber(words.events)),
    getThreadRow(supabase, id),
    getNameFinder(supabase),
    getSheet(supabase, id),
  ]);

  const record = mainRecord(records);
  const [lead, plans, proposalState, recordPreview, shownCalls] = await Promise.all([
    business?.lead_id ? getLead(supabase, business.lead_id) : null,
    business?.lead_id ? getLeadPlans(supabase, business.lead_id) : [],
    record ? getDealProposalState(supabase, record.id) : null,
    record ? getOpportunityDeletePreview(supabase, record.id) : null,
    callsIn(supabase, events.rows),
  ]);
  const [opened, firstSteps] = await Promise.all([wasOpened(supabase, proposalState?.latest?.id), plans[0] && !plans.some((p) => p.enrollment) ? listSteps(supabase, [plans[0].plan.id]) : []]);

  const review = lead?.reviewReason ? { reason: lead.reviewReason, at: lead.createdAt } : null;
  const status = record ? ((await listStatusReasons(supabase, [record], new Map(review ? [[record.id, review]] : []))).get(record.id) ?? null) : null;
  const place = business?.place ?? "open";
  /** Nothing new is started for a business that is Lost, not a fit or not reviewed yet. */
  const open = place !== "lost" && place !== "not_a_fit" && !review;
  const contact = contacts.find((c) => c.is_primary) ?? contacts[0] ?? null;
  const contactName = lead?.name ?? contact?.full_name ?? null;
  const phone = lead?.phone ?? contact?.phone ?? org.phone;
  const email = lead?.email || contact?.email || null;
  const website = lead?.website ?? org.website;
  const now = new Date().toISOString();
  const today = ownerToday();
  const upcoming = meetings.flatMap((m) => (!m.cancelled_at && m.scheduled_at && m.scheduled_at > now ? [{ id: m.id, scheduled_at: m.scheduled_at }] : [])).sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at))[0] ?? null;
  const step = nextStep({
    orgId: id, step: business?.step ?? null, place, automatic: status?.automatic ?? false, call: upcoming ? { meetingId: upcoming.id, at: upcoming.scheduled_at } : null, callHeld: record?.stage === "call_held",
    waiting: thread?.needs_reply ?? false, proposal: proposalState?.latest ? { ...proposalState.latest, viewed: opened } : null, assessmentReady: proposalState?.ready ?? false, paymentLate: schedule.some((p) => !p.paid_on && p.due_date !== null && p.due_date < today), packageId: packages[0]?.id ?? null,
  });
  const canDisqualify = open && business?.step !== null && (business?.step ?? 0) < 5 && org.type === "prospect" && !org.is_demo;
  /** A script is for winning them; a client has signed already. */
  const scripted = open && (place === "open" || place === "started") && business?.step !== null && (business?.step ?? 0) < 5 && org.type !== "active_client";
  const canPropose = open && record && proposalState?.ready && (!proposalState.latest || proposalState.latest.status === "declined");
  const role = roleLabel(lead?.role ?? org.business_role);
  const team = teamSizeLabel(lead?.teamSize ?? org.team_size);
  const kind = (lead ? businessTypeLabel(lead.businessType, lead.businessTypeOther) : null) ?? org.industry;
  const start = REPLIES.find((r) => r === words.reply);
  const path = businessUrl(id);

  const free = assessments.find((a) => a.assessment_type === "quick_scan" && a.status === "completed") ?? null;
  const full = assessments.filter((a) => a.assessment_type === "full");
  const packaged = new Set(packages.map((p) => p.assessment_id));
  const unpackaged = full.filter((a) => a.status === "completed" && !packaged.has(a.id));
  const total = money ? totalsOf(money.map((m) => ({ kind: "in" as const, day: m.day, amount: m.amount, lineId: "", orgId: id }))).received : 0;

  const deleteMessage = [
    `Delete ${org.name}? This cannot be undone.`,
    ...(orgPreview.items.length ? ["This will also permanently delete:", ...orgPreview.items.map((i) => `• ${i.count} ${i.label}`)] : []),
    ...(orgPreview.linkedProfileCount ? [`Note: ${orgPreview.linkedProfileCount} user login(s) tied to this business will lose their access (not deleted).`] : []),
  ].join("\n");

  return (
    <>
      <header className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <Link href={org.type === "active_client" ? "/clients" : "/crm-pipeline"} className="back-link">
              {org.type === "active_client" ? "← All clients" : "← Pipeline"}
            </Link>
            <h1 className="page-title break-words">{org.name}</h1>
            <p className="mt-1 text-[15px] text-[var(--muted)]">{[contactName, role, team && /^(Just|More)/.test(team) ? team : team && `${team} people`, kind].filter(Boolean).join(", ") || "No contact on file yet"}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {org.type === "active_client" && place === "open" ? <Badge tone="green">Client</Badge> : business?.step ? <Badge tone={PLACE_TONE[place]}>{PLACE_LABELS[place]}</Badge> : <Badge>{ORG_TYPE_LABELS[org.type]}</Badge>}
              {business?.warm ? <Badge tone="green">Warm lead</Badge> : null}
              {org.status === "inactive" ? <Badge>Inactive</Badge> : null}
              {org.is_demo ? <Badge tone="yellow">Demo</Badge> : null}
            </div>
            {status ? <div className="mt-2"><StatusNote status={status} /></div> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <LinkButton href={`/organizations/${id}/edit`}>Edit business</LinkButton>
            {record ? <LinkButton href={`/crm-pipeline/${record.id}/edit`}>Edit pipeline details</LinkButton> : null}
          </div>
        </div>
        <StepBar step={business?.step ?? 0} opportunityId={place === "not_a_fit" || review ? null : (record?.id ?? null)} />
        <CloseMeter step={business?.step ?? 0} />
      </header>

      <Section id="next" title="Next step">
        {review && lead ? <ReviewPanel leadId={lead.id} reason={review.reason} /> : null}
        <Card className="flex flex-col gap-4 border-[color-mix(in_srgb,var(--mark)_45%,transparent)]!">
          <p className="max-w-[70ch] text-[17px] leading-snug text-[var(--text)]">{step.line}</p>
          <div className="flex flex-wrap items-start gap-2">
            {step.button?.kind === "link" ? <LinkButton href={step.button.href} variant="primary">{step.button.label}</LinkButton> : null}
            {step.button?.kind === "restore" && record ? <RequalifyButton opportunityId={record.id} automatic={status?.automatic ?? false} /> : null}
            {step.button?.kind === "proposal" && record ? <GenerateProposalButton opportunityId={record.id} label="Create proposal" /> : null}
            {open ? (
              <>
                <LinkButton href={scripted ? "#script" : `${path}?reply=call#reply`}>Call</LinkButton>
                <LinkButton href={`${path}?reply=text#reply`}>Text</LinkButton>
                <LinkButton href={`${path}?reply=email#reply`}>Email</LinkButton>
                {upcoming ? null : lead && email ? <BookForThem leadId={lead.id} email={email} /> : <LinkButton href={`/meetings/new?org_id=${id}`}>Book the call for them</LinkButton>}
              </>
            ) : null}
          </div>
          {upcoming ? <Quiet>Their next call: <LocalTime value={upcoming.scheduled_at} /></Quiet> : null}
          {record?.next_action ? <p className="text-[14px] text-[var(--text)]">Your reminder: {record.next_action}{record.next_action_date ? `, ${formatDate(record.next_action_date)}` : ""}</p> : null}
          {canDisqualify ? <DisqualifyButton target={{ orgId: id }} asLink /> : null}
        </Card>
      </Section>

      {scripted ? (
        <Section id="script" title="Call script">
          <Card>
            <Suspense fallback={<Quiet>Getting their script ready.</Quiet>}>
              <ScriptSection orgId={id} leadId={lead && email ? lead.id : null} upcoming={upcoming?.scheduled_at ?? null} />
            </Suspense>
          </Card>
        </Section>
      ) : null}

      <Section id="follow-up" title="Follow-up plan for this lead" actions={<LinkButton href="/marketing/follow-ups">All plans</LinkButton>}>
        <Card className="flex flex-col gap-6">
          {place === "started" ? (
            <p className="text-[14.5px] text-[var(--text)]">No automatic contact. They left the form before the agreement to hear from us, so COMPASS sends them nothing by itself. Use the Call, Text and Email buttons above.{business?.started_at ? <> They started it <LocalTime value={business.started_at} />.</> : null}</p>
          ) : !lead ? (
            <Quiet>They didn&apos;t come in through a form, so no plan runs for them. Call, text or email them yourself with the buttons above.</Quiet>
          ) : !business?.consent_at ? (
            <p className="text-[14.5px] text-[var(--text)]">No automatic contact. They came in without ticking the agreement to hear from us, so COMPASS sends them nothing by itself. Use the Call, Text and Email buttons above.</p>
          ) : plans.some((p) => p.enrollment) ? (
            plans.map((p) => <LeadPlan key={p.plan.id} p={p} />)
          ) : !open || (business?.step ?? 0) >= 5 ? (
            <Quiet>No plan is running for them.</Quiet>
          ) : (
            <>
              <p className="text-[14.5px] text-[var(--text)]">{plans[0]?.plan.on_at ? "They aren't on a plan. A plan is for leads who haven't replied or booked yet." : `"${plans[0]?.plan.name}" is paused, so nothing goes out. Once you turn it on, these are the steps.`}</p>
              <ol className="flex flex-col divide-y divide-[var(--hairline)]">
                {firstSteps.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-[14.5px]">
                    <span className="min-w-0 flex-1 basis-64 text-[var(--text)]"><span className="font-semibold">Day {s.day}, {KIND_LABELS[s.kind].toLowerCase()}.</span> {s.brief}</span>
                    <Badge>{plans[0]?.plan.on_at ? "Not for them" : "Plan is off"}</Badge>
                  </li>
                ))}
              </ol>
            </>
          )}
        </Card>
      </Section>

      <Section id="conversation" title="Conversation" actions={<LinkButton href={`/conversations?view=all&open=${id}`}>Open in Conversations</LinkButton>}>
        <Card>
          <ThreadView db={supabase} thread={readKey(id)!} them={contactName ?? org.name} page={pageNumber(words.older)} path={path} params={{ events: words.events }} pageWord="older" hash="#conversation" start={start} />
        </Card>
      </Section>

      <Section id="timeline" title="What has happened">
        <Card>
          <Timeline paged={events} calls={shownCalls} them={contactName ?? org.name} path={path} params={{ older: words.older }} />
        </Card>
      </Section>

      <Section id="about" title="About this business">
        <Card>
          <Facts
            items={[
              ["Contact", contactName],
              ["Role", role ?? "Not asked"],
              ["Phone", phone ? <a key="p" href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="text-link">{formatPhone(phone)}</a> : "Not given"],
              ["Email", email ? <a key="e" href={`mailto:${email}`} className="text-link break-all">{email}</a> : "Not given"],
              ["Website", website ? <Website key="w" value={website} /> : "Not given"],
              ["Business type", kind ?? (lead?.role === "none" ? "No business" : "Not asked")],
              ["Team size", team ?? (lead?.role === "none" ? "No business" : "Not asked")],
              ["Where they came from", business?.from_list ? `${business.source ?? "Outreach"}. ${business.from_list}.` : business?.source],
              ["Kind of record", ORG_TYPE_LABELS[org.type]],
              ["Looked after by", overview.ownerName],
              ["Referred by", overview.referredByName],
              ["Address", org.primary_address],
              ["Locations", formatNumber(org.location_count)],
              ["Employees", formatNumber(org.employee_count_estimate)],
              ["Yearly revenue", revenueRange(org.notes) ?? formatCurrency(org.annual_revenue_estimate)],
              ["Expected value", formatCurrency(record?.expected_value ?? null)],
              ["Client health", overview.healthStatus ? HEALTH_LABELS[overview.healthStatus] : "Not scored yet"],
              ["Added", formatDate(org.created_at)],
            ]}
          />
        </Card>
        {source ? <LeadSourceCard lead={source} find={findName} /> : null}
        {lead ? <RepeatForms lead={lead} /> : null}
        <ContactsPanel orgId={id} contacts={contacts} canEdit />
        <details open={logins.length > 0}>
          <summary className="focus-ring flex min-h-11 cursor-pointer items-center rounded-[8px] text-[14px] font-semibold text-[var(--text)]">Client logins ({logins.length})</summary>
          <div className="pt-3"><LoginsPanel orgId={id} logins={logins} /></div>
        </details>
      </Section>

      <Section id="assessment" title="Assessment" actions={open ? <LinkButton href={`/business-assessments/new?org_id=${id}`}>Start a full assessment</LinkButton> : null}>
        {free ? <CallPrepCard supabase={supabase} assessmentId={free.id} /> : null}
        {full.length ? <AssessmentListTable rows={full} showOrgColumn={false} /> : null}
        {!free && !full.length ? <Quiet>Their score, weakest areas and answers will appear here once they finish the free assessment.</Quiet> : null}
      </Section>

      <Section id="calls" title="Calls" actions={open ? <LinkButton href={`/meetings/new?org_id=${id}`}>Schedule a call</LinkButton> : null}>
        {calls.map((c) => (
          <Card key={c.id} className="flex flex-col gap-2">
            <p className="text-[13px] text-[var(--muted)]"><LocalTime value={c.started_at} /></p>
            <CallDetails call={c} />
          </Card>
        ))}
        {meetings.length ? <MeetingListTable rows={meetings} showOrgColumn={false} /> : null}
        {!calls.length && !meetings.length ? <Quiet>Booked calls, phone calls and their recordings will appear here.</Quiet> : null}
      </Section>

      <Section id="proposal" title="Proposal" actions={canPropose && step.button?.kind !== "proposal" ? <GenerateProposalButton opportunityId={record.id} label="Create proposal" variant="secondary" /> : null}>
        {proposals.length ? <ProposalListTable rows={proposals} /> : <Quiet>Their proposal will appear here. It can be written once they finish an assessment.</Quiet>}
      </Section>

      <Section id="payments" title="Payments" actions={owner ? <LinkButton href="/finance/clients">Open Finance</LinkButton> : null}>
        <Card className="flex flex-col gap-2">
          <h3 className="text-[15px] font-semibold text-[var(--text)]">Build payment schedule</h3>
          {schedule.length ? <PaymentSchedule payments={schedule} staff /> : <Quiet>Their payments will appear here once they accept a proposal.</Quiet>}
        </Card>
        {owner ? (
          <Card className="flex flex-col gap-2">
            <h3 className="text-[15px] font-semibold text-[var(--text)]">Payments received{money?.length ? `: ${formatMoney(total)}` : ""}</h3>
            {money === null ? (
              <Quiet>These couldn&apos;t be loaded. Reload the page.</Quiet>
            ) : money.length ? (
              <ul className="flex max-h-[420px] flex-col divide-y divide-[var(--hairline)] overflow-y-auto">
                {money.map((m) => (
                  <li key={m.id} className="grid grid-cols-3 items-center gap-3 py-2.5 text-[14px]">
                    <span className="text-[var(--text)]">{formatDate(m.day)}</span>
                    <span className="text-[var(--muted)]">{m.amount < 0 ? "Refund or dispute, " : ""}{m.how}</span>
                    <span className={m.amount < 0 ? "text-right tabular-nums text-[var(--red)]" : "text-right tabular-nums text-[var(--text)]"}>{formatMoney(m.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <Quiet>None yet.</Quiet>
            )}
          </Card>
        ) : null}
      </Section>

      <Section
        id="build"
        title="Build"
        actions={
          open ? (
            <>
              <LinkButton href={`/projects/new?org_id=${id}`}>New project</LinkButton>
              <LinkButton href={`/tasks/new?org_id=${id}`}>New task</LinkButton>
            </>
          ) : null
        }
      >
        {packages.length ? <BuildPackageListTable rows={packages} showOrgColumn={false} /> : null}
        {open && unpackaged.length ? (
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[14px] text-[var(--text)]">Full assessment finished {formatDate(unpackaged[0].completed_at)}, with no build package yet.</p>
            <CreateBuildPackageButton assessmentId={unpackaged[0].id} label="Create build package" variant="secondary" />
          </Card>
        ) : null}
        {projects.length ? <ProjectListTable rows={projects} showOrgColumn={false} /> : null}
        {tasks.length ? <TaskListTable rows={tasks} showOrgColumn={false} /> : null}
        {!packages.length && !projects.length && !tasks.length ? <Quiet>Their build, projects and tasks will appear here once they sign.</Quiet> : null}
      </Section>

      <Section
        id="support"
        title="Support"
        actions={
          open ? (
            <>
              {!subscriptions.length ? <LinkButton href={`/subscriptions/new?org_id=${id}`}>New subscription</LinkButton> : null}
              <LinkButton href={`/support-tickets/new?org_id=${id}`}>New ticket</LinkButton>
            </>
          ) : null
        }
      >
        <BusinessSubscriptions stripeSubs={stripeSubs} subscriptions={subscriptions} />
        {tickets.length ? <TicketListTable rows={tickets} showOrgColumn={false} /> : null}
        {!stripeSubs.length && !subscriptions.length ? <Quiet>Their subscription will appear here once it starts.</Quiet> : null}
        {!tickets.length ? <Quiet>No support tickets.</Quiet> : null}
      </Section>

      <Section id="notes" title="Notes" actions={<LinkButton href={`${path}?reply=note#reply`}>Add a note</LinkButton>}>
        <Card className="flex flex-col gap-5">
          {([["About the business", org.notes], ["What hurts", record?.pain_points], ["What they want", record?.business_goals], ["Pipeline notes", record?.notes]] as const).filter(([, text]) => text).map(([label, text]) => (
            <div key={label}>
              <h3 className="section-label">{label}</h3>
              <p className="mt-1 max-w-[90ch] whitespace-pre-wrap break-words text-[14px] text-[var(--text)]">{text}</p>
            </div>
          ))}
          {SHEET_FIELDS.some((f) => sheet.sheet[f.key]) ? (
            <div>
              <h3 className="section-label">Written down during the call, <LocalTime value={sheet.savedAt} /></h3>
              {SHEET_FIELDS.filter((f) => sheet.sheet[f.key]).map((f) => <p key={f.key} className="mt-1 max-w-[90ch] whitespace-pre-wrap break-words text-[14px] text-[var(--text)]">{f.label}: {sheet.sheet[f.key]}</p>)}
            </div>
          ) : null}
          {[...notes.map((n) => ({ id: n.id, at: n.occurred_at, label: "Note", text: n.body })), ...calls.flatMap((c) => (c.breakdown || c.notes ? [{ id: c.id, at: c.started_at, label: "Phone call", text: [c.breakdown, c.notes].filter(Boolean).join("\n\n") }] : []))].sort((a, b) => b.at.localeCompare(a.at)).map((n) => (
            <div key={n.id}>
              <h3 className="section-label">{n.label}, <LocalTime value={n.at} /></h3>
              <p className="mt-1 max-w-[90ch] whitespace-pre-wrap break-words text-[14px] text-[var(--text)]">{n.text}</p>
            </div>
          ))}
          {!org.notes && !record?.pain_points && !record?.business_goals && !record?.notes && !sheet.savedAt && !notes.length && !calls.some((c) => c.breakdown || c.notes) ? <Quiet>Your notes and what was said on calls will appear here.</Quiet> : null}
        </Card>
      </Section>

      <div>
        {record && recordPreview ? (
          <DangerZone
            itemLabel="only the pipeline record"
            confirmMessage={[`Take ${org.name} out of the pipeline? Its stage and stage history are deleted. The business itself stays.`, ...(recordPreview.linkedItems.length ? ["These stay on the business:", ...recordPreview.linkedItems.map((i) => `• ${i.count} ${i.label}`)] : [])].join("\n")}
            deleteUrl={`/api/opportunities/${record.id}`}
            redirectUrl="/crm-pipeline"
          />
        ) : null}
        <DangerZone itemLabel="this business" confirmMessage={deleteMessage} deleteUrl={`/api/organizations/${id}`} redirectUrl="/clients" />
      </div>
    </>
  );
}
