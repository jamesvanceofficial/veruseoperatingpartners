-- Stage 62 — business type and website on every lead, repeat forms, and the review step.
-- Additive only. Safe to run twice.

-- 1. What kind of business, and its website or Facebook page. The company keeps them in its own industry and website fields.
alter table public.leads
  add column if not exists business_type text check (business_type in ('construction', 'home_services', 'field_services', 'security', 'transportation', 'healthcare', 'professional', 'real_estate', 'retail', 'manufacturing', 'restaurant', 'other')),
  add column if not exists business_type_other text,
  add column if not exists website text,
  -- The last ten digits of the phone on the form, to recognize someone who writes again.
  add column if not exists phone_key text,
  -- Why this lead waits for a decision by staff, and when it was decided. Reason without a date: still waiting, and it gets no email.
  add column if not exists review_reason text,
  add column if not exists reviewed_at timestamptz;
create index if not exists idx_leads_phone_key on public.leads (phone_key);
create index if not exists idx_leads_review on public.leads (opportunity_id) where review_reason is not null and reviewed_at is null;

update public.leads l set phone_key = right(regexp_replace(c.phone, '\D', '', 'g'), 10)
  from public.contacts c
  where c.id = l.contact_id and l.phone_key is null and length(regexp_replace(coalesce(c.phone, ''), '\D', '', 'g')) >= 10;

-- 2. A form sent by someone who is already a lead: kept beside that lead instead of becoming a second one.
create table if not exists public.lead_submissions (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  -- Lets this one browser go on to the free assessment. It is never the lead's own private link.
  token text not null unique,
  origin text not null check (origin in ('contact_form', 'quick_scan')),
  full_name text not null,
  company_name text not null,
  email text not null,
  phone text,
  business_role text check (business_role in ('owner', 'manager', 'employee', 'none')),
  team_size text check (team_size in ('1', '2-5', '6-20', '21-50', '51+')),
  business_type text check (business_type in ('construction', 'home_services', 'field_services', 'security', 'transportation', 'healthcare', 'professional', 'real_estate', 'retail', 'manufacturing', 'restaurant', 'other')),
  business_type_other text,
  website text,
  message text,
  visit_id uuid,
  created_at timestamptz not null default now()
);
create index if not exists idx_lead_submissions_lead on public.lead_submissions (lead_id, created_at);
create index if not exists idx_lead_submissions_visit on public.lead_submissions (visit_id);
alter table public.lead_submissions enable row level security;
drop policy if exists lead_submissions_staff_read on public.lead_submissions;
create policy lead_submissions_staff_read on public.lead_submissions for select to authenticated using (public.fn_is_verus_staff());

-- 3. Marketing: the new answers, repeat forms, and leads waiting for review. Otherwise unchanged from 0069.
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
    select e.day, p.utm_campaign, p.utm_content, p.utm_term, count(*) as n
    from ev e join funnel_people p using (person_id) where e.step = 'landing_viewed' group by 1, 2, 3, 4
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
    'visitors', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'utmCampaign', utm_campaign, 'utmContent', utm_content, 'utmTerm', utm_term, 'n', n)), '[]') from visitors),
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.person_id, 'utmCampaign', fp.utm_campaign, 'utmContent', fp.utm_content, 'utmTerm', fp.utm_term, 'steps', coalesce(p.steps, '{}'), 'answers', p.answers, 'score', p.score, 'band', p.band,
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
      'source', l.first_source, 'utmSource', l.utm_source, 'utmCampaign', l.utm_campaign, 'utmContent', l.utm_content, 'utmTerm', l.utm_term,
      'role', l.business_role, 'teamSize', l.team_size, 'requalifiedAt', l.requalified_at,
      'businessType', l.business_type, 'businessTypeOther', l.business_type_other, 'website', l.website,
      'reviewReason', case when l.reviewed_at is null then l.review_reason end,
      'again', (
        select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'name', s.full_name, 'company', s.company_name, 'email', s.email, 'phone', s.phone, 'role', s.business_role, 'teamSize', s.team_size,
          'businessType', s.business_type, 'businessTypeOther', s.business_type_other, 'website', s.website, 'message', s.message, 'createdAt', s.created_at) order by s.created_at desc), '[]')
        from lead_submissions s where s.lead_id = l.id),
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
