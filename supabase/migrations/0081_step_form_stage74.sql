-- Stage 74: the lead form asks one question per screen. People who typed a phone or an email and then
-- left, and how far everyone got. Additive only.

-- ---------- someone who started the form ----------
-- Their business, contact and pipeline record are ordinary ones, but there is no row in leads: everything
-- automatic runs on that table, so nothing is ever sent to them. Finishing the form adds it to the same record.
create table if not exists public.form_starts (
  id uuid primary key default gen_random_uuid(),
  -- Made by their browser, so what they type next goes on the same record.
  token text not null unique check (length(token) between 20 and 64),
  org_id uuid references public.organizations (id) on delete cascade,
  lead_id uuid references public.leads (id) on delete set null,
  visit_id uuid,
  page text,
  full_name text,
  company_name text,
  email text,
  phone text,
  phone_key text,
  hurts text,
  business_role text check (business_role in ('owner', 'manager', 'employee', 'none')),
  team_size text check (team_size in ('1', '2-5', '6-20', '21-50', '51+')),
  business_type text,
  business_type_other text,
  website text,
  time_zone text,
  first_source text,
  utm_source text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists idx_form_starts_org on public.form_starts (org_id, created_at desc);
create index if not exists idx_form_starts_lead on public.form_starts (lead_id);
create index if not exists idx_form_starts_email on public.form_starts (email) where finished_at is null;
create index if not exists idx_form_starts_phone on public.form_starts (phone_key) where finished_at is null;
alter table public.form_starts enable row level security;
revoke all on public.form_starts from anon, authenticated;
-- Every column but the token.
grant select (id, org_id, lead_id, visit_id, page, full_name, company_name, email, phone, phone_key, hurts, business_role, team_size, business_type, business_type_other, website, time_zone, first_source, utm_source, utm_campaign, utm_content, utm_term, created_at, updated_at, finished_at) on public.form_starts to authenticated;
grant all on public.form_starts to service_role;
drop policy if exists form_starts_staff_read on public.form_starts;
create policy form_starts_staff_read on public.form_starts for select to authenticated using (public.fn_is_verus_staff());

-- ---------- how far people get in the form ----------
-- form_step: question_number is the step they reached, 1 to 7, and 8 once it is sent. The other two are the button they chose after it.
alter table public.funnel_events drop constraint if exists funnel_events_step_check;
alter table public.funnel_events add constraint funnel_events_step_check check (step in (
  'landing_viewed', 'form_submitted', 'assessment_started', 'question_answered', 'assessment_finished', 'result_viewed',
  'booking_clicked', 'call_booked', 'call_held', 'call_no_show', 'proposal_created', 'proposal_accepted', 'client_won',
  'form_step', 'next_assessment', 'next_booking'));

-- As in 0074, with the furthest step of the form each person reached.
create or replace function public.fn_marketing_report(p_from date, p_to date, p_time_zone text)
returns jsonb
language sql
stable
set search_path = public
as $$
  with ev as (
    select e.*, (e.occurred_at at time zone p_time_zone)::date as day
    from funnel_events e
    where (p_from is null or e.occurred_at >= (p_from::timestamp at time zone p_time_zone))
      and e.occurred_at < ((p_to + 1)::timestamp at time zone p_time_zone)
      and not exists (select 1 from leads l join organizations o on o.id = l.org_id where l.person_id = e.person_id and o.is_demo)
  ),
  visitors as (
    select e.day, p.utm_source, p.utm_campaign, p.utm_content, p.utm_term, count(*) as n
    from ev e join funnel_people p using (person_id) where e.step = 'landing_viewed' group by 1, 2, 3, 4, 5
  ),
  people as (
    select e.person_id,
      jsonb_object_agg(e.step, e.day) filter (where e.step not in ('question_answered', 'form_step')) as steps,
      coalesce(max(e.question_number) filter (where e.step = 'form_step'), 0) as form_step,
      coalesce(jsonb_agg(jsonb_build_array(e.question_number, e.answer_value) order by e.question_number) filter (where e.step = 'question_answered'), '[]') as answers,
      max(e.score) as score, max(e.band) as band
    from ev e where e.step <> 'landing_viewed' group by e.person_id
  ),
  ad_totals as (
    select d.ad_id, sum(d.spend) as spend, sum(d.impressions) as impressions, sum(d.clicks) as clicks, sum(d.link_clicks) as link_clicks, sum(d.meta_leads) as meta_leads
    from meta_ad_daily d where d.day <= p_to and (p_from is null or d.day >= p_from) group by d.ad_id
  )
  select jsonb_build_object(
    'visitors', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'utmSource', utm_source, 'utmCampaign', utm_campaign, 'utmContent', utm_content, 'utmTerm', utm_term, 'n', n)), '[]') from visitors),
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.person_id, 'utmSource', fp.utm_source, 'utmCampaign', fp.utm_campaign, 'utmContent', fp.utm_content, 'utmTerm', fp.utm_term, 'steps', coalesce(p.steps, '{}'), 'answers', p.answers, 'formStep', p.form_step, 'score', p.score, 'band', p.band,
        'leadDay', (select min((l.created_at at time zone p_time_zone)::date) from leads l where l.person_id = p.person_id),
        -- Judged on their latest form. One waiting for review isn't qualified yet.
        'disqualified', coalesce((select (l.review_reason is not null and l.reviewed_at is null) or (o.stage = 'lost' and o.lost_reason ilike 'disqualified%') from leads l join opportunities o on o.id = l.opportunity_id where l.person_id = p.person_id order by l.created_at desc limit 1), false),
        'monthly', case when p.steps ? 'client_won' then (select coalesce(sum(s.mrr), 0) from stripe_subscriptions s where s.status = 'active' and s.org_id in (select l.org_id from leads l where l.person_id = p.person_id)) else 0 end,
        'categories', case when p.steps ? 'assessment_finished' then (
          select coalesce(jsonb_agg(jsonb_build_object('categoryName', c.name, 'rawScore', cs.raw_score, 'weight', c.weight)), '[]')
          from assessment_category_scores cs join assessment_categories c on c.id = cs.category_id
          where cs.assessment_id = (
            select a.id from assessments a join leads l on l.org_id = a.org_id
            where l.person_id = p.person_id and a.assessment_type = 'quick_scan' and a.status = 'completed' order by a.completed_at limit 1)
        ) else '[]' end
      )), '[]') from people p join funnel_people fp using (person_id)),
    'campaigns', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'status', c.status) order by c.name), '[]')
      from meta_campaigns c, marketing_settings s where c.included and c.account_id = s.meta_ad_account_id),
    'adSets', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'campaignId', x.campaign_id, 'name', x.name, 'status', x.status) order by x.name), '[]')
      from meta_ad_sets x join meta_campaigns c on c.id = x.campaign_id, marketing_settings s where c.included and c.account_id = s.meta_ad_account_id),
    'ads', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'adSetId', a.ad_set_id, 'campaignId', a.campaign_id, 'name', a.name, 'status', a.status, 'thumbnail', a.thumbnail_url,
        'spend', coalesce(t.spend, 0), 'impressions', coalesce(t.impressions, 0), 'clicks', coalesce(t.clicks, 0), 'linkClicks', coalesce(t.link_clicks, 0), 'metaLeads', coalesce(t.meta_leads, 0)) order by a.name), '[]')
      from meta_ads a join meta_campaigns c on c.id = a.campaign_id left join ad_totals t on t.ad_id = a.id, marketing_settings s where c.included and c.account_id = s.meta_ad_account_id),
    'spendByDay', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'spend', spend) order by day), '[]') from (
      select d.day, sum(d.spend) as spend from meta_ad_daily d join meta_ads a on a.id = d.ad_id join meta_campaigns c on c.id = a.campaign_id, marketing_settings s
      where c.included and c.account_id = s.meta_ad_account_id and d.day <= p_to and (p_from is null or d.day >= p_from) group by d.day) x)
  );
$$;

-- ---------- where they show ----------
-- As in 0078, with a place of their own for those who started, and what hurts.
create or replace view public.v_businesses with (security_invoker = true) as
select g.id as org_id, g.name, g.type, g.status, g.is_demo, g.payment_type, g.created_at,
  o.id as opportunity_id, o.stage, o.lost_reason, o.stage_changed_at, o.path_at,
  case when o.id is not null then case when g.type = 'active_client' and o.path_by_hand_at is null and o.stage not in ('lost', 'nurture') then greatest(o.path_step, public.fn_stage_step('client')) else o.path_step end
       when g.type = 'active_client' then 7::smallint when g.type = 'prospect' then 1::smallint end as step,
  case when l.review_reason is not null and l.reviewed_at is null then 'review'
       when o.stage = 'lost' and o.lost_reason ilike 'disqualified%' then 'not_a_fit'
       when o.stage = 'lost' then 'lost' when o.stage = 'nurture' then 'nurture'
       when o.id is null and g.status = 'inactive' then 'inactive'
       -- Staff who move them along themselves have made them an open business.
       when f.id is not null and l.id is null and coalesce(o.path_step, 1) = 1 and g.type = 'prospect' then 'started' else 'open' end as place,
  l.id as lead_id, coalesce(l.full_name, c.full_name) as contact_name, coalesce(nullif(l.email, ''), c.email) as email, coalesce(c.phone, g.phone) as phone,
  coalesce(l.first_source, f.first_source, o.source, g.source) as source, l.consent_at, l.created_at as lead_at,
  coalesce(l.business_role, g.business_role) as business_role, coalesce(l.team_size, g.team_size) as team_size, coalesce(l.business_type, f.business_type) as business_type, coalesce(l.business_type_other, f.business_type_other) as business_type_other, g.industry,
  a.score, a.completed_at as assessed_at,
  lower(concat_ws(' ', g.name, l.full_name, l.email, c.full_name, c.email, c.phone, g.phone)) as search,
  o.pain_points as hurts, f.created_at as started_at
from public.organizations g
left join lateral (select * from public.opportunities x where x.org_id = g.id order by case x.stage when 'lost' then 2 when 'nurture' then 1 else 0 end, x.created_at desc, x.id limit 1) o on true
left join lateral (select * from public.leads x where x.org_id = g.id order by x.created_at desc, x.id limit 1) l on true
left join lateral (select * from public.contacts x where x.org_id = g.id order by x.is_primary desc, x.created_at, x.id limit 1) c on true
left join lateral (select round(x.enterprise_score) as score, x.completed_at from public.assessments x where x.org_id = g.id and x.status = 'completed' order by x.completed_at desc, x.id limit 1) a on true
left join lateral (select x.id, x.first_source, x.business_type, x.business_type_other, x.created_at from public.form_starts x where x.org_id = g.id and x.finished_at is null order by x.created_at desc, x.id limit 1) f on true;

-- As in 0079, with the day they started the form.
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
from public.call_sheets w where w.saved_at is not null and concat(w.hurts, w.number, w.wants, w.deciders) <> ''
union all
-- Not for one who finished in the same sitting: the form they sent says it already.
select 'fs' || f.id, f.org_id, f.created_at, 'form', case when f.finished_at is null then 'Started the form and did not finish' else 'Started the form' end,
  concat_ws('. ', 'What hurts: ' || nullif(f.hurts, ''), 'Came from ' || f.first_source) || '.', 'lead', null, null, null, null, false
from public.form_starts f where f.org_id is not null and (f.finished_at is null or f.finished_at > f.created_at + interval '30 minutes');

-- As in 0079. A call back promised to someone who never finished the form is still a promise.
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
where k.outcome = 'call_back' and k.call_back_at <= now() and b.place in ('open', 'started') and not b.is_demo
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

-- As in 0079, with how many started and did not finish.
create or replace function public.fn_today(p_from timestamptz) returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'open', (select count(*) from v_businesses where place in ('open', 'review') and step < 5 and not is_demo),
    'steps', (select coalesce(jsonb_object_agg(step, n), '{}') from (select step, count(*) n from v_businesses where place in ('open', 'review') and step < 5 and not is_demo group by step) x),
    'started', (select count(*) from v_businesses where place = 'started' and not is_demo),
    'closed', (select count(distinct o.org_id) from opportunity_stage_history h join opportunities o on o.id = h.opportunity_id join organizations g on g.id = o.org_id
      where h.to_step >= 5 and coalesce(h.from_step, 1) < 5 and h.changed_at >= p_from and not g.is_demo),
    'builds', (select count(*) from build_packages b join organizations g on g.id = b.org_id where b.status = 'in_progress' and not g.is_demo),
    'clients', (select count(*) from organizations where type = 'active_client' and status = 'active' and not is_demo),
    'ads', (select count(*) from meta_ads a join meta_campaigns c on c.id = a.campaign_id where c.included and a.status = 'ACTIVE'))
$$;

-- As in 0079, with the same call backs as above.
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
      join v_businesses b on b.org_id = c.org_id where c.outcome = 'call_back' and c.call_back_at < p_today_end and b.place in ('open', 'started') and not b.is_demo
      and not exists (select 1 from meetings m where m.org_id = c.org_id and m.cancelled_at is null and m.scheduled_at > now())),
    'quiet', (select count(*) from v_businesses b left join (select org_id, max(at) as at from v_thread_items where sender = 'lead' group by org_id) i on i.org_id = b.org_id
      where b.place = 'open' and b.step < 5 and not b.is_demo and greatest(coalesce(b.lead_at, b.created_at), i.at) < now() - interval '3 days'
      and not exists (select 1 from meetings m where m.org_id = b.org_id and m.cancelled_at is null and m.scheduled_at > now())))
$$;
notify pgrst, 'reload schema';
