-- Stage 70: the seven-step path, one thread per business, calls through
-- Twilio, follow-up plans, payment types. Additive only.

-- ---------- the path ----------
-- 1 New lead, 2 Assessment done, 3 Call booked, 4 Proposal sent, 5 Deposit paid,
-- 6 In build, 7 Active client. The stages and their history stay as they are: the
-- step sits beside them, and keeps its place while a business is Lost or in Nurture.
create or replace function public.fn_stage_step(p_stage text) returns smallint language sql immutable set search_path = public as $$
  select (case p_stage when 'assessment_finished' then 2 when 'call_booked' then 3 when 'call_held' then 3 when 'proposal_sent' then 4 when 'client' then 4 else 1 end)::smallint
$$;

alter table public.opportunities
  add column if not exists path_step smallint not null default 1 check (path_step between 1 and 7),
  add column if not exists path_at timestamptz not null default now(),
  -- The last time a person chose the step: nothing that happened before it moves the business again.
  add column if not exists path_by_hand_at timestamptz;
alter table public.opportunity_stage_history
  add column if not exists from_step smallint,
  add column if not exists to_step smallint;

-- A stage change carries the step with it, never backwards. Code that chooses a step says so itself.
create or replace function public.fn_keep_path_step() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.path_step := greatest(new.path_step, public.fn_stage_step(new.stage));
  elsif new.path_step is distinct from old.path_step then
    new.path_at := now();
  elsif new.stage is distinct from old.stage and new.stage not in ('lost', 'nurture') then
    new.path_step := greatest(old.path_step, public.fn_stage_step(new.stage));
    if new.path_step <> old.path_step then new.path_at := now(); end if;
  end if;
  return new;
end $$;

-- What exists today: the furthest stage each one ever reached, from its own history.
update public.opportunities o set
  path_step = greatest(
    public.fn_stage_step(o.stage),
    (select coalesce(max(greatest(public.fn_stage_step(h.to_stage), public.fn_stage_step(coalesce(h.from_stage, 'lead')))), 1) from public.opportunity_stage_history h where h.opportunity_id = o.id)),
  path_at = o.stage_changed_at;

drop trigger if exists trg_keep_path_step on public.opportunities;
create trigger trg_keep_path_step before insert or update on public.opportunities for each row execute function public.fn_keep_path_step();
-- Every line of the history says which step it left and which it reached, whoever wrote it.
create or replace function public.fn_history_steps() returns trigger language plpgsql set search_path = public as $$
begin
  if new.to_step is null then select path_step into new.to_step from opportunities where id = new.opportunity_id; end if;
  if new.from_step is null and new.from_stage is not null then
    new.from_step := coalesce((select h.to_step from opportunity_stage_history h where h.opportunity_id = new.opportunity_id order by h.changed_at desc, h.id limit 1), public.fn_stage_step(new.from_stage));
  end if;
  return new;
end $$;
drop trigger if exists trg_history_steps on public.opportunity_stage_history;
create trigger trg_history_steps before insert on public.opportunity_stage_history for each row execute function public.fn_history_steps();
create index if not exists idx_opportunities_org on public.opportunities (org_id, created_at desc);

-- Money in, a build under way, a build finished: read from the records themselves. Safe to run at any time.
create or replace function public.fn_path_reconcile() returns integer language plpgsql set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in
    with facts as (
      select o.id, o.stage, o.path_step, o.path_by_hand_at, v.step, v.at, v.why
      from opportunities o
      join organizations g on g.id = o.org_id and not g.is_demo
      cross join lateral (
        select 4 as step, min(p.sent_at) as at, 'the proposal was sent' as why from proposals p where p.opportunity_id = o.id and p.status in ('sent', 'accepted')
        union all
        select 5, min(coalesce(c.marked_at, c.paid_on::timestamptz)), 'their first payment came in' from client_payments c where c.org_id = o.org_id and c.paid_on is not null
        union all
        select 5, min(s.occurred_at), 'their first payment came in through Stripe' from stripe_payments s where s.org_id = o.org_id and s.kind = 'payment' and s.amount > 0 and s.occurred_at >= o.created_at
        union all
        select 6, min(least(b.updated_at, b.start_date::timestamptz)), 'their build started' from build_packages b where b.org_id = o.org_id and b.status = 'in_progress'
        union all
        select 7, min(least(b.updated_at, b.handover_date::timestamptz)), 'their build is finished' from build_packages b where b.org_id = o.org_id and b.status = 'complete'
          and not exists (select 1 from build_packages x where x.org_id = o.org_id and x.status in ('proposed', 'sold', 'in_progress'))
      ) v
      where o.stage not in ('lost', 'nurture') and v.at is not null and v.step > o.path_step and (o.path_by_hand_at is null or v.at > o.path_by_hand_at)
    )
    select distinct on (f.id) f.*, o.org_id from facts f join opportunities o on o.id = f.id order by f.id, f.step desc
  loop
    update opportunities set path_step = r.step, stage = case when r.step >= 5 then 'client' when r.step = 4 and public.fn_stage_step(stage) < 4 then 'proposal_sent' else stage end,
      stage_changed_at = case when r.step >= 5 and stage <> 'client' then now() else stage_changed_at end
      where id = r.id and path_step = r.path_step;
    if found then
      insert into opportunity_stage_history (opportunity_id, from_stage, to_stage, reason, automatic, from_step, to_step)
        select r.id, r.stage, o.stage, r.why, true, r.path_step, r.step from opportunities o where o.id = r.id;
      if r.step >= 5 then update organizations set type = 'active_client', status = 'active' where id = r.org_id and type = 'prospect'; end if;
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

-- ---------- payment type, what a proposal's reader did ----------
alter table public.organizations add column if not exists payment_type text check (payment_type in ('monthly', 'one_time', 'plan'));
create table if not exists public.proposal_views (
  id uuid primary key default gen_random_uuid(),
  proposal_id uuid not null references public.proposals (id) on delete cascade,
  viewed_at timestamptz not null default now()
);
create index if not exists idx_proposal_views_proposal on public.proposal_views (proposal_id, viewed_at);

-- ---------- one thread per business ----------
create table if not exists public.business_threads (
  org_id uuid primary key references public.organizations (id) on delete cascade,
  taken_over_at timestamptz,
  taken_over_by uuid references public.profiles (id) on delete set null,
  -- "Nothing more to answer", pressed by staff.
  answered_at timestamptz,
  answered_by uuid references public.profiles (id) on delete set null
);

-- ---------- calls through Twilio ----------
create table if not exists public.call_settings (
  id integer primary key default 1 check (id = 1),
  -- The owner's own phone, rung first. +1 and ten digits.
  my_phone text,
  twilio_number text,
  record_on boolean not null default false,
  notice_on boolean not null default true,
  updated_at timestamptz not null default now()
);
insert into public.call_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.calls (
  id uuid primary key default gen_random_uuid(),
  org_id uuid references public.organizations (id) on delete cascade,
  lead_id uuid references public.leads (id) on delete set null,
  direction text not null check (direction in ('in', 'out')),
  phone text not null,
  status text not null default 'starting' check (status in ('starting', 'ringing', 'in_progress', 'completed', 'no_answer', 'busy', 'failed', 'cancelled')),
  error text,
  twilio_sid text unique,
  recorded boolean not null default false,
  recording_sid text unique,
  recording_seconds integer,
  -- off: not recorded. waiting: words still to come.
  words_status text not null default 'off' check (words_status in ('off', 'waiting', 'done', 'failed')),
  words_problem text,
  transcript text,
  breakdown text,
  breakdown_status text not null default 'none' check (breakdown_status in ('none', 'waiting', 'done', 'failed')),
  breakdown_problem text,
  notes text,
  started_by uuid references public.profiles (id) on delete set null,
  started_at timestamptz not null default now(),
  answered_at timestamptz,
  ended_at timestamptz,
  seconds integer
);
create index if not exists idx_calls_org on public.calls (org_id, started_at desc);
create index if not exists idx_calls_open on public.calls (started_at) where status in ('starting', 'ringing', 'in_progress') or words_status = 'waiting' or breakdown_status = 'waiting';
-- What was said, line by line, as Twilio sends it. Joined into calls.transcript when the call ends.
create table if not exists public.call_lines (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references public.calls (id) on delete cascade,
  track text not null check (track in ('inbound_track', 'outbound_track')),
  sequence integer not null,
  said_at timestamptz not null,
  body text not null,
  unique (call_id, track, sequence)
);

alter table public.leads drop constraint if exists leads_origin_check;
alter table public.leads add constraint leads_origin_check check (origin in ('contact_form', 'quick_scan', 'booking', 'webhook', 'api', 'chat', 'call'));
create index if not exists idx_leads_org on public.leads (org_id, created_at desc);
create index if not exists idx_leads_phone_key on public.leads (phone_key);

-- ---------- follow-up plans ----------
create table if not exists public.followup_plans (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  name text not null,
  description text not null,
  -- Empty: paused. Turning it on starts from now, never with a backlog.
  on_at timestamptz,
  send_mode text not null default 'ask' check (send_mode in ('ask', 'auto')),
  -- The plan this one takes over from when it has run out.
  after_plan_id uuid references public.followup_plans (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.followup_steps (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.followup_plans (id) on delete cascade,
  day integer not null check (day between 0 and 730),
  kind text not null check (kind in ('email', 'text')),
  brief text not null,
  -- 1 to 3: the email COMPASS sent on this day before Stage 70, used when the assistant isn't connected.
  template smallint check (template between 1 and 3),
  removed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_followup_steps_plan on public.followup_steps (plan_id, day);
create table if not exists public.followup_enrollments (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.followup_plans (id) on delete cascade,
  lead_id uuid not null references public.leads (id) on delete cascade,
  org_id uuid not null references public.organizations (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'paused', 'finished', 'stopped')),
  stop_reason text,
  -- replied, booked or other: what the results count.
  outcome text check (outcome in ('replied', 'booked', 'other')),
  -- The day the steps are counted from.
  starts_at timestamptz not null,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  unique (plan_id, lead_id)
);
create index if not exists idx_followup_enrollments_open on public.followup_enrollments (plan_id) where status = 'active';
create index if not exists idx_followup_enrollments_org on public.followup_enrollments (org_id);
create table if not exists public.followup_messages (
  id uuid primary key default gen_random_uuid(),
  enrollment_id uuid not null references public.followup_enrollments (id) on delete cascade,
  step_id uuid not null references public.followup_steps (id) on delete cascade,
  org_id uuid not null references public.organizations (id) on delete cascade,
  lead_id uuid not null references public.leads (id) on delete cascade,
  kind text not null check (kind in ('email', 'text')),
  state text not null check (state in ('writing', 'waiting', 'approved', 'sent', 'skipped')),
  reason text,
  subject text,
  body text,
  -- template: one of the emails COMPASS sent before Stage 70, word for word.
  written_by text not null default 'assistant' check (written_by in ('assistant', 'template')),
  due_at timestamptz not null,
  approved_by uuid references public.profiles (id) on delete set null,
  message_id uuid references public.assistant_messages (id) on delete set null,
  email_id uuid references public.automated_emails (id) on delete set null,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (enrollment_id, step_id)
);
alter table public.followup_messages add column if not exists written_by text not null default 'assistant' check (written_by in ('assistant', 'template'));
create index if not exists idx_followup_messages_message on public.followup_messages (message_id);
create index if not exists idx_followup_messages_state on public.followup_messages (state) where state in ('writing', 'waiting', 'approved');

alter table public.automation_settings
  add column if not exists followup_from_hour integer not null default 9 check (followup_from_hour between 8 and 20),
  add column if not exists followup_until_hour integer not null default 18 check (followup_until_hour between 9 and 21);

insert into public.followup_plans (key, name, description) values
  ('new_lead', 'New lead follow-up', 'For a new lead who agreed to hear from us and hasn''t booked a call.') on conflict (key) do nothing;
insert into public.followup_plans (key, name, description, after_plan_id)
  select 'drip', 'Long-term drip', 'For a lead who stayed quiet through the first plan. About one message every two weeks.', id from public.followup_plans where key = 'new_lead' on conflict (key) do nothing;
insert into public.followup_steps (plan_id, day, kind, brief, template)
  select p.id, s.day, s.kind, s.brief, s.template from public.followup_plans p join (values
    ('new_lead', 1, 'email', 'Thank them for writing. Name the one problem they told us about and invite them to book a free call with James.', 1),
    ('new_lead', 2, 'text', 'One short, friendly question about the problem they named. No link.', null),
    ('new_lead', 3, 'email', 'Point to one weak area from their answers and say in one line what fixing it would change. Invite them to book the call.', 2),
    ('new_lead', 5, 'text', 'Offer two open times for a short call with James.', null),
    ('new_lead', 7, 'email', 'Last message of this plan. Keep it short, leave the door open and include the booking link.', 3),
    ('drip', 14, 'email', 'Share one practical thing an owner can do this week about their weakest area.', null),
    ('drip', 28, 'text', 'Ask in one line whether the problem they told us about is still there.', null),
    ('drip', 42, 'email', 'Describe one kind of system or process VERUS builds that fits their type of business.', null),
    ('drip', 56, 'text', 'A short check-in. Ask if now is a better time to talk.', null),
    ('drip', 70, 'email', 'Invite them to take the free assessment again and see what has changed.', null),
    ('drip', 84, 'text', 'One line: offer a short call with James if they want a second look at their business.', null),
    ('drip', 98, 'email', 'Ask what has changed in the business since they wrote, and offer the call.', null),
    ('drip', 112, 'text', 'Last message of this plan. Say they can text back any time.', null)
  ) as s (key, day, kind, brief, template) on s.key = p.key
  where not exists (select 1 from public.followup_steps x where x.plan_id = p.id);

-- ---------- access: VERUS staff may read, only the server writes ----------
do $$
declare t text;
begin
  foreach t in array array['proposal_views', 'business_threads', 'call_settings', 'calls', 'call_lines', 'followup_plans', 'followup_steps', 'followup_enrollments', 'followup_messages'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_staff_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.fn_is_verus_staff())', t || '_staff_read', t);
  end loop;
end $$;

-- ---------- views: they run with the reader's own access ----------

-- One row per business: who they are, where they stand, and the words a search looks through.
create or replace view public.v_businesses with (security_invoker = true) as
select g.id as org_id, g.name, g.type, g.status, g.is_demo, g.payment_type, g.created_at,
  o.id as opportunity_id, o.stage, o.lost_reason, o.stage_changed_at, o.path_at,
  case when o.id is not null then case when g.type = 'active_client' and o.path_by_hand_at is null and o.stage not in ('lost', 'nurture') then greatest(o.path_step, public.fn_stage_step('client')) else o.path_step end
       when g.type = 'active_client' then 7::smallint when g.type = 'prospect' then 1::smallint end as step,
  case when l.review_reason is not null and l.reviewed_at is null then 'review'
       when o.stage = 'lost' and o.lost_reason ilike 'disqualified%' then 'not_a_fit'
       when o.stage = 'lost' then 'lost' when o.stage = 'nurture' then 'nurture'
       when o.id is null and g.status = 'inactive' then 'inactive' else 'open' end as place,
  l.id as lead_id, coalesce(l.full_name, c.full_name) as contact_name, coalesce(nullif(l.email, ''), c.email) as email, coalesce(c.phone, g.phone) as phone,
  coalesce(l.first_source, o.source, g.source) as source, l.consent_at, l.created_at as lead_at,
  coalesce(l.business_role, g.business_role) as business_role, coalesce(l.team_size, g.team_size) as team_size, l.business_type, l.business_type_other, g.industry,
  a.score, a.completed_at as assessed_at,
  lower(concat_ws(' ', g.name, l.full_name, l.email, c.full_name, c.email, c.phone, g.phone)) as search
from public.organizations g
left join lateral (select * from public.opportunities x where x.org_id = g.id order by case x.stage when 'lost' then 2 when 'nurture' then 1 else 0 end, x.created_at desc, x.id limit 1) o on true
left join lateral (select * from public.leads x where x.org_id = g.id order by x.created_at desc, x.id limit 1) l on true
left join lateral (select * from public.contacts x where x.org_id = g.id order by x.is_primary desc, x.created_at, x.id limit 1) c on true
left join lateral (select round(x.enterprise_score) as score, x.completed_at from public.assessments x where x.org_id = g.id and x.status = 'completed' order by x.completed_at desc, x.id limit 1) a on true;

-- Everything said between us and a business, each thing from the one place it is stored.
create or replace view public.v_thread_items with (security_invoker = true) as
select 'm' || m.id as id, coalesce(c.org_id::text, 'chat:' || c.id) as thread_key, c.org_id, c.id as conversation_id, m.created_at as at,
  case c.channel when 'web' then 'chat' else c.channel end as kind,
  case when m.sender = 'owner' and exists (select 1 from public.followup_messages f where f.message_id = m.id and f.written_by = 'template') then 'automatic' when m.sender = 'owner' then 'james' else m.sender end as sender,
  null::text as subject, m.body, m.status, m.error, null::uuid as call_id,
  (m.sender = 'lead' and c.status <> 'stopped') as asks, (m.sender in ('assistant', 'owner') and m.status <> 'failed') as answers
from public.assistant_messages m join public.assistant_conversations c on c.id = m.conversation_id
union all
select 'l' || g.id, g.org_id::text, g.org_id, null, g.occurred_at, g.type,
  case when g.type = 'note' then 'note' when g.direction = 'inbound' then 'lead' when g.logged_by is not null or e.kind = 'owner_email' then 'james' else 'automatic' end,
  g.subject, g.body, case when g.result ilike 'sent%' then 'sent' when g.result ilike 'failed%' or g.result ilike 'not sent%' then 'failed' end, case when g.result ilike 'failed%' or g.result ilike 'not sent%' then g.result end, null,
  g.direction = 'inbound' and g.type <> 'note', g.direction = 'outbound' and (g.logged_by is not null or e.kind = 'owner_email')
from public.communication_log g left join public.automated_emails e on e.log_id = g.id
where coalesce(e.audience, '') <> 'staff' and not exists (select 1 from public.assistant_messages m where m.email_id = e.id)
union all
select 'o' || x.id, l.org_id::text, l.org_id, null, coalesce(x.sent_at, x.created_at), 'email', 'automatic', x.subject, x.body, 'sent', null, null, false, false
from public.outreach_messages x join public.outreach_prospects p on p.id = x.prospect_id join public.leads l on l.id = p.lead_id where x.sent_at is not null
union all
select 'r' || p.id, l.org_id::text, l.org_id, null, p.replied_at, 'email', 'lead', null, 'They replied to an outreach email. The reply itself is in your inbox.', 'received', null, null, true, false
from public.outreach_prospects p join public.leads l on l.id = p.lead_id where p.replied_at is not null
union all
select 'c' || k.id, k.org_id::text, k.org_id, null, k.started_at, 'call', case k.direction when 'in' then 'lead' else 'james' end, null,
  coalesce(k.breakdown, k.notes, ''), k.status, k.error, k.id, k.direction = 'in' and k.status in ('no_answer', 'busy', 'failed', 'cancelled'), k.status = 'completed'
from public.calls k where k.org_id is not null;

-- One row per thread: its latest item and whether somebody waits for an answer.
create or replace view public.v_threads with (security_invoker = true) as
select t.thread_key, t.org_id, t.conversation_id, t.at as last_at, t.kind as last_kind, t.sender as last_sender, left(coalesce(nullif(t.subject, ''), t.body), 200) as last_body,
  coalesce(b.name, 'Website visitor') as name, b.contact_name, b.step, b.place, coalesce(b.is_demo, false) as is_demo, coalesce(b.search, 'website visitor') as search,
  coalesce(w.asked_at > greatest(w.answered_at, s.answered_at, '-infinity'::timestamptz), false) or coalesce(k.needs_you and k.last_at > coalesce(s.answered_at, '-infinity'::timestamptz), false) as needs_reply,
  coalesce(k.handling, false) and s.taken_over_at is null as assistant_on,
  coalesce(k.taken, false) or s.taken_over_at is not null as taken_over
from (select distinct on (thread_key) * from public.v_thread_items where sender <> 'note' order by thread_key, at desc, id) t
left join public.v_businesses b on b.org_id = t.org_id
left join public.business_threads s on s.org_id = t.org_id
left join (select i.thread_key, max(i.at) filter (where i.asks) as asked_at, max(i.at) filter (where i.answers) as answered_at from public.v_thread_items i group by i.thread_key) w on w.thread_key = t.thread_key
left join lateral (
  select bool_or(c.status = 'needs_you' and c.taken_over_at is null) as needs_you, bool_or(c.taken_over_at is not null) as taken, max(c.last_message_at) as last_at,
    bool_or(c.status in ('active', 'booked') and c.taken_over_at is null) as handling
  from public.assistant_conversations c where (c.org_id = t.org_id) or (t.org_id is null and c.id = t.conversation_id)) k on true;

-- What each client owes and pays. Read by the server only: part of it is the owner's alone.
create or replace view public.v_billing with (security_invoker = true) as
with today as (select (now() at time zone 'America/New_York')::date as d),
plan as (
  select org_id, count(*) as n, sum(amount) as total, count(*) filter (where paid_on is null) as open,
    min(due_date) filter (where paid_on is null) as next_due,
    (array_agg(amount order by due_date nulls last, number) filter (where paid_on is null))[1] as next_amount
  from public.client_payments group by org_id),
stripe as (
  select org_id, sum(mrr) as monthly, min(next_invoice_date at time zone 'America/New_York')::date as next_due, bool_or(status in ('past_due', 'unpaid')) as late, bool_and(status = 'trialing') as trial
  from public.stripe_subscriptions where org_id is not null and status in ('active', 'trialing', 'past_due', 'unpaid') group by org_id),
outside as (
  select c.org_id, sum(c.monthly_amount) as monthly, bool_or(exists (select 1 from public.outside_client_months m where m.outside_client_id = c.id and m.status = 'missed')) as late,
    min((select min((c.start_date + make_interval(months => i))::date) from generate_series(0, 1200) i, today where (c.start_date + make_interval(months => i))::date >= today.d
      and not exists (select 1 from public.outside_client_months m where m.outside_client_id = c.id and m.status = 'received' and date_trunc('month', m.month) = date_trunc('month', c.start_date + make_interval(months => i))))) as next_due
  from public.outside_clients c, today where c.end_date is null or c.end_date >= today.d group by c.org_id),
own as (
  select s.org_id, sum(i.monthly_price * i.quantity) as monthly, min(s.renewal_date) as next_due
  from public.subscriptions s join public.subscription_line_items i on i.subscription_id = s.id and i.end_date is null where s.status = 'active' group by s.org_id),
facts as (
  select g.id as org_id, g.name, g.is_demo, g.payment_type as chosen_type, lower(g.name) as search,
    p.n, p.total, p.open, p.next_due as plan_due, p.next_amount,
    coalesce(s.monthly, 0) + coalesce(x.monthly, 0) + case when s.org_id is null and x.org_id is null then coalesce(w.monthly, 0) else 0 end as monthly,
    (s.org_id is not null or x.org_id is not null or w.org_id is not null) as has_monthly, x.org_id is not null as outside,
    least(s.next_due, x.next_due, case when s.org_id is null and x.org_id is null then w.next_due end) as monthly_due, coalesce(s.late, false) or coalesce(x.late, false) as monthly_late, coalesce(s.trial, false) as trial
  from public.organizations g left join plan p on p.org_id = g.id left join stripe s on s.org_id = g.id left join outside x on x.org_id = g.id left join own w on w.org_id = g.id
  where g.type = 'active_client' or p.org_id is not null or s.org_id is not null or x.org_id is not null),
typed as (
  select f.*, coalesce(chosen_type, case when coalesce(open, 0) > 0 then case when n > 1 then 'plan' else 'one_time' end when has_monthly then 'monthly' when n > 1 then 'plan' when n = 1 then 'one_time' end) as kind from facts f)
select t.org_id, t.name, t.is_demo, t.search, t.chosen_type, t.kind, t.outside,
  case when t.kind = 'monthly' then case when t.has_monthly then t.monthly end when t.kind in ('plan', 'one_time') then case when coalesce(t.open, 0) > 0 then t.next_amount else t.total end end as amount,
  case when t.has_monthly then t.monthly end as monthly,
  case when t.kind = 'monthly' then t.monthly_due else least(t.plan_due, case when t.has_monthly then t.monthly_due end) end as next_due,
  case when coalesce(t.open, 0) > 0 and t.plan_due < today.d or t.monthly_late then 'overdue'
       when coalesce(t.open, 0) > 0 or t.trial then 'due' when t.has_monthly or t.n > 0 then 'paid' end as state
from typed t, today;

-- Everything that has happened with a business, each thing read from where it is stored. Server only: rows
-- marked owner_only are money received, which staff don't see.
create or replace view public.v_timeline with (security_invoker = true) as
select i.id, i.org_id, i.at, i.kind, case when i.kind <> 'call' then i.subject end as title, i.body, i.sender as who, i.call_id, null::timestamptz as about, i.status, i.error, false as owner_only
from public.v_thread_items i where i.org_id is not null
union all
select 'f' || l.id, l.org_id, l.created_at, 'form', case l.origin when 'quick_scan' then 'Started the free assessment' when 'booking' then 'Booked from the booking page' when 'chat' then 'Left their details in the website chat'
    when 'call' then 'Phoned for the first time' when 'webhook' then 'Sent in by another system' when 'api' then 'Added with an API key' else 'Filled in the form' end,
  concat_ws('. ', 'Came from ' || coalesce(l.first_source, 'an unknown source'), 'Campaign: ' || coalesce(m.name, nullif(l.utm_campaign, '')), 'Ad: ' || coalesce(a.name, nullif(l.utm_content, '')), 'Page: ' || l.conversion_page), 'lead', null, null, null, null, false
from public.leads l left join public.meta_campaigns m on m.id = l.utm_campaign left join public.meta_ads a on a.id = l.utm_content
union all
select 'g' || f.id, l.org_id, f.created_at, 'form', 'Sent another form', f.message, 'lead', null, null, null, null, false from public.lead_submissions f join public.leads l on l.id = f.lead_id
union all
select 'a' || a.id, a.org_id, a.completed_at, 'assessment', case a.assessment_type when 'full' then 'Finished the full Business Assessment' else 'Finished the free assessment' end,
  case when a.enterprise_score is not null then 'Score ' || round(a.enterprise_score) || ' of 100' end, 'lead', null, null, null, null, false
from public.assessments a where a.status = 'completed' and a.completed_at is not null
union all
select 'b' || b.id, b.org_id, b.created_at, 'booking', 'Booked a call', null, 'lead', null, b.starts_at, null, null, false from public.call_bookings b
union all
select 'bc' || b.id, b.org_id, b.cancelled_at, 'booking', 'The booked call was cancelled', null, null, null, b.starts_at, null, null, false from public.call_bookings b where b.cancelled_at is not null
union all
select 'bh' || m.id, m.org_id, coalesce(m.held_at, m.missed_at), 'booking', case when m.missed_at is not null then 'They missed the call' else 'The call happened' end, m.title, null, null, m.scheduled_at, null, null, false
from public.meetings m where m.org_id is not null and (m.held_at is not null or m.missed_at is not null)
union all
select 'ps' || p.id, p.org_id, p.sent_at, 'proposal', 'Proposal sent', null, 'james', null, null, null, null, false from public.proposals p where p.sent_at is not null
union all
select 'pv' || v.id, p.org_id, v.viewed_at, 'proposal', 'They opened the proposal', null, 'lead', null, null, null, null, false from public.proposal_views v join public.proposals p on p.id = v.proposal_id
union all
select 'pa' || p.id, p.org_id, coalesce(p.accepted_at, p.declined_at), 'proposal', case when p.accepted_at is not null then 'They accepted the proposal' else 'They declined the proposal' end, p.decline_reason, 'lead', null, null, null, null, false
from public.proposals p where p.accepted_at is not null or p.declined_at is not null
union all
select 'y' || c.id, c.org_id, coalesce(c.marked_at, (c.paid_on + time '12:00') at time zone 'America/New_York'), 'payment', 'Payment received: ' || c.label, '$' || trim(to_char(c.amount, 'FM999,999,990.00')), 'lead', null, null, null, null, false
from public.client_payments c where c.paid_on is not null
union all
select 'z' || s.id, s.org_id, s.occurred_at, 'payment', case s.kind when 'payment' then 'Payment received through Stripe' when 'refund' then 'Refund' else 'Disputed payment' end, '$' || trim(to_char(abs(s.amount), 'FM999,999,990.00')), 'lead', null, null, null, null, true
from public.stripe_payments s where s.org_id is not null and s.kind <> 'fee' and not exists (select 1 from public.client_payments c where c.stripe_charge_id = s.charge_id)
union all
select 'om' || m.outside_client_id || m.month, c.org_id, (m.received_on + time '12:00') at time zone 'America/New_York', 'payment', 'Payment received outside Stripe', '$' || trim(to_char(m.amount, 'FM999,999,990.00')), 'lead', null, null, null, null, true
from public.outside_client_months m join public.outside_clients c on c.id = m.outside_client_id where m.status = 'received'
union all
select 'or' || r.id, r.org_id, (r.received_on + time '12:00') at time zone 'America/New_York', 'payment', 'Payment received: ' || r.description, '$' || trim(to_char(r.amount, 'FM999,999,990.00')), 'lead', null, null, null, null, true
from public.other_revenue r where r.org_id is not null
union all
select 'h' || h.id, o.org_id, h.changed_at, 'move', coalesce(h.from_step, 0) || ':' || coalesce(h.to_step, 0) || ':' || coalesce(h.from_stage, '') || ':' || h.to_stage, h.reason,
  case when coalesce(h.automatic, h.changed_by is null) then 'automatic' else coalesce(p.full_name, p.email, 'VERUS') end, null, null, null, null, false
from public.opportunity_stage_history h join public.opportunities o on o.id = h.opportunity_id left join public.profiles p on p.id = h.changed_by
union all
select 'k' || b.id, b.org_id, b.created_at, 'build', 'Build set up', null, null, null, null, null, null, false from public.build_packages b
union all
select 't' || t.id, t.org_id, t.opened_at, 'support', 'Support ticket: ' || t.subject, null, null, null, null, null, null, false from public.support_tickets t;

-- What waits for a person today. One row per thing, so the list on Today has a true count. Server only.
create or replace view public.v_needs with (security_invoker = true) as
with z as (select coalesce((select booking_time_zone from public.automation_settings where id = 1), 'America/New_York') as tz),
d as (select (now() at time zone z.tz)::date as day, z.tz from z)
select 'call:' || m.id as id, 1 as rank, 'call' as kind, m.org_id, coalesce(g.name, m.title) as name, m.id::text as ref, m.scheduled_at as at, null::text as extra
from public.meetings m cross join d left join public.organizations g on g.id = m.org_id
where m.cancelled_at is null and (m.scheduled_at at time zone d.tz)::date = d.day and not coalesce(g.is_demo, false)
union all
select 'reply:' || t.thread_key, 2, 'reply', t.org_id, t.name, t.thread_key, t.last_at, t.last_kind from public.v_threads t where t.needs_reply and not t.is_demo
union all
select 'payment:' || b.org_id, 3, 'payment', b.org_id, b.name, null, (b.next_due + time '12:00') at time zone 'America/New_York', null from public.v_billing b where b.state = 'overdue' and not b.is_demo
union all
select 'ticket:' || t.id, 4, 'ticket', t.org_id, g.name, t.id::text, t.response_due_at, t.subject from public.support_tickets t join public.organizations g on g.id = t.org_id
where t.status in ('new', 'open', 'waiting_on_client') and t.first_responded_at is null and t.response_due_at < now() and not g.is_demo
union all
select 'followup:' || f.id, 5, 'followup', f.org_id, g.name, f.id::text, f.due_at, f.kind from public.followup_messages f join public.followup_enrollments e on e.id = f.enrollment_id and e.status = 'active' join public.organizations g on g.id = f.org_id
where f.state = 'waiting' and not g.is_demo
union all
select 'review:' || b.org_id, 6, 'review', b.org_id, b.name, null, b.lead_at, null from public.v_businesses b where b.place = 'review' and not b.is_demo
union all
select 'lead:' || b.org_id, 7, 'lead', b.org_id, b.name, null, coalesce(b.lead_at, b.created_at), b.step::text from public.v_businesses b where b.place = 'open' and b.step in (1, 2) and not b.is_demo
  and not exists (select 1 from public.meetings m where m.org_id = b.org_id and m.cancelled_at is null and m.scheduled_at > now())
union all
select 'proposal:' || p.id, 8, 'proposal', p.org_id, g.name, p.id::text, v.at, null from public.proposals p join public.organizations g on g.id = p.org_id
join lateral (select max(viewed_at) as at from public.proposal_views x where x.proposal_id = p.id and x.viewed_at >= p.sent_at) v on v.at is not null where p.status = 'sent' and not g.is_demo
union all
select 'task:' || t.id, 9, 'task', t.org_id, t.title, t.id::text, (t.due_date + time '12:00') at time zone 'America/New_York', case when t.due_date < d.day then 'late' else 'today' end
from public.tasks t cross join d left join public.organizations g on g.id = t.org_id where t.due_date <= d.day and t.status not in ('complete', 'cancelled') and not coalesce(g.is_demo, false)
union all
select 'unbilled:' || b.org_id, 10, 'unbilled', b.org_id, b.name, null, null, null from public.v_billing b join public.organizations g on g.id = b.org_id where b.state is null and g.type = 'active_client' and g.status = 'active' and not b.is_demo
union all
select 'flag:' || f.id, 11, 'flag', null, f.title, null, f.opened_at, f.detail from public.marketing_flags f where f.cleared_at is null and f.rule <> 'lead_not_booked';
revoke all on public.v_timeline, public.v_needs from anon, authenticated;
grant select on public.v_timeline, public.v_needs to service_role;

revoke all on public.v_businesses, public.v_thread_items, public.v_threads, public.v_billing from anon, authenticated;
grant select on public.v_businesses, public.v_thread_items, public.v_threads to authenticated;
grant select on public.v_businesses, public.v_thread_items, public.v_threads, public.v_billing to service_role;

-- ---------- what a list's search looks through, asked as if it were a column ----------
create or replace function public.list_search(t public.tasks) returns text language sql stable set search_path = public as $$ select lower(concat_ws(' ', t.title, (select name from organizations where id = t.org_id), (select name from projects where id = t.project_id))) $$;
create or replace function public.list_search(t public.projects) returns text language sql stable set search_path = public as $$ select lower(concat_ws(' ', t.name, (select name from organizations where id = t.org_id))) $$;
create or replace function public.list_search(t public.meetings) returns text language sql stable set search_path = public as $$ select lower(concat_ws(' ', t.title, (select name from organizations where id = t.org_id))) $$;
create or replace function public.list_search(t public.build_packages) returns text language sql stable set search_path = public as $$ select lower((select name from organizations where id = t.org_id)) $$;
create or replace function public.list_search(t public.assessments) returns text language sql stable set search_path = public as $$ select lower((select name from organizations where id = t.org_id)) $$;
create or replace function public.list_search(t public.proposals) returns text language sql stable set search_path = public as $$ select lower(concat_ws(' ', t.company_name, (select name from organizations where id = t.org_id))) $$;
create or replace function public.list_search(t public.support_tickets) returns text language sql stable set search_path = public as $$ select lower(concat_ws(' ', t.subject, (select name from organizations where id = t.org_id))) $$;
create or replace function public.list_search(t public.stripe_subscriptions) returns text language sql stable set search_path = public as $$ select lower(concat_ws(' ', t.customer_name, t.customer_email, t.product_name, (select name from organizations where id = t.org_id))) $$;
-- Where businesses came from, each once.
create or replace view public.v_sources with (security_invoker = true) as select source, count(*) as businesses from public.v_businesses where source is not null and step is not null and not is_demo group by source;
revoke all on public.v_sources from anon, authenticated;
grant select on public.v_sources to authenticated, service_role;

-- ---------- the numbers on Today, counted in the database ----------
create or replace function public.fn_today(p_from timestamptz) returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'open', (select count(*) from v_businesses where place = 'open' and step < 5 and not is_demo),
    'steps', (select coalesce(jsonb_object_agg(step, n), '{}') from (select step, count(*) n from v_businesses where place = 'open' and step < 5 and not is_demo group by step) x),
    'closed', (select count(distinct o.org_id) from opportunity_stage_history h join opportunities o on o.id = h.opportunity_id join organizations g on g.id = o.org_id
      where h.to_step >= 5 and coalesce(h.from_step, 1) < 5 and h.changed_at >= p_from and not g.is_demo),
    'builds', (select count(*) from build_packages b join organizations g on g.id = b.org_id where b.status = 'in_progress' and not g.is_demo),
    'clients', (select count(*) from organizations where type = 'active_client' and status = 'active' and not is_demo),
    'ads', (select count(*) from meta_ads a join meta_campaigns c on c.id = a.campaign_id where c.included and a.status = 'ACTIVE'))
$$;

-- What a plan has done so far.
create or replace function public.fn_followup_results() returns table (plan_id uuid, active bigint, waiting bigint, sent bigint, replied bigint, booked bigint) language sql stable set search_path = public as $$
  select p.id, (select count(*) from followup_enrollments e where e.plan_id = p.id and e.status in ('active', 'paused')),
    (select count(*) from followup_messages m join followup_enrollments e on e.id = m.enrollment_id where e.plan_id = p.id and m.state = 'waiting'),
    (select count(*) from followup_messages m join followup_enrollments e on e.id = m.enrollment_id where e.plan_id = p.id and m.state = 'sent'),
    (select count(*) from followup_enrollments e where e.plan_id = p.id and e.outcome = 'replied'),
    (select count(*) from followup_enrollments e where e.plan_id = p.id and e.outcome = 'booked')
  from followup_plans p order by p.created_at, p.key
$$;
revoke execute on function public.fn_path_reconcile() from public, anon, authenticated;
revoke execute on function public.fn_today(timestamptz), public.fn_followup_results() from public, anon;
grant execute on function public.fn_path_reconcile(), public.fn_today(timestamptz), public.fn_followup_results() to service_role;
grant execute on function public.fn_today(timestamptz), public.fn_followup_results() to authenticated;
notify pgrst, 'reload schema';

-- ---------- someone who phoned ----------

-- Whose number this is: the newest lead with it, else a contact, else a company. Last ten digits.
create or replace function public.fn_org_by_phone(p_key text) returns uuid language sql stable set search_path = public as $$
  select org_id from (
    select l.org_id, 1 as rank, l.created_at from leads l join organizations g on g.id = l.org_id where l.phone_key = p_key and not g.is_demo
    union all
    select c.org_id, 2, c.created_at from contacts c join organizations g on g.id = c.org_id where right(regexp_replace(c.phone, '\D', '', 'g'), 10) = p_key and not g.is_demo
    union all
    select g.id, 3, g.created_at from organizations g where right(regexp_replace(g.phone, '\D', '', 'g'), 10) = p_key and not g.is_demo) x
  where length(p_key) = 10 order by rank, created_at desc limit 1
$$;
revoke execute on function public.fn_org_by_phone(text) from public, anon, authenticated;
grant execute on function public.fn_org_by_phone(text) to service_role;

-- As in 0066, except that callers, who leave no email, are not all taken for one person.
create or replace function public.fn_funnel_reconcile(p_backfill boolean default false)
returns void
language plpgsql
set search_path = public
as $$
declare r record; v_person uuid;
begin
  -- Two runs at once would race each other's inserts.
  perform pg_advisory_xact_lock(540054);

  -- Who each lead is: the person already known by that email, else the
  -- browser they came in on, else (that browser is someone else's) their own.
  for r in select * from leads where person_id is null order by created_at, id loop
    v_person := null;
    select person_id into v_person from leads where email = r.email and r.email <> '' and person_id is not null order by created_at limit 1;
    if v_person is null and r.visit_id is not null and not exists (select 1 from leads where person_id = r.visit_id) then
      v_person := r.visit_id;
    end if;
    v_person := coalesce(v_person, r.id);
    update leads set person_id = v_person where id = r.id;
    insert into funnel_people (person_id, first_seen_at, landing_page, source, referrer, utm_source, utm_medium, utm_campaign, utm_content, utm_term, fbclid)
    values (v_person, r.created_at, r.landing_page, r.first_source, r.first_referrer, r.utm_source, r.utm_medium, r.utm_campaign, r.utm_content, r.utm_term, r.fbclid)
    on conflict do nothing;
  end loop;

  update funnel_events e set lead_id = x.id
  from (select distinct on (person_id) person_id, id from leads order by person_id, created_at) x
  where e.person_id = x.person_id and e.lead_id is null and e.step <> 'landing_viewed';

  insert into funnel_events (person_id, lead_id, step, occurred_at, backfilled)
  select distinct on (person_id) person_id, id, 'form_submitted', created_at, p_backfill from leads order by person_id, created_at
  on conflict do nothing;

  -- The free assessment: finishing it means it was started and every question answered.
  create temporary table if not exists _fin (person_id uuid, lead_id uuid, assessment_id uuid, at timestamptz, begun timestamptz, score integer, band text) on commit drop;
  truncate _fin;
  insert into _fin
  select distinct on (l.person_id) l.person_id, l.id, a.id, a.completed_at, a.created_at, round(a.enterprise_score)::int, b.label
  from leads l
  join assessments a on a.org_id = l.org_id and a.assessment_type = 'quick_scan' and a.status = 'completed' and a.completed_at is not null
  left join assessment_bands b on b.id = a.band_id
  order by l.person_id, a.completed_at;

  insert into funnel_events (person_id, lead_id, step, occurred_at, backfilled)
  select person_id, lead_id, 'assessment_started', begun, p_backfill from _fin on conflict do nothing;
  insert into funnel_events (person_id, lead_id, step, score, band, occurred_at, backfilled)
  select person_id, lead_id, 'assessment_finished', score, band, at, p_backfill from _fin on conflict do nothing;

  insert into funnel_events (person_id, lead_id, step, question_number, answer_value, occurred_at, backfilled)
  select f.person_id, f.lead_id, 'question_answered', q.n, case when aa.is_not_applicable then null else aa.answer_value::smallint end, f.at, p_backfill
  from _fin f
  join assessment_answers aa on aa.assessment_id = f.assessment_id
  join (
    select aq.id, row_number() over (order by c.sort_order, aq.sort_order)::smallint as n
    from assessment_questions aq join assessment_categories c on c.id = aq.category_id
    where aq.question_set = 'free' and aq.active
  ) q on q.id = aa.question_id
  -- The submitted answer wins over one changed along the way with Back.
  on conflict on constraint funnel_events_once do update set answer_value = excluded.answer_value
    where funnel_events.answer_value is distinct from excluded.answer_value;

  insert into funnel_events (person_id, lead_id, step, occurred_at, backfilled)
  select distinct on (l.person_id) l.person_id, l.id, 'call_booked', b.created_at, p_backfill
  from call_bookings b join leads l on l.id = b.lead_id order by l.person_id, b.created_at
  on conflict do nothing;

  -- A call nobody answered for counts as held (Stage 51), once the day in
  -- which James can answer the question has passed.
  create temporary table if not exists _calls (person_id uuid, lead_id uuid, step text, at timestamptz) on commit drop;
  truncate _calls;
  insert into _calls
  select l.person_id, l.id, case when m.missed_at is not null then 'call_no_show' else 'call_held' end, b.starts_at
  from call_bookings b join meetings m on m.id = b.meeting_id join leads l on l.id = b.lead_id
  where b.status = 'booked' and m.cancelled_at is null
    and (m.missed_at is not null or m.held_at is not null or b.ends_at < now() - interval '24 hours');
  -- An answer that was corrected takes its old step back.
  delete from funnel_events e where e.step in ('call_held', 'call_no_show')
    and not exists (select 1 from _calls c where c.person_id = e.person_id and c.step = e.step);
  insert into funnel_events (person_id, lead_id, step, occurred_at, backfilled)
  select distinct on (person_id, step) person_id, lead_id, step, at, p_backfill from _calls order by person_id, step, at
  on conflict do nothing;

  insert into funnel_events (person_id, lead_id, step, occurred_at, backfilled)
  select distinct on (l.person_id) l.person_id, l.id, 'proposal_created', p.created_at, p_backfill
  from proposals p join leads l on l.org_id = p.org_id order by l.person_id, p.created_at
  on conflict do nothing;
  insert into funnel_events (person_id, lead_id, step, occurred_at, backfilled)
  select distinct on (l.person_id) l.person_id, l.id, 'proposal_accepted', p.accepted_at, p_backfill
  from proposals p join leads l on l.org_id = p.org_id where p.accepted_at is not null order by l.person_id, p.accepted_at
  on conflict do nothing;

  -- A client: their company has an active Stripe subscription linked in COMPASS.
  delete from funnel_events e where e.step = 'client_won'
    and not exists (select 1 from leads l join stripe_subscriptions s on s.org_id = l.org_id where l.person_id = e.person_id);
  insert into funnel_events (person_id, lead_id, step, occurred_at, backfilled)
  select distinct on (l.person_id) l.person_id, l.id, 'client_won', s.stripe_created_at, p_backfill
  from stripe_subscriptions s join leads l on l.org_id = s.org_id where s.status = 'active' order by l.person_id, s.stripe_created_at
  on conflict do nothing;
end;
$$;
