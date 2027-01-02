-- Stage 76: lists in Outreach, and AI connections that may build them. Additive only, safe to run twice.
-- Nothing here sends anything to anyone.

-- ====================================================================
-- 1. AI connections. Each has one working API key at a time (api_keys.connection_id).
-- ====================================================================
create table if not exists public.ai_connections (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  active boolean not null default true,
  per_minute integer not null default 60 check (per_minute between 1 and 600),
  per_day integer not null default 2000 check (per_day between 1 and 100000),
  warm_leads boolean not null default false,
  last_used_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.api_keys add column if not exists connection_id uuid references public.ai_connections (id) on delete cascade;
create unique index if not exists uq_api_keys_connection on public.api_keys (connection_id) where revoked_at is null;
alter table public.api_keys drop constraint if exists api_keys_permissions_check;
alter table public.api_keys add constraint api_keys_permissions_check check (permissions <@ array['read', 'write_records', 'write_notes', 'lists'] and cardinality(permissions) > 0);

-- Every call, in plain words. Never the key.
create table if not exists public.ai_calls (
  id uuid primary key default gen_random_uuid(),
  connection_id uuid not null references public.ai_connections (id) on delete cascade,
  at timestamptz not null default now(),
  way text not null check (way in ('api', 'mcp', 'post')),
  ok boolean not null,
  what text not null,
  people integer,
  message text,
  -- Who was refused and why, at most 500: a call can't hold more.
  refusals jsonb not null default '[]'
);
create index if not exists idx_ai_calls_recent on public.ai_calls (connection_id, at desc);
create table if not exists public.ai_connection_days (
  connection_id uuid not null references public.ai_connections (id) on delete cascade,
  day date not null,
  calls integer not null default 0,
  primary key (connection_id, day)
);

-- ====================================================================
-- 2. Lists
-- ====================================================================
alter table public.outreach_lists
  add column if not exists built_for text,
  add column if not exists built_by text not null default 'person' check (built_by in ('person', 'csv', 'apollo', 'webhook', 'api', 'ai')),
  add column if not exists built_by_name text,
  add column if not exists connection_id uuid references public.ai_connections (id) on delete set null,
  -- When an AI last made or added to it. Newer than reviewed_at: somebody should look.
  add column if not exists ai_added_at timestamptz,
  add column if not exists reviewed_at timestamptz,
  add column if not exists archived_at timestamptz,
  add column if not exists merged_into uuid references public.outreach_lists (id) on delete set null;
create index if not exists idx_outreach_lists_connection on public.outreach_lists (connection_id);

-- A person is stored once and can be on any number of lists. outreach_prospects.list_id is no longer used.
create table if not exists public.outreach_list_members (
  list_id uuid not null references public.outreach_lists (id) on delete cascade,
  prospect_id uuid not null references public.outreach_prospects (id) on delete cascade,
  -- Already in COMPASS when they were put on this list.
  was_known boolean not null default false,
  added_at timestamptz not null default now(),
  primary key (list_id, prospect_id)
);
create index if not exists idx_outreach_list_members_prospect on public.outreach_list_members (prospect_id, added_at);
insert into public.outreach_list_members (list_id, prospect_id, added_at)
select p.list_id, p.id, p.created_at from public.outreach_prospects p where p.list_id is not null on conflict do nothing;

-- How many of an import were here already and only joined the list.
alter table public.outreach_imports add column if not exists known integer not null default 0;

alter table public.outreach_prospects
  add column if not exists team_size text,
  add column if not exists facebook text,
  add column if not exists found_at text,
  add column if not exists why_fit text,
  add column if not exists extra jsonb not null default '{}',
  -- The AI that added them: only that one may change them.
  add column if not exists connection_id uuid references public.ai_connections (id) on delete set null;
alter table public.outreach_events drop constraint if exists outreach_events_kind_check;
alter table public.outreach_events add constraint outreach_events_kind_check check (kind in ('added', 'enrolled', 'removed', 'replied', 'opted_in', 'unsubscribed', 'bounced', 'complained', 'note'));

-- The list that put them in the campaign, and the one a lead came from: what the results are counted by.
alter table public.outreach_enrollments add column if not exists list_id uuid references public.outreach_lists (id) on delete set null;
create index if not exists idx_outreach_enrollments_list on public.outreach_enrollments (list_id);
create index if not exists idx_outreach_enrollments_prospect on public.outreach_enrollments (prospect_id);
create index if not exists idx_outreach_messages_enrollment on public.outreach_messages (enrollment_id);
alter table public.leads
  add column if not exists list_id uuid references public.outreach_lists (id) on delete set null,
  add column if not exists warm boolean not null default false;
create index if not exists idx_leads_list on public.leads (list_id) where list_id is not null;

do $$
declare t text;
begin
  foreach t in array array['ai_connections', 'ai_calls', 'ai_connection_days', 'outreach_list_members'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_staff_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.fn_is_verus_staff())', t || '_staff_read', t);
  end loop;
end $$;

-- ====================================================================
-- 3. Lists as the screens read them
-- ====================================================================
create or replace view public.v_list_names with (security_invoker = true) as
select l.id, l.name, case l.built_by when 'ai' then coalesce(c.name, l.built_by_name, 'An AI') when 'apollo' then 'Apollo' when 'csv' then 'An import' when 'webhook' then coalesce(l.built_by_name, 'A webhook') when 'api' then 'An API key' else coalesce(l.built_by_name, 'VERUS') end as builder
from public.outreach_lists l left join public.ai_connections c on c.id = l.connection_id;

create or replace function public.fn_list_line(p_list uuid) returns text language sql stable set search_path = public as $$
  select 'From the list ' || name || ', built by ' || case builder when 'An import' then 'an import' when 'An AI' then 'an AI' when 'A webhook' then 'a webhook' when 'An API key' then 'an API key' else builder end from v_list_names where id = p_list
$$;

create or replace view public.v_list_people with (security_invoker = true) as
select p.id, m.list_id, m.added_at, m.was_known, p.email, p.first_name, p.last_name, p.title, p.company, p.phone, p.industry, p.employee_count, p.team_size, p.city, p.state, p.website, p.linkedin, p.facebook,
  p.found_at, p.why_fit, p.extra, p.notes, p.connection_id, p.replied_at, p.opted_in_at, p.unsubscribed_at, p.bounced_at, p.complained_at,
  (p.unsubscribed_at is not null or p.bounced_at is not null or p.complained_at is not null or s.email is not null) as blocked,
  lower(concat_ws(' ', p.first_name, p.last_name, p.email, p.company, p.title, p.industry, p.city, p.state)) as search
from public.outreach_list_members m join public.outreach_prospects p on p.id = m.prospect_id left join public.email_stops s on s.email = p.email;

create or replace view public.v_outreach_lists with (security_invoker = true) as
select l.id, l.name, n.builder, l.built_by, l.built_for, l.connection_id, l.created_at, l.ai_added_at, l.reviewed_at, l.archived_at, l.merged_into,
  coalesce(c.people, 0) as people, coalesce(c.known, 0) as known, coalesce(c.people - c.known, 0) as new, coalesce(c.with_email, 0) as with_email, coalesce(c.with_phone, 0) as with_phone, coalesce(c.blocked, 0) as blocked,
  l.ai_added_at is not null and (l.reviewed_at is null or l.ai_added_at > l.reviewed_at) and l.archived_at is null as needs_review,
  case when l.archived_at is not null then 'archived' when exists (select 1 from public.outreach_enrollments e where e.list_id = l.id) then 'in_campaign' when l.reviewed_at is not null and coalesce(l.ai_added_at <= l.reviewed_at, true) then 'reviewed' else 'new' end as status,
  lower(concat_ws(' ', l.name, l.built_for)) as search
from public.outreach_lists l join public.v_list_names n on n.id = l.id
left join lateral (select count(*) as people, count(*) filter (where x.was_known) as known, count(*) filter (where x.email <> '') as with_email, count(*) filter (where x.phone <> '') as with_phone, count(*) filter (where x.blocked) as blocked from public.v_list_people x where x.list_id = l.id) c on true;

-- What is mostly on a list.
create or replace function public.fn_list_summary(p_list uuid) returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'types', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n) order by n desc, name), '[]') from (select min(industry) as name, count(*) as n from v_list_people where list_id = p_list and industry <> '' group by lower(industry) order by 2 desc, 1 limit 5) x),
    'states', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'n', n) order by n desc, name), '[]') from (select min(state) as name, count(*) as n from v_list_people where list_id = p_list and state <> '' group by lower(state) order by 2 desc, 1 limit 5) x))
$$;

-- ====================================================================
-- 4. Results by list and by AI connection
-- ====================================================================
-- An email, an answer or a lead belongs to the one list that led to it, so the lists never add up to more than there is.
-- `orgs` are the businesses behind the leads: Finance says what each one paid.
create or replace function public.fn_list_results() returns jsonb language sql stable set search_path = public as $$
  with en as (select e.id, e.list_id, e.campaign_id, e.prospect_id from outreach_enrollments e where e.list_id is not null),
  sent as (select en.list_id, count(*) filter (where m.sent_at is not null) as sent, count(*) filter (where m.delivered_at is not null) as delivered from en join outreach_messages m on m.enrollment_id = en.id group by 1),
  ev as (select en.list_id, count(distinct x.prospect_id) filter (where x.kind = 'replied') as replies, count(distinct x.prospect_id) filter (where x.kind = 'unsubscribed') as unsubscribes, count(distinct x.prospect_id) filter (where x.kind = 'opted_in') as opt_ins
    from en join outreach_events x on x.campaign_id = en.campaign_id and x.prospect_id = en.prospect_id group by 1),
  camp as (select list_id, jsonb_agg(name order by name) as names from (select distinct en.list_id, c.name from en join outreach_campaigns c on c.id = en.campaign_id) x group by 1),
  who as (select l.list_id, coalesce(l.person_id, l.id) as person, l.org_id, l.business_role = 'owner' and (l.review_reason is null or l.reviewed_at is not null)
      and not exists (select 1 from opportunities o where o.id = l.opportunity_id and o.stage = 'lost' and o.lost_reason ilike 'disqualified%') as owner
    from leads l join organizations g on g.id = l.org_id where l.list_id is not null and not g.is_demo),
  le as (select w.list_id, count(distinct w.person) as leads, count(distinct w.person) filter (where w.owner) as owners,
      count(distinct w.person) filter (where exists (select 1 from funnel_events f where f.person_id = w.person and f.step = 'call_booked')) as booked,
      count(distinct w.person) filter (where exists (select 1 from funnel_events f where f.person_id = w.person and f.step = 'client_won')) as clients, jsonb_agg(distinct w.org_id) as orgs
    from who w group by 1)
  select jsonb_build_object(
    'lists', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'builder', l.builder, 'connectionId', o.connection_id, 'archived', o.archived_at is not null,
        'people', (select count(*) from outreach_list_members m where m.list_id = l.id), 'campaigns', coalesce(camp.names, '[]'),
        'sent', coalesce(sent.sent, 0), 'delivered', coalesce(sent.delivered, 0), 'replies', coalesce(ev.replies, 0), 'unsubscribes', coalesce(ev.unsubscribes, 0), 'optIns', coalesce(ev.opt_ins, 0),
        'leads', coalesce(le.leads, 0), 'owners', coalesce(le.owners, 0), 'booked', coalesce(le.booked, 0), 'clients', coalesce(le.clients, 0), 'orgs', coalesce(le.orgs, '[]')) order by o.created_at desc, l.id), '[]')
      from v_list_names l join outreach_lists o on o.id = l.id left join sent on sent.list_id = l.id left join ev on ev.list_id = l.id left join camp on camp.list_id = l.id left join le on le.list_id = l.id),
    -- Someone on two lists of one AI is one person.
    'people', (select coalesce(jsonb_object_agg(connection_id, n), '{}') from (select o.connection_id, count(distinct m.prospect_id) as n from outreach_lists o join outreach_list_members m on m.list_id = o.id where o.connection_id is not null group by 1) x))
$$;

-- ====================================================================
-- 5. What the server asks the database to do in one go
-- ====================================================================
-- Puts people in a campaign. Anyone who is in one, or was in this one, is passed over.
create or replace function public.fn_outreach_enroll(p_campaign uuid, p_list uuid, p_prospects uuid[]) returns integer language plpgsql set search_path = public as $$
declare n integer;
begin
  with put as (
    insert into outreach_enrollments (campaign_id, prospect_id, list_id)
    -- Picked by hand: they count for the first list they were on.
    select p_campaign, x.id, coalesce(p_list, (select m.list_id from outreach_list_members m where m.prospect_id = x.id order by m.added_at, m.list_id limit 1)) from unnest(p_prospects) as x (id)
    on conflict do nothing returning prospect_id),
  told as (insert into outreach_events (prospect_id, campaign_id, kind) select prospect_id, p_campaign, 'enrolled' from put returning 1)
  select count(*) into n from told;
  return n;
end $$;

-- Fills in what we didn't know about people already here. Nothing on file is replaced.
create or replace function public.fn_outreach_fill(p_people jsonb) returns integer language plpgsql set search_path = public as $$
declare n integer;
begin
  update outreach_prospects p set
    first_name = coalesce(p.first_name, x.first_name), last_name = coalesce(p.last_name, x.last_name), title = coalesce(p.title, x.title), company = coalesce(p.company, x.company), phone = coalesce(p.phone, x.phone),
    industry = coalesce(p.industry, x.industry), employee_count = coalesce(p.employee_count, x.employee_count), team_size = coalesce(p.team_size, x.team_size), city = coalesce(p.city, x.city), state = coalesce(p.state, x.state),
    website = coalesce(p.website, x.website), linkedin = coalesce(p.linkedin, x.linkedin), facebook = coalesce(p.facebook, x.facebook), found_at = coalesce(p.found_at, x.found_at), why_fit = coalesce(p.why_fit, x.why_fit),
    extra = coalesce(x.extra, '{}') || p.extra
  from jsonb_to_recordset(p_people) as x (email text, first_name text, last_name text, title text, company text, phone text, industry text, employee_count integer, team_size text, city text, state text, website text, linkedin text, facebook text, found_at text, why_fit text, extra jsonb)
  where p.email = x.email;
  get diagnostics n = row_count;
  return n;
end $$;

-- Everyone on one list joins another, with the campaigns and leads that came from it, so no result is lost or counted twice. The emptied list stays, archived.
create or replace function public.fn_list_merge(p_from uuid, p_into uuid) returns integer language plpgsql set search_path = public as $$
declare n integer;
begin
  if p_from = p_into then return 0; end if;
  insert into outreach_list_members (list_id, prospect_id, was_known, added_at) select p_into, prospect_id, was_known, added_at from outreach_list_members where list_id = p_from on conflict do nothing;
  get diagnostics n = row_count;
  delete from outreach_list_members where list_id = p_from;
  update outreach_enrollments set list_id = p_into where list_id = p_from;
  update leads set list_id = p_into where list_id = p_from;
  update outreach_imports set list_id = p_into where list_id = p_from;
  update outreach_lists set archived_at = now(), merged_into = p_into where id = p_from;
  return n;
end $$;

-- One call more today. Answers how many that makes.
create or replace function public.fn_ai_count(p_connection uuid, p_day date) returns integer language sql set search_path = public as $$
  insert into ai_connection_days (connection_id, day, calls) values (p_connection, p_day, 1)
  on conflict (connection_id, day) do update set calls = ai_connection_days.calls + 1 returning calls
$$;

create or replace function public.fn_business_key(p_name text) returns text language sql immutable set search_path = public as $$
  select nullif(regexp_replace(regexp_replace(regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9 ]', '', 'g'), '( (llc|inc|incorporated|co|corp|corporation|company|ltd|lp|llp|pllc))+ *$', ''), ' +', '', 'g'), '')
$$;
create or replace function public.fn_web_key(p_url text) returns text language sql immutable set search_path = public as $$
  select case when h like '%.%' and h !~ '(facebook|instagram|linkedin|google|yelp)\.' then h end from (select split_part(split_part(regexp_replace(lower(trim(coalesce(p_url, ''))), '^(https?://)?(www\.)?', ''), '/', 1), '?', 1) as h) x
$$;
-- Whether a person or a business is in COMPASS. Yes or no, and never as what.
create or replace function public.fn_ai_known(p_asked jsonb) returns jsonb language sql stable set search_path = public as $$
  with a as (select (o - 1)::int as i, lower(trim(v ->> 'email')) as email, case when length(regexp_replace(v ->> 'phone', '\D', '', 'g')) >= 10 then right(regexp_replace(v ->> 'phone', '\D', '', 'g'), 10) end as phone, fn_business_key(v ->> 'business_name') as business, fn_web_key(v ->> 'website') as web
    from jsonb_array_elements(p_asked) with ordinality as t (v, o)),
  mails as (select email from outreach_prospects union select email from leads union select lower(trim(email)) from contacts union select email from email_stops),
  phones as (select right(regexp_replace(phone, '\D', '', 'g'), 10) as phone from outreach_prospects where phone is not null union select right(regexp_replace(phone, '\D', '', 'g'), 10) from contacts where phone is not null),
  names as (select fn_business_key(name) as business from organizations union select fn_business_key(company) from outreach_prospects),
  webs as (select fn_web_key(website) as web from organizations union select fn_web_key(website) from outreach_prospects),
  stops as (select email from email_stops union select email from outreach_prospects where unsubscribed_at is not null or bounced_at is not null or complained_at is not null)
  select coalesce(jsonb_agg(jsonb_build_object(
    'person_known', a.email in (select email from mails where email is not null) is true or a.phone in (select phone from phones where length(phone) = 10) is true,
    'business_known', a.business in (select business from names where business is not null) is true or a.web in (select web from webs where web is not null) is true,
    'do_not_contact', a.email in (select email from stops where email is not null) is true) order by a.i), '[]') from a
$$;

do $$
declare f text;
begin
  foreach f in array array['fn_list_results()', 'fn_outreach_enroll(uuid, uuid, uuid[])', 'fn_outreach_fill(jsonb)', 'fn_list_merge(uuid, uuid)', 'fn_ai_count(uuid, date)', 'fn_ai_known(jsonb)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;

-- ====================================================================
-- 6. Where a list shows on everything that came from it
-- ====================================================================
-- As in 0081, with the list a business came from, and whether an AI added it as a warm lead.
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
  o.pain_points as hurts, f.created_at as started_at,
  public.fn_list_line(l.list_id) as from_list, coalesce(l.warm, false) as warm
from public.organizations g
left join lateral (select * from public.opportunities x where x.org_id = g.id order by case x.stage when 'lost' then 2 when 'nurture' then 1 else 0 end, x.created_at desc, x.id limit 1) o on true
left join lateral (select * from public.leads x where x.org_id = g.id order by x.created_at desc, x.id limit 1) l on true
left join lateral (select * from public.contacts x where x.org_id = g.id order by x.is_primary desc, x.created_at, x.id limit 1) c on true
left join lateral (select round(x.enterprise_score) as score, x.completed_at from public.assessments x where x.org_id = g.id and x.status = 'completed' order by x.completed_at desc, x.id limit 1) a on true
left join lateral (select x.id, x.first_source, x.business_type, x.business_type_other, x.created_at from public.form_starts x where x.org_id = g.id and x.finished_at is null order by x.created_at desc, x.id limit 1) f on true;

-- As in 0081, with the list.
create or replace view public.v_timeline with (security_invoker = true) as
select i.id, i.org_id, i.at, i.kind, case when i.kind <> 'call' then i.subject end as title, i.body, i.sender as who, i.call_id, null::timestamptz as about, i.status, i.error, false as owner_only
from public.v_thread_items i where i.org_id is not null
union all
select 'f' || l.id, l.org_id, l.created_at, 'form', case l.origin when 'quick_scan' then 'Started the free assessment' when 'booking' then 'Booked from the booking page' when 'chat' then 'Left their details in the website chat'
    when 'call' then 'Phoned for the first time' when 'webhook' then 'Sent in by another system' when 'api' then case when l.warm then 'Added as a warm lead by ' || coalesce(l.first_source, 'an AI') else 'Added with an API key' end else 'Filled in the form' end,
  case when l.warm then public.fn_list_line(l.list_id) || '.' when l.utm_source = 'outreach' then concat_ws('. ', public.fn_list_line(l.list_id), 'Came from an outreach email', 'Campaign: ' || coalesce((select x.name from public.outreach_campaigns x where x.slug = l.utm_campaign limit 1), nullif(l.utm_campaign, '')))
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

-- As in 0081, with lists an AI made that nobody has looked at.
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
-- An AI made this list, or added to it after it was looked at.
select 'list:' || l.id, 6, 'list', null, l.builder || ': ' || l.name, l.id::text, l.ai_added_at, l.people || case when l.reviewed_at is null then ':new' else ':more' end
from public.v_outreach_lists l where l.needs_review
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
select n.id, case n.kind when 'call' then 1 when 'callback' then 1 when 'reply' then 2 when 'lead' then 3 when 'followup' then 4 when 'proposal' then 5 when 'payment' then 6 when 'ticket' then 2 when 'review' then 7 when 'list' then 7 when 'task' then 8 when 'unbilled' then 9 else 10 end as rank,
  n.kind, n.org_id, n.name, n.ref, n.at, n.extra,
  -- The newest lead first; of anything else, the one that has waited longest.
  case when n.kind = 'lead' then -extract(epoch from n.at) else extract(epoch from n.at) end as sort
from n;

-- As in 0081, with the list each person came from.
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
        'list', (select jsonb_build_object('id', x.id, 'name', x.name, 'builder', x.builder) from leads l join v_list_names x on x.id = l.list_id where l.person_id = p.person_id order by l.created_at limit 1),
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

notify pgrst, 'reload schema';
