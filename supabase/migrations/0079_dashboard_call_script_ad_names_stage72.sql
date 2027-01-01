-- Stage 72: real ad names, the big dashboard, and a call script on every lead.
-- Additive: new tables and columns, and new versions of two views and one function.

-- ---------- the one place a campaign, ad set or ad has its name ----------
create table if not exists public.ad_names (
  -- Meta's own number, or the tag on the link while the number isn't known.
  key text primary key,
  kind text not null check (kind in ('campaign', 'ad_set', 'ad')),
  -- Campaigns only: what our links call it.
  tag text unique,
  name text not null check (length(trim(name)) between 1 and 200),
  -- typed: by a person, and never overwritten. meta: read from Facebook. stage: set by Stage 72.
  source text not null check (source in ('typed', 'meta', 'stage')),
  parent_key text,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
insert into public.ad_names (key, kind, tag, name, source, parent_key) values
  ('120254673881160666', 'campaign', 'vop-leads-start', 'VOP - Leads - Start Page', 'stage', null),
  ('120254731003540666', 'ad_set', null, 'Leads dried up', 'stage', '120254673881160666'),
  ('120254731003500666', 'ad_set', null, 'Dispatch from a whiteboard', 'stage', '120254673881160666'),
  ('120254731003530666', 'ad_set', null, 'Invoice goes out late', 'stage', '120254673881160666'),
  ('120254731023610666', 'ad_set', null, 'Jobs getting lost', 'stage', '120254673881160666'),
  ('120254673881140666', 'ad_set', null, 'First ad set (now off)', 'stage', '120254673881160666'),
  -- Each ad goes with the ad set its own clicks name.
  ('120254731003480666', 'ad', null, 'Leads dried up - ad', 'stage', '120254731003540666'),
  ('120254731003410666', 'ad', null, 'Dispatch from a whiteboard - ad', 'stage', '120254731003500666'),
  ('120254731003370666', 'ad', null, 'Invoice goes out late - ad', 'stage', '120254731003530666'),
  ('120254731023640666', 'ad', null, 'Jobs getting lost - ad', 'stage', '120254731023610666'),
  ('120254673881150666', 'ad', null, 'First ad set (now off) - ad', 'stage', '120254673881140666'),
  ('120254711436380666', 'ad', null, 'First ad set (now off) - ad 2', 'stage', '120254673881140666')
on conflict (key) do nothing;

-- After every reading of Facebook: its names fill in and refresh the rest. One a person typed stays.
create or replace function public.fn_ad_names_from_meta() returns jsonb language plpgsql set search_path = public as $$
declare n integer;
begin
  insert into ad_names (key, kind, name, source, parent_key)
  select id, 'campaign', left(trim(name), 200), 'meta', null from meta_campaigns where trim(name) <> '' and name <> id
  union all select id, 'ad_set', left(trim(name), 200), 'meta', campaign_id from meta_ad_sets where trim(name) <> '' and name <> id
  union all select id, 'ad', left(trim(name), 200), 'meta', ad_set_id from meta_ads where trim(name) <> '' and name <> id
  on conflict (key) do update set name = excluded.name, source = 'meta', parent_key = coalesce(excluded.parent_key, ad_names.parent_key), updated_at = now(), updated_by = null
    where ad_names.source <> 'typed' and (ad_names.name is distinct from excluded.name or ad_names.source <> 'meta');
  get diagnostics n = row_count;
  return jsonb_build_object('changed', n);
end $$;
revoke execute on function public.fn_ad_names_from_meta() from public, anon, authenticated;
grant execute on function public.fn_ad_names_from_meta() to service_role;

-- ---------- the call script ----------

-- Only the parts somebody changed. Everything else is the script in the code.
create table if not exists public.call_script (
  id smallint primary key default 1 check (id = 1),
  words jsonb not null default '{}',
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);
insert into public.call_script (id) values (1) on conflict (id) do nothing;

-- One sheet per business: what is typed in during the call, and the two lines written for them.
create table if not exists public.call_sheets (
  org_id uuid primary key references public.organizations (id) on delete cascade,
  hurts text,
  number text,
  wants text,
  deciders text,
  saved_at timestamptz,
  saved_by uuid references public.profiles (id) on delete set null,
  -- What the assistant heard on a recorded call, until a person confirms it.
  heard jsonb,
  -- The opening reason and first question the assistant wrote, and the facts they were written from.
  opening_reason text,
  first_question text,
  lines_for text
);

-- What came of a call, pressed after it. A call from your own phone gets a row of its own.
alter table public.calls add column if not exists own_phone boolean not null default false;
alter table public.calls add column if not exists outcome text check (outcome in ('booked', 'call_back', 'no_answer', 'not_a_fit'));
alter table public.calls add column if not exists outcome_at timestamptz;
alter table public.calls add column if not exists call_back_at timestamptz;
-- The third try without an answer, which gave them to the follow-up plan.
alter table public.calls add column if not exists handed_over boolean not null default false;
create index if not exists idx_calls_outcome on public.calls (org_id, outcome_at desc) where outcome is not null;

-- ---------- access: VERUS staff read, only the server writes ----------
do $$
declare t text;
begin
  foreach t in array array['ad_names', 'call_script', 'call_sheets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_staff_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.fn_is_verus_staff())', t || '_staff_read', t);
  end loop;
end $$;

-- ---------- what has happened with a business: as in 0078, with names for the ads and the call sheet ----------
create or replace view public.v_timeline with (security_invoker = true) as
select i.id, i.org_id, i.at, i.kind, case when i.kind <> 'call' then i.subject end as title, i.body, i.sender as who, i.call_id, null::timestamptz as about, i.status, i.error, false as owner_only
from public.v_thread_items i where i.org_id is not null
union all
select 'f' || l.id, l.org_id, l.created_at, 'form', case l.origin when 'quick_scan' then 'Started the free assessment' when 'booking' then 'Booked from the booking page' when 'chat' then 'Left their details in the website chat'
    when 'call' then 'Phoned for the first time' when 'webhook' then 'Sent in by another system' when 'api' then 'Added with an API key' else 'Filled in the form' end,
  case when l.utm_source = 'outreach' then concat_ws('. ', 'Came from an outreach email', 'Campaign: ' || coalesce((select x.name from public.outreach_campaigns x where x.slug = l.utm_campaign limit 1), nullif(l.utm_campaign, '')))
    else concat_ws('. ', 'Came from ' || coalesce(l.first_source, 'an unknown source'), case when l.utm_campaign <> '' then 'Campaign: ' || coalesce(c.name, 'name not loaded yet') end,
      case when coalesce(nullif(l.utm_content, ''), nullif(l.utm_term, '')) is not null then 'Ad: ' || coalesce(regexp_replace(a.name, ' - ad( \d+)?$', ''), s.name, 'name not loaded yet') end) || '.' end, 'lead', null, null, null, null, false
from public.leads l left join public.ad_names c on c.kind = 'campaign' and (c.key = l.utm_campaign or c.tag = l.utm_campaign)
left join public.ad_names s on s.kind = 'ad_set' and s.key = l.utm_term left join public.ad_names a on a.kind = 'ad' and a.key = l.utm_content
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
select 't' || t.id, t.org_id, t.opened_at, 'support', 'Support ticket: ' || t.subject, null, null, null, null, null, null, false from public.support_tickets t
union all
select 'sheet' || w.org_id, w.org_id, w.saved_at, 'note', 'What you wrote down during the call',
  concat_ws(E'\n', 'What hurts: ' || nullif(w.hurts, ''), 'Their number: ' || nullif(w.number, ''), 'What they want: ' || nullif(w.wants, ''), 'Who else decides: ' || nullif(w.deciders, '')), 'note', null, null, null, null, false
from public.call_sheets w where w.saved_at is not null and concat(w.hurts, w.number, w.wants, w.deciders) <> '';

-- ---------- what waits for a person: as in 0078, in the order of what moves money soonest, with promised call backs ----------
create or replace view public.v_needs with (security_invoker = true) as
with z as (select coalesce((select booking_time_zone from public.automation_settings where id = 1), 'America/New_York') as tz),
d as (select (now() at time zone z.tz)::date as day, z.tz from z),
last_call as (select distinct on (org_id) id, org_id, outcome, outcome_at, call_back_at, handed_over from public.calls where outcome is not null and org_id is not null order by org_id, outcome_at desc, id),
n as (
select 'call:' || m.id as id, 1 as rank, 'call' as kind, m.org_id, coalesce(g.name, m.title) as name, m.id::text as ref, m.scheduled_at as at, null::text as extra
from public.meetings m cross join d left join public.organizations g on g.id = m.org_id
where m.cancelled_at is null and m.held_at is null and m.missed_at is null and (m.scheduled_at at time zone d.tz)::date = d.day and not coalesce(g.is_demo, false)
union all
select 'reply:' || t.thread_key, 2, 'reply', t.org_id, t.name, t.thread_key, t.last_at, t.last_kind from public.v_threads t where t.needs_reply and not t.is_demo
union all
select 'payment:' || b.org_id, 3, 'payment', b.org_id, b.name, null, (b.next_due + time '12:00') at time zone 'America/New_York', trim(to_char(b.amount, 'FM$999,999,990.00')) from public.v_billing b where b.state = 'overdue' and not b.is_demo
union all
select 'ticket:' || t.id, 4, 'ticket', t.org_id, g.name, t.id::text, t.response_due_at, t.subject from public.support_tickets t join public.organizations g on g.id = t.org_id
where t.status in ('new', 'open', 'waiting_on_client') and t.first_responded_at is null and t.response_due_at < now() and not g.is_demo
union all
select 'followup:' || f.id, 5, 'followup', f.org_id, g.name, f.id::text, f.due_at, f.kind from public.followup_messages f join public.followup_enrollments e on e.id = f.enrollment_id and e.status = 'active' join public.organizations g on g.id = f.org_id
where f.state = 'waiting' and not g.is_demo
union all
select 'review:' || b.org_id, 6, 'review', b.org_id, b.name, null, b.lead_at, null from public.v_businesses b where b.place = 'review' and not b.is_demo
union all
select 'lead:' || b.org_id, 7, 'lead', b.org_id, b.name, null, coalesce(b.lead_at, b.created_at), b.step::text from public.v_businesses b cross join d left join last_call k on k.org_id = b.org_id
where b.place = 'open' and b.step in (1, 2) and not b.is_demo
  and not exists (select 1 from public.meetings m where m.org_id = b.org_id and m.cancelled_at is null and m.scheduled_at > now())
  -- A promised call back has its own line, three tries went to the follow-up plan, and one try a day is enough.
  and not coalesce(k.outcome = 'call_back' or k.handed_over or (k.outcome = 'no_answer' and (k.outcome_at at time zone d.tz)::date = d.day), false)
union all
select 'callback:' || k.id, 7, 'callback', b.org_id, b.name, k.id::text, k.call_back_at, null from last_call k join public.v_businesses b on b.org_id = k.org_id
where k.outcome = 'call_back' and k.call_back_at <= now() and b.place = 'open' and not b.is_demo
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
select 'flag:' || f.id, 11, 'flag', null, f.title, null, f.opened_at, f.detail from public.marketing_flags f where f.cleared_at is null and f.rule <> 'lead_not_booked')
select n.id, case n.kind when 'call' then 1 when 'callback' then 1 when 'reply' then 2 when 'lead' then 3 when 'followup' then 4 when 'proposal' then 5 when 'payment' then 6 when 'ticket' then 2 when 'review' then 7 when 'task' then 8 when 'unbilled' then 9 else 10 end as rank,
  n.kind, n.org_id, n.name, n.ref, n.at, n.extra,
  -- The newest lead first; of anything else, the one that has waited longest.
  case when n.kind = 'lead' then -extract(epoch from n.at) else extract(epoch from n.at) end as sort
from n;

revoke all on public.v_timeline, public.v_needs from anon, authenticated;
grant select on public.v_timeline, public.v_needs to service_role;

-- ---------- the numbers on the dashboard ----------

-- As in 0078, except that a lead waiting for review is an open one too, as it is in the Pipeline.
create or replace function public.fn_today(p_from timestamptz) returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'open', (select count(*) from v_businesses where place in ('open', 'review') and step < 5 and not is_demo),
    'steps', (select coalesce(jsonb_object_agg(step, n), '{}') from (select step, count(*) n from v_businesses where place in ('open', 'review') and step < 5 and not is_demo group by step) x),
    'closed', (select count(distinct o.org_id) from opportunity_stage_history h join opportunities o on o.id = h.opportunity_id join organizations g on g.id = o.org_id
      where h.to_step >= 5 and coalesce(h.from_step, 1) < 5 and h.changed_at >= p_from and not g.is_demo),
    'builds', (select count(*) from build_packages b join organizations g on g.id = b.org_id where b.status = 'in_progress' and not g.is_demo),
    'clients', (select count(*) from organizations where type = 'active_client' and status = 'active' and not is_demo),
    'ads', (select count(*) from meta_ads a join meta_campaigns c on c.id = a.campaign_id where c.included and a.status = 'ACTIVE'))
$$;

-- Follow-ups: what waits, what is planned, and who has gone quiet. p_texts and p_model say what can go out at all.
create or replace function public.fn_followup_outlook(p_today_end timestamptz, p_week_end timestamptz, p_texts boolean, p_model boolean) returns jsonb language sql stable set search_path = public as $$
  with planned as (
    select e.starts_at + make_interval(days => s.day) as due
    from followup_enrollments e join followup_plans p on p.id = e.plan_id and p.on_at is not null join followup_steps s on s.plan_id = p.id and s.removed_at is null
    where e.status = 'active' and case s.kind when 'text' then p_texts else p_model or s.template is not null end
      and not exists (select 1 from followup_messages m where m.enrollment_id = e.id and m.step_id = s.id)
    union all
    select m.due_at from followup_messages m join followup_enrollments e on e.id = m.enrollment_id and e.status = 'active' join followup_plans p on p.id = e.plan_id and p.on_at is not null where m.state in ('approved', 'writing'))
  select jsonb_build_object(
    'waiting', (select count(*) from followup_messages where state = 'waiting'),
    'today', (select count(*) from planned where due >= now() - interval '1 day' and due < p_today_end),
    'week', (select count(*) from planned where due >= now() - interval '1 day' and due < p_week_end),
    'call_backs', (select count(*) from (select distinct on (k.org_id) k.org_id, k.outcome, k.call_back_at from calls k where k.outcome is not null and k.org_id is not null order by k.org_id, k.outcome_at desc, k.id) c
      join v_businesses b on b.org_id = c.org_id where c.outcome = 'call_back' and c.call_back_at < p_today_end and b.place = 'open' and not b.is_demo
      and not exists (select 1 from meetings m where m.org_id = c.org_id and m.cancelled_at is null and m.scheduled_at > now())),
    'quiet', (select count(*) from v_businesses b left join (select org_id, max(at) as at from v_thread_items where sender = 'lead' group by org_id) i on i.org_id = b.org_id
      where b.place = 'open' and b.step < 5 and not b.is_demo and greatest(coalesce(b.lead_at, b.created_at), i.at) < now() - interval '3 days'
      and not exists (select 1 from meetings m where m.org_id = b.org_id and m.cancelled_at is null and m.scheduled_at > now())))
$$;
revoke execute on function public.fn_today(timestamptz), public.fn_followup_outlook(timestamptz, timestamptz, boolean, boolean) from public, anon;
grant execute on function public.fn_today(timestamptz), public.fn_followup_outlook(timestamptz, timestamptz, boolean, boolean) to service_role;
grant execute on function public.fn_today(timestamptz) to authenticated;
revoke execute on function public.fn_followup_outlook(timestamptz, timestamptz, boolean, boolean) from authenticated;
notify pgrst, 'reload schema';
