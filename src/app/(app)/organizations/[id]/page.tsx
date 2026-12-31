import Link from "next/link";
import { notFound } from "next/navigation";
import { getAutomationSettings } from "@/modules/automation/settings";
import { CommunicationTimeline } from "@/modules/automation/CommunicationTimeline";
import { getLeadSource, listTimeline } from "@/modules/automation/data";
import { isUuid } from "@/modules/automation/leads";
import { LeadSourceCard } from "@/modules/automation/LeadSourceCard";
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
import { nextAction, revenueRange } from "@/modules/marketingOps/leadStatus";
import { CallPrepCard, RepeatForms } from "@/modules/marketingOps/ui/CallPrepCard";
import { Website } from "@/modules/marketingOps/ui/Website";
import { listMeetings } from "@/modules/meetings/data";
import { MeetingListTable } from "@/modules/meetings/MeetingListTable";
import { DisqualifyButton } from "@/modules/opportunities/DisqualifyButton";
import { getOpportunityDeletePreview, listRecordsOf, listStageHistory, listStatusReasons } from "@/modules/opportunities/data";
import { STAGE_LABELS, STAGE_TONE } from "@/modules/opportunities/labels";
import { isDisqualified } from "@/modules/opportunities/moves";
import { RequalifyButton } from "@/modules/opportunities/RequalifyButton";
import { ReviewPanel } from "@/modules/opportunities/ReviewPanel";
import { mainRecord } from "@/modules/opportunities/status";
import { StatusNote } from "@/modules/opportunities/StatusNote";
import { ContactsPanel } from "@/modules/organizations/ContactsPanel";
import { getOrganizationOverview, getOrganizationDeletePreview, listContacts } from "@/modules/organizations/data";
import { HEALTH_LABELS, ORG_TYPE_LABELS } from "@/modules/organizations/labels";
import { nextStep } from "@/modules/organizations/nextStep";
import { OrganizationTabs } from "@/modules/organizations/OrganizationTabs";
import type { SectionId } from "@/modules/organizations/tabs";
import { listProjects } from "@/modules/projects/data";
import { ProjectListTable } from "@/modules/projects/ProjectListTable";
import { getDealProposalState, listProposals } from "@/modules/proposals/data";
import { GenerateProposalButton } from "@/modules/proposals/GenerateProposalButton";
import { PaymentSchedule } from "@/modules/proposals/PaymentSchedule";
import { ProposalListTable } from "@/modules/proposals/ProposalListTable";
import { listPayments } from "@/modules/proposals/schedule";
import { getAssistantSettings } from "@/modules/assistant/settings";
import { listThreads } from "@/modules/assistant/staff";
import { Thread } from "@/modules/assistant/ui/Thread";
import { businessTypeLabel, roleLabel, teamSizeLabel } from "@/modules/qualify/rules";
import { listStripeSubscriptionsForOrg } from "@/modules/stripe/data";
import { BusinessSubscriptions } from "@/modules/subscriptions/BusinessSubscriptions";
import { listSubscriptionsForOrg } from "@/modules/subscriptions/data";
import { listTickets } from "@/modules/support/data";
import { TicketListTable } from "@/modules/support/TicketListTable";
import { listTasks } from "@/modules/tasks/data";
import { TaskListTable } from "@/modules/tasks/TaskListTable";
import { formatCurrency, formatDate, formatMoney, formatNumber } from "@/shared/format";
import { getViewer, requireStaffPage } from "@/shared/session";
import { createAdminClient } from "@/shared/supabase/admin";
import { createClient } from "@/shared/supabase/server";
import { Badge } from "@/shared/ui/Badge";
import { buttonClassName } from "@/shared/ui/buttonStyles";
import { Card } from "@/shared/ui/Card";
import { DangerZone } from "@/shared/ui/DangerZone";
import { LinkButton } from "@/shared/ui/LinkButton";
import { LocalTime } from "@/shared/ui/LocalTime";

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

/** The one page for a business: who they are, what to do next, and everything on file. */
export default async function BusinessPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage();
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const supabase = await createClient();
  const overview = await getOrganizationOverview(supabase, id);
  if (!overview) notFound();
  const { org } = overview;
  const owner = (await getViewer()).profile?.role === "verus_admin";

  const [records, contacts, logins, source, newestLead, assessments, meetings, proposals, schedule, packages, projects, tasks, tickets, subscriptions, stripeSubs, timeline, settings, orgPreview, money] = await Promise.all([
    listRecordsOf(supabase, id),
    listContacts(supabase, id),
    listLogins(createAdminClient(), id),
    getLeadSource(supabase, { orgId: id }),
    supabase.from("leads").select("id").eq("org_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    listAssessments(supabase, { orgId: id }),
    listMeetings(supabase, { orgId: id }),
    listProposals(supabase, { orgId: id }),
    listPayments(supabase, { orgId: id }),
    listBuildPackages(supabase, { orgId: id }),
    listProjects(supabase, { orgId: id }),
    listTasks(supabase, { orgId: id }),
    listTickets(supabase, { orgId: id }),
    listSubscriptionsForOrg(supabase, id),
    listStripeSubscriptionsForOrg(supabase, id),
    listTimeline(supabase, id),
    getAutomationSettings(supabase),
    getOrganizationDeletePreview(createAdminClient(), id),
    owner ? received(id) : null,
  ]);
  if (newestLead.error) throw newestLead.error;

  const [threads, assistantName] = await Promise.all([listThreads(supabase, id).catch(() => null), getAssistantSettings(createAdminClient()).then((s) => s.name, () => "Assistant")]);
  const record = mainRecord(records);
  const [lead, proposalState, history, recordPreview] = await Promise.all([
    newestLead.data ? getLead(supabase, newestLead.data.id as string) : null,
    record ? getDealProposalState(supabase, record.id) : null,
    Promise.all(records.map((r) => listStageHistory(supabase, r.id))).then((all) => all.flat().sort((a, b) => b.changed_at.localeCompare(a.changed_at))),
    record ? getOpportunityDeletePreview(supabase, record.id) : null,
  ]);

  const review = lead?.reviewReason ? { reason: lead.reviewReason, at: lead.createdAt } : null;
  const status = record ? ((await listStatusReasons(supabase, [record], new Map(review ? [[record.id, review]] : []))).get(record.id) ?? null) : null;
  const disqualified = record ? isDisqualified(record) : false;
  const lost = record?.stage === "lost";
  /** Nothing new is started for a business that is Lost, Disqualified or not reviewed yet. */
  const open = !lost && !review;
  const contact = contacts.find((c) => c.is_primary) ?? contacts[0] ?? null;
  const phone = lead?.phone ?? contact?.phone ?? org.phone;
  const email = lead?.email ?? contact?.email ?? null;
  const website = lead?.website ?? org.website;
  const call = lead?.bookings.find((b) => b.status === "booked") ?? null;
  const step = nextStep({
    orgId: id, stage: record?.stage ?? null, opportunityId: record?.id ?? null, disqualified, automatic: status?.automatic ?? false, needsReview: Boolean(review), activeClient: org.type === "active_client",
    phone, email, meetingId: call?.meetingId ?? meetings.find((m) => m.meeting_type === "discovery_call" && !m.cancelled_at)?.id ?? null, proposal: proposalState?.latest ?? null, assessmentReady: proposalState?.ready ?? false, packageId: packages[0]?.id ?? null,
  });
  const automatic = lead ? nextAction(lead, settings, new Date().getTime()) : null;
  const canDisqualify = open && record?.stage !== "client" && org.type === "prospect" && !org.is_demo;
  const canPropose = open && record && proposalState?.ready && (!proposalState.latest || proposalState.latest.status === "declined");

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
            <Link href="/organizations" className="back-link">
              ← Organizations
            </Link>
            <h1 className="page-title break-words">{org.name}</h1>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {record ? <Badge tone={STAGE_TONE[record.stage]}>{STAGE_LABELS[record.stage]}</Badge> : <Badge tone={org.type === "active_client" ? "green" : "neutral"}>{org.type === "active_client" ? "Client" : ORG_TYPE_LABELS[org.type]}</Badge>}
              {status && (!record || status.label !== STAGE_LABELS[record.stage]) ? <Badge tone={status.tone}>{status.label}</Badge> : null}
              {org.status === "inactive" ? <Badge>Inactive</Badge> : null}
              {org.is_demo ? <Badge tone="yellow">Demo</Badge> : null}
            </div>
            {status ? <div className="mt-2"><StatusNote status={status} /></div> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <LinkButton href={`/organizations/${id}/edit`}>Edit business</LinkButton>
            {record ? <LinkButton href={`/crm-pipeline/${record.id}/edit`}>Change stage or details</LinkButton> : null}
          </div>
        </div>
        <Card>
          <Facts
            wide
            items={[
              ["Source", lead?.source ?? record?.source ?? org.source],
              ["Role", roleLabel(lead?.role ?? org.business_role) ?? "Not asked"],
              ["Team size", teamSizeLabel(lead?.teamSize ?? org.team_size) ?? (lead?.role === "none" ? "No business" : "Not asked")],
              ["Business type", (lead ? businessTypeLabel(lead.businessType, lead.businessTypeOther) : null) ?? org.industry ?? (lead?.role === "none" ? "No business" : "Not asked")],
              ["Website", website ? <Website key="w" value={website} /> : "Not given"],
              ["Phone", phone ? <a key="p" href={`tel:${phone.replace(/[^\d+]/g, "")}`} className="text-link">{phone}</a> : "Not given"],
              ["Email", email ? <a key="e" href={`mailto:${email}`} className="text-link break-all">{email}</a> : "Not given"],
              ["Contact", lead?.name ?? contact?.full_name],
            ]}
          />
        </Card>
        <OrganizationTabs />
      </header>

      <Section id="next" title="What to do next">
        {review && lead ? <ReviewPanel leadId={lead.id} reason={review.reason} /> : null}
        <Card className="flex flex-col gap-4 border-[color-mix(in_srgb,var(--mark)_45%,transparent)]!">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="max-w-[60ch] text-[17px] leading-snug text-[var(--text)]">{step.line}</p>
            <div className="flex flex-wrap items-start gap-2">
              {step.button.kind === "link" ? (
                step.button.href.startsWith("/") ? <LinkButton href={step.button.href} variant="primary">{step.button.label}</LinkButton> : <a href={step.button.href} className={buttonClassName({ variant: "primary" })}>{step.button.label}</a>
              ) : null}
              {step.button.kind === "restore" && record ? <RequalifyButton opportunityId={record.id} automatic={status?.automatic ?? false} /> : null}
              {step.button.kind === "proposal" && record ? <GenerateProposalButton opportunityId={record.id} label="Create proposal" /> : null}
              {canDisqualify ? <DisqualifyButton target={{ orgId: id }} /> : null}
            </div>
          </div>
          {record?.next_action ? <p className="text-[14px] text-[var(--text)]">Your reminder: {record.next_action}{record.next_action_date ? `, ${formatDate(record.next_action_date)}` : ""}</p> : null}
          {automatic && open ? <Quiet>COMPASS does next on its own: {automatic.label}{automatic.at ? <>, <LocalTime value={automatic.at} /></> : null}</Quiet> : null}
        </Card>
      </Section>

      <Section id="contacts" title="Contact people">
        <ContactsPanel orgId={id} contacts={contacts} canEdit />
        <details open={logins.length > 0}>
          <summary className="focus-ring min-h-11 cursor-pointer rounded-[8px] py-2.5 text-[14px] font-semibold text-[var(--text)]">Client logins ({logins.length})</summary>
          <div className="pt-3"><LoginsPanel orgId={id} logins={logins} /></div>
        </details>
      </Section>

      <Section id="assessment" title="Free assessment">
        {free ? <CallPrepCard supabase={supabase} assessmentId={free.id} /> : <Quiet>Not finished.</Quiet>}
      </Section>

      <Section id="full-assessment" title="Full Business Assessment" actions={open ? <LinkButton href={`/business-assessments/new?org_id=${id}`}>Start an assessment</LinkButton> : null}>
        {full.length ? <AssessmentListTable rows={full} showOrgColumn={false} /> : <Quiet>None yet.</Quiet>}
      </Section>

      <Section id="calls" title="Calls and meetings" actions={open ? <LinkButton href={`/meetings/new?org_id=${id}`}>Schedule a meeting</LinkButton> : null}>
        {call ? <p className="text-[14px] text-[var(--text)]">Booked call: <LocalTime value={call.startsAt} />{call.missedAt ? " (no-show)" : call.heldAt ? " (held)" : ""}</p> : null}
        {meetings.length ? <MeetingListTable rows={meetings} showOrgColumn={false} /> : <Quiet>None yet.</Quiet>}
      </Section>

      <Section id="conversations" title="Conversations">
        {threads === null ? <Quiet>These couldn&apos;t be loaded. Reload the page.</Quiet> : null}
        {threads?.map((t) => (
          <Card key={t.conversation.id}>
            <Thread thread={t} assistant={assistantName} />
          </Card>
        ))}
        {threads?.length === 0 ? <Quiet>None yet.</Quiet> : null}
      </Section>

      <Section id="proposals" title="Proposals" actions={canPropose && step.button.kind !== "proposal" ? <GenerateProposalButton opportunityId={record.id} label="Create proposal" variant="secondary" /> : null}>
        {proposals.length ? <ProposalListTable rows={proposals} /> : <Quiet>None yet.{open && record && !proposalState?.ready ? " One can be written once they finish an assessment." : ""}</Quiet>}
      </Section>

      <Section id="payments" title="Payment schedule and payments" actions={owner ? <LinkButton href="/finance/clients">Open Finance</LinkButton> : null}>
        <Card className="flex flex-col gap-2">
          <h3 className="text-[15px] font-semibold text-[var(--text)]">Build payment schedule</h3>
          {schedule.length ? <PaymentSchedule payments={schedule} staff /> : <Quiet>No schedule. It is made when they accept a proposal.</Quiet>}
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
        title="Build and projects"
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
        {!packages.length && !projects.length && !tasks.length ? <Quiet>No build, projects or tasks yet.</Quiet> : null}
      </Section>

      <Section
        id="support"
        title="Support and subscription"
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
        {!stripeSubs.length && !subscriptions.length ? <Quiet>No subscription.</Quiet> : null}
        {!tickets.length ? <Quiet>No support tickets.</Quiet> : null}
      </Section>

      <Section id="history" title="Notes and full history">
        <Card className="flex flex-col gap-5">
          {([["Notes", org.notes], ["Pain points", record?.pain_points], ["Business goals", record?.business_goals], ["Pipeline notes", record?.notes]] as const).filter(([label, text]) => text || label === "Notes").map(([label, text]) => (
            <div key={label}>
              <h3 className="section-label">{label}</h3>
              <p className="mt-1 max-w-[90ch] whitespace-pre-wrap break-words text-[14px] text-[var(--text)]">{text || "No notes yet."}</p>
            </div>
          ))}
        </Card>
        <Card>
          <Facts
            items={[
              ["Type", ORG_TYPE_LABELS[org.type]],
              ["Looked after by", overview.ownerName],
              ["Referred by", overview.referredByName],
              ["Address", org.primary_address],
              ["Locations", formatNumber(org.location_count)],
              ["Employees", formatNumber(org.employee_count_estimate)],
              ["Yearly revenue", revenueRange(org.notes) ?? formatCurrency(org.annual_revenue_estimate)],
              ["Expected value", formatCurrency(record?.expected_value ?? null)],
              ["Probability", record && record.probability !== null ? `${record.probability}%` : null],
              ["Client health", overview.healthStatus ? HEALTH_LABELS[overview.healthStatus] : "Not scored yet"],
              ["Added", formatDate(org.created_at)],
              ["Last changed", formatDate(org.updated_at)],
            ]}
          />
        </Card>
        {source ? <LeadSourceCard lead={source} /> : null}
        {lead ? <RepeatForms lead={lead} /> : null}
        <Card className="flex flex-col gap-2">
          <h3 className="section-label">Stage history</h3>
          {history.length ? (
            <ul className="flex flex-col divide-y divide-[var(--hairline)]">
              {history.map((h) => (
                <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2">
                      {h.from_stage ? <Badge tone={STAGE_TONE[h.from_stage]}>{STAGE_LABELS[h.from_stage]}</Badge> : <Badge>Added</Badge>}
                      <span className="text-[var(--muted)]">→</span>
                      <Badge tone={STAGE_TONE[h.to_stage]}>{STAGE_LABELS[h.to_stage]}</Badge>
                    </span>
                    {h.reason ? <span className="mt-1 block text-[13px] text-[var(--muted)]">{h.reason}</span> : null}
                  </span>
                  <span className="text-right text-[14px] text-[var(--text)]">
                    <LocalTime value={h.changed_at} />
                    <span className="block text-[13px] text-[var(--muted)]">{h.changedByName ?? (h.automatic === false ? "By hand" : "Automatic")}</span>
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Quiet>No stage changes yet.</Quiet>
          )}
        </Card>
        <CommunicationTimeline entries={timeline} />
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
        <DangerZone itemLabel="this business" confirmMessage={deleteMessage} deleteUrl={`/api/organizations/${id}`} redirectUrl="/organizations" />
      </div>
    </>
  );
}
