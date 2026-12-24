-- Stage 54 — the COMPASS Marketing section: ad attribution, funnel events,
-- a read-only mirror of the Meta ad account, and the watch list.
-- Additive only.
--
-- RLS: as in 0063/0064, every table is STAFF-ONLY READ with NO write policy
-- (all writes are server-side with the admin client). marketing_secrets has
-- no policy at all: only the server can read it.

-- ---------- attribution on visits and leads ----------
alter table public.page_views add column fbclid text;
alter table public.leads
  add column utm_content text,
  add column utm_term text,
  add column fbclid text,
  add column person_id uuid;
create index idx_leads_person on public.leads(person_id);
create index idx_leads_visit on public.leads(visit_id);

-- One row per person, holding what their FIRST visit said about where they
-- came from. The id is the anonymous visit id until and unless the same
-- person is known by another one (see fn_funnel_reconcile). No names here.
create table public.funnel_people (
  person_id uuid primary key,
  first_seen_at timestamptz not null default now(),
  landing_page text,
  source text,
  referrer text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  fbclid text
);

-- One row per person per step (per question for question_answered).
create table public.funnel_events (
  id bigint generated always as identity primary key,
  person_id uuid not null references public.funnel_people(person_id) on delete cascade,
  lead_id uuid references public.leads(id) on delete cascade,
  step text not null check (step in (
    'landing_viewed', 'form_submitted', 'assessment_started', 'question_answered', 'assessment_finished', 'result_viewed',
    'booking_clicked', 'call_booked', 'call_held', 'call_no_show', 'proposal_created', 'proposal_accepted', 'client_won')),
  question_number smallint not null default 0 check (question_number between 0 and 100), -- 0 for every step but question_answered
  answer_value smallint check (answer_value between 0 and 3), -- null = "doesn't apply to my business"
  score integer,
  band text,
  occurred_at timestamptz not null default now(),
  backfilled boolean not null default false, -- worked out from older records when Stage 54 went live
  constraint funnel_events_once unique (person_id, step, question_number)
);
create index idx_funnel_events_occurred on public.funnel_events(occurred_at);
create index idx_funnel_events_lead on public.funnel_events(lead_id);

-- ---------- settings ----------
create table public.marketing_settings (
  id integer primary key default 1 check (id = 1),
  meta_ad_account_id text not null default '1791208612174760' check (meta_ad_account_id ~ '^\d{5,20}$'),
  meta_account_name text,
  meta_currency text,
  meta_time_zone text,
  meta_key_saved_at timestamptz, -- null = no key
  watch_spend_dollars numeric(10, 2) not null default 60 check (watch_spend_dollars > 0),
  watch_booking_hours integer not null default 24 check (watch_booking_hours between 1 and 336),
  tracking_started_at timestamptz not null default now(), -- when live funnel tracking began
  updated_at timestamptz not null default now()
);
insert into public.marketing_settings (id) values (1);
create trigger trg_marketing_settings_updated_at before update on public.marketing_settings
  for each row execute function public.fn_set_updated_at();

create table public.marketing_secrets (
  name text primary key,
  ciphertext text not null, -- encrypted by the server before it gets here
  updated_at timestamptz not null default now()
);

-- ---------- Meta mirror (read from Meta, never written back) ----------
create table public.meta_campaigns (
  id text primary key,
  account_id text not null,
  name text not null,
  status text,
  created_time timestamptz,
  auto_included boolean not null default false, -- an ad points at our site, or the name starts with VOP
  included_override boolean, -- the tick box in Settings, once someone has used it
  included boolean generated always as (coalesce(included_override, auto_included)) stored,
  synced_from date, -- daily figures are complete from here...
  synced_to date,   -- ...to here
  last_seen_at timestamptz not null default now()
);
create table public.meta_ad_sets (
  id text primary key,
  campaign_id text not null references public.meta_campaigns(id) on delete cascade,
  name text not null,
  status text
);
create index idx_meta_ad_sets_campaign on public.meta_ad_sets(campaign_id);
create table public.meta_ads (
  id text primary key,
  ad_set_id text not null references public.meta_ad_sets(id) on delete cascade,
  campaign_id text not null references public.meta_campaigns(id) on delete cascade,
  name text not null,
  status text,
  thumbnail_url text
);
create index idx_meta_ads_campaign on public.meta_ads(campaign_id);
create index idx_meta_ads_ad_set on public.meta_ads(ad_set_id);
create table public.meta_ad_daily (
  ad_id text not null references public.meta_ads(id) on delete cascade,
  day date not null, -- in the ad account's own time zone
  spend numeric(12, 2) not null default 0,
  impressions integer not null default 0,
  clicks integer not null default 0,
  link_clicks integer not null default 0,
  ctr numeric(10, 4),
  cpc numeric(12, 4),
  meta_leads integer not null default 0,
  primary key (ad_id, day)
);
create index idx_meta_ad_daily_day on public.meta_ad_daily(day);
create table public.meta_sync_runs (
  id uuid primary key default gen_random_uuid(),
  trigger text not null check (trigger in ('schedule', 'manual')),
  status text not null default 'running' check (status in ('running', 'success', 'error')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  campaigns_synced integer,
  ads_synced integer,
  error text
);
create index idx_meta_sync_runs_started on public.meta_sync_runs(started_at desc);

-- ---------- watch list ----------
create table public.marketing_flags (
  id uuid primary key default gen_random_uuid(),
  item_key text not null, -- rule plus what it is about, e.g. "ad_no_leads:1202..."
  rule text not null check (rule in ('ad_no_leads', 'ad_costly_leads', 'funnel_drop', 'lead_not_booked', 'meta_sync')),
  lead_id uuid references public.leads(id) on delete cascade,
  title text not null,
  detail text not null, -- what happened, then the recommended action
  opened_at timestamptz not null default now(),
  cleared_at timestamptz,
  emailed_at timestamptz,
  email_error text
);
create unique index idx_marketing_flags_open on public.marketing_flags(item_key) where cleared_at is null;
create index idx_marketing_flags_item on public.marketing_flags(item_key, opened_at desc);
create index idx_marketing_flags_lead on public.marketing_flags(lead_id);

-- ---------- RLS ----------
do $$
declare t text;
begin
  foreach t in array array['funnel_people', 'funnel_events', 'marketing_settings', 'marketing_secrets', 'meta_campaigns', 'meta_ad_sets', 'meta_ads', 'meta_ad_daily', 'meta_sync_runs', 'marketing_flags'] loop
    execute format('alter table public.%I enable row level security', t);
    if t <> 'marketing_secrets' then
      execute format('create policy %I on public.%I for select to authenticated using (public.fn_is_verus_staff())', t || '_staff_read', t);
    end if;
  end loop;
end $$;
revoke all on public.marketing_secrets from anon, authenticated;

-- ---------- funnel events that come from our own records ----------
-- Safe to run any number of times: each step is written once per person.
-- Runs right after a form, an assessment or a booking, and every five
-- minutes for the rest (calls held, proposals, new clients).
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
    select person_id into v_person from leads where email = r.email and person_id is not null order by created_at limit 1;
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
revoke all on function public.fn_funnel_reconcile(boolean) from public, anon, authenticated;
grant execute on function public.fn_funnel_reconcile(boolean) to service_role;

-- ---------- everything the Marketing screens count, in one read ----------
-- Runs as the caller, so the staff-only policies decide what it can see.
-- Visitors who did nothing further are counted here; everyone who took a
-- later step in the period comes back as one row with their steps.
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
revoke all on function public.fn_marketing_report(date, date, text) from public, anon;
grant execute on function public.fn_marketing_report(date, date, text) to authenticated, service_role;

-- ---------- the Leads screen ----------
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
        and (p_from is null or l.created_at >= (p_from::timestamp at time zone p_time_zone))
        and l.created_at < ((p_to + 1)::timestamp at time zone p_time_zone))
  ) x;
$$;
revoke all on function public.fn_marketing_leads(date, date, text, uuid) from public, anon;
grant execute on function public.fn_marketing_leads(date, date, text, uuid) to authenticated, service_role;

-- ---------- backfill from what is already on record ----------
insert into public.funnel_people (person_id, first_seen_at, landing_page, source, referrer, utm_source, utm_medium, utm_campaign, utm_content, utm_term)
select distinct on (visit_id) visit_id, viewed_at, path, source, referrer, utm_source, utm_medium, utm_campaign, utm_content, utm_term
from public.page_views where source is not null order by visit_id, viewed_at, id;
insert into public.funnel_people (person_id, first_seen_at, landing_page)
select distinct on (visit_id) visit_id, viewed_at, path from public.page_views order by visit_id, viewed_at, id
on conflict do nothing;
insert into public.funnel_events (person_id, step, occurred_at, backfilled)
select visit_id, 'landing_viewed', min(viewed_at), true from public.page_views group by visit_id;
update public.leads l set utm_content = p.utm_content, utm_term = p.utm_term from public.funnel_people p where p.person_id = l.visit_id;
select public.fn_funnel_reconcile(true);
