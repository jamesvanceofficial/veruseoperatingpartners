-- Stage 58, part 2 — eight pipeline stages, disqualify, proposals from a
-- results call, and what happens after one is answered. Safe to run twice.

-- 1. Eight stages. Every deal and every history row is kept and renamed.
alter table public.opportunities drop constraint if exists opportunities_stage_check;
create or replace function pg_temp.new_stage(s text) returns text language sql immutable as $$
  select case s
    when 'discovery_scheduled' then 'call_booked'
    when 'discovery_completed' then 'call_held'
    when 'assessment_proposed' then 'call_held'
    when 'assessment_sold' then 'call_held'
    when 'build_package_proposed' then 'proposal_sent'
    when 'build_package_sold' then 'client'
    when 'support_subscription_active' then 'client'
    else s end;
$$;
update public.opportunities set stage = pg_temp.new_stage(stage) where stage <> pg_temp.new_stage(stage);
update public.opportunity_stage_history set from_stage = pg_temp.new_stage(from_stage), to_stage = pg_temp.new_stage(to_stage)
  where from_stage is distinct from pg_temp.new_stage(from_stage) or to_stage <> pg_temp.new_stage(to_stage);
alter table public.opportunities add constraint opportunities_stage_check
  check (stage in ('lead', 'assessment_finished', 'call_booked', 'call_held', 'proposal_sent', 'client', 'lost', 'nurture'));

-- When a booked call moved its deal to Call held (marked, or by a day of silence), so it does that once.
alter table public.call_bookings add column if not exists counted_held_at timestamptz;

-- 2. A deal already lost as "Disqualified" is treated like one disqualified with the button.
update public.organizations g set status = 'inactive' where g.status <> 'inactive'
  and exists (select 1 from public.opportunities o where o.org_id = g.id and o.stage = 'lost' and o.lost_reason ilike 'disqualified%')
  and not exists (select 1 from public.opportunities o where o.org_id = g.id and not (o.stage = 'lost' and o.lost_reason ilike 'disqualified%'));
insert into public.email_stops (email)
  select distinct lower(trim(l.email)) from public.leads l join public.opportunities o on o.id = l.opportunity_id
  where o.stage = 'lost' and o.lost_reason ilike 'disqualified%'
  on conflict (email) do nothing;

-- 3. Proposals: who it is for, the owner's payment link, and what has been done after the answer.
alter table public.proposals
  add column if not exists client_name text,
  add column if not exists client_email text,
  add column if not exists payment_link text,
  add column if not exists source text not null default 'full_assessment' check (source in ('full_assessment', 'free_assessment')),
  add column if not exists call_notes_text text,
  add column if not exists stop_token text not null default replace(gen_random_uuid()::text, '-', ''),
  add column if not exists kickoff_task_id uuid references public.tasks (id) on delete set null,
  add column if not exists answered_done_at timestamptz;
create unique index if not exists proposals_stop_token_key on public.proposals (stop_token);

alter table public.build_packages
  add column if not exists proposal_id uuid references public.proposals (id) on delete set null,
  add column if not exists support_tier text check (support_tier in ('base', 'growth', 'pro', 'enterprise', 'custom'));
-- One build package per accepted proposal, however often the work after acceptance is retried.
create unique index if not exists build_packages_proposal_id_key on public.build_packages (proposal_id);

alter table public.automation_settings
  add column if not exists proposal_reminders_enabled boolean not null default true,
  add column if not exists proposal_first_days integer not null default 3 check (proposal_first_days between 1 and 90),
  add column if not exists proposal_second_days integer not null default 7 check (proposal_second_days between 1 and 90),
  add column if not exists proposal_alert_days integer not null default 10 check (proposal_alert_days between 1 and 90);

-- 4. Marketing: demo companies left out, disqualified leads marked. Otherwise unchanged from 0063 and 0066.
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
    select e.day, p.utm_campaign, p.utm_content, count(*) as n
    from ev e join funnel_people p using (person_id) where e.step = 'landing_viewed' group by 1, 2, 3
  ),
  people as (
    select e.person_id,
      jsonb_object_agg(e.step, e.day) filter (where e.step <> 'question_answered') as steps,
      coalesce(jsonb_agg(jsonb_build_array(e.question_number, e.answer_value) order by e.question_number) filter (where e.step = 'question_answered'), '[]') as answers,
      max(e.score) as score, max(e.band) as band
    from ev e where e.step <> 'landing_viewed' group by e.person_id
  ),
  ad_totals as (
    select d.ad_id, sum(d.spend) as spend, sum(d.impressions) as impressions, sum(d.clicks) as clicks, sum(d.link_clicks) as link_clicks, sum(d.meta_leads) as meta_leads
    from meta_ad_daily d where d.day <= p_to and (p_from is null or d.day >= p_from) group by d.ad_id
  )
  select jsonb_build_object(
    'visitors', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'utmCampaign', utm_campaign, 'utmContent', utm_content, 'n', n)), '[]') from visitors),
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.person_id, 'utmCampaign', fp.utm_campaign, 'utmContent', fp.utm_content, 'steps', coalesce(p.steps, '{}'), 'answers', p.answers, 'score', p.score, 'band', p.band,
        'leadDay', (select min((l.created_at at time zone p_time_zone)::date) from leads l where l.person_id = p.person_id),
        -- Judged on their latest form.
        'disqualified', coalesce((select o.stage = 'lost' and o.lost_reason ilike 'disqualified%' from leads l join opportunities o on o.id = l.opportunity_id where l.person_id = p.person_id order by l.created_at desc limit 1), false),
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

create or replace function public.fn_marketing_leads(p_from date, p_to date, p_time_zone text, p_lead uuid default null)
returns jsonb
language sql
stable
set search_path = public
as $$
  select coalesce(jsonb_agg(row order by created_at desc), '[]') from (
    select l.created_at, jsonb_build_object(
      'id', l.id, 'orgId', l.org_id, 'opportunityId', l.opportunity_id, 'origin', l.origin, 'name', l.full_name, 'company', l.company_name, 'email', l.email, 'createdAt', l.created_at,
      'phone', (select c.phone from contacts c where c.id = l.contact_id),
      'source', l.first_source, 'utmSource', l.utm_source, 'utmCampaign', l.utm_campaign, 'utmContent', l.utm_content,
      'stage', (select o.stage from opportunities o where o.id = l.opportunity_id),
      'disqualified', coalesce((select o.stage = 'lost' and o.lost_reason ilike 'disqualified%' from opportunities o where o.id = l.opportunity_id), false),
      'lostReason', (select o.lost_reason from opportunities o where o.id = l.opportunity_id),
      'orgNotes', (select o.notes from organizations o where o.id = l.org_id),
      'hasNewer', exists (select 1 from leads n where n.email = l.email and n.created_at > l.created_at),
      'stopped', exists (select 1 from email_stops s where s.email = l.email),
      'steps', (select coalesce(jsonb_object_agg(e.step, e.occurred_at), '{}') from funnel_events e where e.person_id = l.person_id and e.step <> 'question_answered'),
      'assessment', (
        select jsonb_build_object('id', a.id, 'score', round(a.enterprise_score), 'band', b.label, 'completedAt', a.completed_at)
        from assessments a left join assessment_bands b on b.id = a.band_id
        where a.org_id = l.org_id and a.assessment_type = 'quick_scan' and a.status = 'completed' order by a.completed_at desc limit 1),
      'bookings', (
        select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'meetingId', b.meeting_id, 'status', b.status, 'startsAt', b.starts_at, 'endsAt', b.ends_at, 'timeSetAt', b.time_set_at,
          'heldAt', m.held_at, 'missedAt', m.missed_at) order by b.starts_at desc), '[]')
        from call_bookings b join meetings m on m.id = b.meeting_id where b.lead_id = l.id or (b.visitor_email = l.email and b.created_at >= l.created_at)),
      'emails', (
        select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'audience', e.audience, 'subject', e.subject, 'status', e.status, 'bookingId', e.booking_id,
          'createdAt', e.created_at, 'sentAt', e.sent_at, 'notBefore', e.not_before) order by e.created_at), '[]')
        from automated_emails e where e.lead_id = l.id)
    ) as row
    from leads l
    where (p_lead is not null and l.id = p_lead)
       or (p_lead is null
        and not exists (select 1 from organizations o where o.id = l.org_id and o.is_demo)
        and (p_from is null or l.created_at >= (p_from::timestamp at time zone p_time_zone))
        and l.created_at < ((p_to + 1)::timestamp at time zone p_time_zone))
  ) x;
$$;

CREATE OR REPLACE FUNCTION public.fn_traffic_report(p_days integer, p_time_zone text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  with span as (
    select ((now() at time zone p_time_zone)::date - (p_days - 1)) as first_day, (now() at time zone p_time_zone)::date as last_day
  ),
  bounds as (select (first_day::timestamp at time zone p_time_zone) as since, first_day, last_day from span),
  views as (select v.* from page_views v, bounds b where v.viewed_at >= b.since),
  daily as (
    select d::date as day, count(distinct v.visit_id) as visitors, count(v.id) as views
    from bounds b
    cross join generate_series(b.first_day, b.last_day, interval '1 day') d
    left join views v on (v.viewed_at at time zone p_time_zone)::date = d::date
    group by d
  ),
  visitor_source as (
    select distinct on (visit_id) visit_id, source from views where source is not null order by visit_id, viewed_at, id
  ),
  sources as (
    select coalesce(s.source, 'Unknown') as source, count(*) as visitors
    from (select distinct visit_id from views) a left join visitor_source s using (visit_id)
    group by 1 order by 2 desc, 1 limit 10
  ),
  pages as (select path, count(distinct visit_id) as visitors, count(*) as views from views group by path order by 3 desc, 1 limit 10),
  period_leads as (
    select l.id, coalesce(l.first_source, 'Unknown') as source,
      exists (select 1 from call_bookings c where c.lead_id = l.id) as booked
    from leads l join organizations o on o.id = l.org_id, bounds b where l.created_at >= b.since and not o.is_demo
  ),
  lead_sources as (select source, count(*) as leads, count(*) filter (where booked) as booked from period_leads group by 1 order by 2 desc, 1 limit 10),
  period_calls as (select c.* from call_bookings c join organizations o on o.id = c.org_id, bounds b where c.created_at >= b.since and not o.is_demo)
  select jsonb_build_object(
    'visitors', (select count(distinct visit_id) from views),
    'views', (select count(*) from views),
    'leads', (select count(*) from period_leads),
    'leadsBooked', (select count(*) from period_leads where booked),
    'callsBooked', (select count(*) from period_calls),
    'callsCancelled', (select count(*) from period_calls where status = 'cancelled'),
    'trackingSince', (select min(viewed_at) from page_views),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'visitors', visitors, 'views', views) order by day), '[]') from daily),
    'sources', (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from sources s),
    'pages', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from pages p),
    'leadSources', (select coalesce(jsonb_agg(to_jsonb(ls)), '[]') from lead_sources ls)
  );
$function$;
