-- Stage 77: a prospect needs a phone number or an email address, or both. Additive only, safe to run twice.
-- Nothing here calls, texts or emails anyone.

-- ====================================================================
-- 1. Phone numbers: one clean form, "+" with the country code
-- ====================================================================
-- null: it can't be read as a number. Ten digits are American; anything else needs its country code.
create or replace function public.fn_phone_clean(p_phone text) returns text language sql immutable set search_path = public as $$
  select case when p_phone ~ '^\s*\+' and length(d) between 8 and 15 then '+' || d when length(d) = 10 then '+1' || d when length(d) = 11 and d like '1%' then '+' || d end
  from (select regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') as d) x
$$;
-- As people write it: (662) 475-7196
create or replace function public.fn_phone_show(p_phone text) returns text language sql immutable set search_path = public as $$
  select case when p_phone ~ '^\+1\d{10}$' then '(' || substr(p_phone, 3, 3) || ') ' || substr(p_phone, 6, 3) || '-' || substr(p_phone, 9) else p_phone end
$$;

alter table public.outreach_prospects alter column email drop not null;
alter table public.outreach_prospects
  -- Two records that turned out to be one person: this one is kept only so its old links and addresses still work.
  add column if not exists merged_into uuid references public.outreach_prospects (id) on delete cascade,
  -- Their phone number also belongs to this other person. For a person at VERUS to sort out.
  add column if not exists phone_of uuid references public.outreach_prospects (id) on delete set null,
  add column if not exists not_a_fit_at timestamptz,
  add column if not exists not_a_fit_reason text,
  -- What was written down during a call, before they are a lead.
  add column if not exists call_notes jsonb;
update public.outreach_prospects set extra = extra || jsonb_build_object('Phone number not used', phone) where phone is not null and public.fn_phone_clean(phone) is null;
update public.outreach_prospects set phone = public.fn_phone_clean(phone) where phone is distinct from public.fn_phone_clean(phone);
alter table public.outreach_prospects drop constraint if exists outreach_prospects_phone_check;
alter table public.outreach_prospects add constraint outreach_prospects_phone_check check (phone ~ '^\+[0-9]{8,15}$');
alter table public.outreach_prospects drop constraint if exists outreach_prospects_reachable_check;
alter table public.outreach_prospects add constraint outreach_prospects_reachable_check check (email is not null or phone is not null or merged_into is not null);
-- Two people at one office may share its number, each with an address of their own. Somebody known only by a number is there once.
alter table public.outreach_prospects add column if not exists solo_phone text generated always as (case when email is null and merged_into is null then phone end) stored;
create unique index if not exists uq_outreach_prospects_solo_phone on public.outreach_prospects (solo_phone);
create index if not exists idx_outreach_prospects_phone on public.outreach_prospects (phone) where phone is not null;
create index if not exists idx_outreach_prospects_merged on public.outreach_prospects (merged_into) where merged_into is not null;

-- Numbers that are never called again, whatever list they arrive on.
create table if not exists public.call_stops (
  phone text primary key check (phone ~ '^\+[0-9]{8,15}$'),
  reason text not null default 'do_not_call' check (reason in ('do_not_call', 'not_a_fit')),
  prospect_id uuid references public.outreach_prospects (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
do $$
declare t text;
begin
  foreach t in array array['call_stops'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('drop policy if exists %I on public.%I', t || '_staff_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.fn_is_verus_staff())', t || '_staff_read', t);
  end loop;
end $$;

-- A call to somebody on a list, before they are a business in COMPASS.
alter table public.calls
  add column if not exists prospect_id uuid references public.outreach_prospects (id) on delete cascade,
  add column if not exists list_id uuid references public.outreach_lists (id) on delete set null;
create index if not exists idx_calls_prospect on public.calls (prospect_id, outcome_at desc) where prospect_id is not null;
create index if not exists idx_calls_list on public.calls (list_id) where list_id is not null;
alter table public.calls drop constraint if exists calls_outcome_check;
alter table public.calls add constraint calls_outcome_check check (outcome in ('booked', 'call_back', 'no_answer', 'not_a_fit', 'do_not_call'));
alter table public.outreach_events drop constraint if exists outreach_events_kind_check;
alter table public.outreach_events add constraint outreach_events_kind_check check (kind in ('added', 'enrolled', 'removed', 'replied', 'opted_in', 'unsubscribed', 'bounced', 'complained', 'note', 'called', 'do_not_call', 'not_a_fit', 'merged'));
-- Somebody typed them in by hand.
alter table public.outreach_imports drop constraint if exists outreach_imports_source_check;
alter table public.outreach_imports add constraint outreach_imports_source_check check (source in ('csv', 'apollo', 'webhook', 'api', 'person'));

-- ====================================================================
-- 2. Lists as the screens read them
-- ====================================================================
-- As in 0082, with who can be emailed and who can be called. `blocked`: neither. A bounce ends only the emails.
create or replace view public.v_list_people with (security_invoker = true) as
select p.id, m.list_id, m.added_at, m.was_known, p.email, p.first_name, p.last_name, p.title, p.company, p.phone, p.industry, p.employee_count, p.team_size, p.city, p.state, p.website, p.linkedin, p.facebook,
  p.found_at, p.why_fit, p.extra, p.notes, p.connection_id, p.replied_at, p.opted_in_at, p.unsubscribed_at, p.bounced_at, p.complained_at,
  not (w.can_email or w.can_call) as blocked,
  lower(concat_ws(' ', p.first_name, p.last_name, p.email, p.company, p.title, p.industry, p.city, p.state, p.phone, public.fn_phone_show(p.phone), replace(replace(public.fn_phone_show(p.phone), '(', ''), ') ', '-'))) as search,
  w.can_email, w.can_call, p.not_a_fit_at, c.reason as call_stop, p.lead_id, l.org_id as lead_org_id
from public.outreach_list_members m join public.outreach_prospects p on p.id = m.prospect_id left join public.email_stops s on s.email = p.email left join public.call_stops c on c.phone = p.phone left join public.leads l on l.id = p.lead_id
cross join lateral (select p.unsubscribed_at is null and p.complained_at is null and p.not_a_fit_at is null as may) a
cross join lateral (select a.may and p.email is not null and p.bounced_at is null and s.email is null as can_email, a.may and p.phone is not null and c.phone is null and (s.email is null or s.reason = 'bounced') as can_call) w;

create or replace view public.v_outreach_lists with (security_invoker = true) as
select l.id, l.name, n.builder, l.built_by, l.built_for, l.connection_id, l.created_at, l.ai_added_at, l.reviewed_at, l.archived_at, l.merged_into,
  coalesce(c.people, 0) as people, coalesce(c.known, 0) as known, coalesce(c.people - c.known, 0) as new, coalesce(c.with_email, 0) as with_email, coalesce(c.with_phone, 0) as with_phone, coalesce(c.blocked, 0) as blocked,
  l.ai_added_at is not null and (l.reviewed_at is null or l.ai_added_at > l.reviewed_at) and l.archived_at is null as needs_review,
  case when l.archived_at is not null then 'archived' when exists (select 1 from public.outreach_enrollments e where e.list_id = l.id) then 'in_campaign' when l.reviewed_at is not null and coalesce(l.ai_added_at <= l.reviewed_at, true) then 'reviewed' else 'new' end as status,
  lower(concat_ws(' ', l.name, l.built_for)) as search,
  coalesce(c.can_email, 0) as can_email, coalesce(c.can_call, 0) as can_call, coalesce(c.both_ways, 0) as both_ways, coalesce(c.phone_only, 0) as phone_only
from public.outreach_lists l join public.v_list_names n on n.id = l.id
left join lateral (select count(*) as people, count(*) filter (where x.was_known) as known, count(*) filter (where x.email <> '') as with_email, count(*) filter (where x.phone <> '') as with_phone, count(*) filter (where x.blocked) as blocked,
    count(*) filter (where x.can_email) as can_email, count(*) filter (where x.can_call) as can_call, count(*) filter (where x.can_email and x.can_call) as both_ways, count(*) filter (where x.email is null) as phone_only
  from public.v_list_people x where x.list_id = l.id) c on true;

-- The people on a list who can be called, with what came of it last. `tries`: unanswered calls since something did.
create or replace view public.v_call_list with (security_invoker = true) as
select x.id, x.list_id, x.added_at, x.first_name, x.last_name, x.company, x.title, x.industry, x.phone, x.email, x.city, x.state, x.why_fit, x.search, x.lead_id, x.lead_org_id, k.outcome, k.outcome_at, k.call_back_at, coalesce(t.tries, 0) as tries
from public.v_list_people x
left join lateral (select c.outcome, c.outcome_at, c.call_back_at from public.calls c where c.prospect_id = x.id and c.outcome is not null order by c.outcome_at desc, c.id limit 1) k on true
left join lateral (select count(*) as tries from public.calls c where c.prospect_id = x.id and c.outcome = 'no_answer' and c.outcome_at > coalesce((select max(d.outcome_at) from public.calls d where d.prospect_id = x.id and d.outcome <> 'no_answer'), '-infinity')) t on true
where x.can_call;

-- ====================================================================
-- 3. Results by list, as in 0082, with the calls
-- ====================================================================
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
    from who w group by 1),
  -- Calls to people on a list: made, somebody talked to, and a walkthrough booked. A call that never left our side isn't one.
  ca as (select c.list_id, count(*) as calls, count(*) filter (where c.outcome in ('booked', 'call_back', 'not_a_fit', 'do_not_call') or (c.outcome is null and c.status = 'completed')) as reached, count(*) filter (where c.outcome = 'booked') as walkthroughs
    from calls c where c.list_id is not null and (c.outcome is not null or c.status in ('completed', 'no_answer', 'busy')) group by 1)
  select jsonb_build_object(
    'lists', (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'builder', l.builder, 'connectionId', o.connection_id, 'archived', o.archived_at is not null,
        'people', (select count(*) from outreach_list_members m where m.list_id = l.id), 'campaigns', coalesce(camp.names, '[]'),
        'sent', coalesce(sent.sent, 0), 'delivered', coalesce(sent.delivered, 0), 'replies', coalesce(ev.replies, 0), 'unsubscribes', coalesce(ev.unsubscribes, 0), 'optIns', coalesce(ev.opt_ins, 0),
        'leads', coalesce(le.leads, 0), 'owners', coalesce(le.owners, 0), 'booked', coalesce(le.booked, 0), 'clients', coalesce(le.clients, 0), 'calls', coalesce(ca.calls, 0), 'reached', coalesce(ca.reached, 0), 'walkthroughs', coalesce(ca.walkthroughs, 0), 'orgs', coalesce(le.orgs, '[]')) order by o.created_at desc, l.id), '[]')
      from v_list_names l join outreach_lists o on o.id = l.id left join sent on sent.list_id = l.id left join ev on ev.list_id = l.id left join camp on camp.list_id = l.id left join le on le.list_id = l.id left join ca on ca.list_id = l.id),
    -- Someone on two lists of one AI is one person.
    'people', (select coalesce(jsonb_object_agg(connection_id, n), '{}') from (select o.connection_id, count(distinct m.prospect_id) as n from outreach_lists o join outreach_list_members m on m.list_id = o.id where o.connection_id is not null group by 1) x))
$$;

-- ====================================================================
-- 4. What the server asks the database to do in one go
-- ====================================================================
-- As in 0082. Nobody without an email address gets into an email campaign.
create or replace function public.fn_outreach_enroll(p_campaign uuid, p_list uuid, p_prospects uuid[]) returns integer language plpgsql set search_path = public as $$
declare n integer;
begin
  with put as (
    insert into outreach_enrollments (campaign_id, prospect_id, list_id)
    -- Picked by hand: they count for the first list they were on.
    select p_campaign, x.id, coalesce(p_list, (select m.list_id from outreach_list_members m where m.prospect_id = x.id order by m.added_at, m.list_id limit 1)) from unnest(p_prospects) as x (id)
    join outreach_prospects p on p.id = x.id and p.email is not null and p.merged_into is null
    on conflict do nothing returning prospect_id),
  told as (insert into outreach_events (prospect_id, campaign_id, kind) select prospect_id, p_campaign, 'enrolled' from put returning 1)
  select count(*) into n from told;
  return n;
end $$;

-- As in 0082, with the calls.
create or replace function public.fn_list_merge(p_from uuid, p_into uuid) returns integer language plpgsql set search_path = public as $$
declare n integer;
begin
  if p_from = p_into then return 0; end if;
  insert into outreach_list_members (list_id, prospect_id, was_known, added_at) select p_into, prospect_id, was_known, added_at from outreach_list_members where list_id = p_from on conflict do nothing;
  get diagnostics n = row_count;
  delete from outreach_list_members where list_id = p_from;
  update outreach_enrollments set list_id = p_into where list_id = p_from;
  update calls set list_id = p_into where list_id = p_from;
  update leads set list_id = p_into where list_id = p_from;
  update outreach_imports set list_id = p_into where list_id = p_from;
  update outreach_lists set archived_at = now(), merged_into = p_into where id = p_from;
  return n;
end $$;

-- Who these people are to COMPASS, by email and by phone number. One answer for each one asked about, in order.
create or replace function public.fn_outreach_match(p_asked jsonb) returns jsonb language sql stable set search_path = public as $$
  with a as materialized (select o::int as i, nullif(lower(trim(v ->> 'email')), '') as email, nullif(v ->> 'phone', '') as phone from jsonb_array_elements(p_asked) with ordinality as t (v, o)),
  mails as (select k.email, case when k.why = 'stopped' and exists (select 1 from email_stops s where s.email = k.email and s.reason = 'bounced') then 'bounced' else k.why end as why
    from fn_outreach_known(array(select distinct email from a where email is not null)) k),
  asked as materialized (select distinct phone from a where phone is not null),
  orgs as (select c.org_id, fn_phone_clean(c.phone) as phone from contacts c where c.phone is not null union select g.id, fn_phone_clean(g.phone) from organizations g where g.phone is not null),
  found as (
    select s.phone, 'disqualified' as why, 2 as rank from asked q join call_stops s using (phone) where s.reason = 'not_a_fit'
    union all select p.phone, 'stopped', 1 from asked q join outreach_prospects p using (phone) where p.unsubscribed_at is not null or p.complained_at is not null
    union all select q.phone, case when o.stage = 'lost' and o.lost_reason ilike 'disqualified%' then 'disqualified' when g.type in ('active_client', 'former_client') then 'client' else 'lead' end,
        case when o.stage = 'lost' and o.lost_reason ilike 'disqualified%' then 2 when g.type in ('active_client', 'former_client') then 3 else 4 end
      from asked q join leads l on '+1' || l.phone_key = q.phone left join opportunities o on o.id = l.opportunity_id left join organizations g on g.id = l.org_id
    union all select q.phone, case when g.type in ('active_client', 'former_client') then 'client' else 'contact' end, case when g.type in ('active_client', 'former_client') then 3 else 5 end
      from asked q join orgs x using (phone) join organizations g on g.id = x.org_id),
  phones as (select distinct on (phone) phone, why from found order by phone, rank)
  select coalesce(jsonb_agg(jsonb_build_object('email_why', m.why, 'phone_why', f.why, 'do_not_call', exists (select 1 from call_stops s where s.phone = a.phone and s.reason = 'do_not_call'),
      'email_id', e.id, 'phone_id', p.id) order by a.i), '[]')
  from a left join mails m on m.email = a.email left join phones f on f.phone = a.phone
  left join lateral (select coalesce(x.merged_into, x.id) as id from outreach_prospects x where x.email = a.email) e on true
  -- The one the email found, when the number is theirs; else whoever had it first.
  left join lateral (select y.id from outreach_prospects x join outreach_prospects y on y.id = coalesce(x.merged_into, x.id) where x.phone = a.phone order by (y.id = e.id) desc, y.created_at, y.id limit 1) p on true
$$;

-- Fills in what we didn't know about people already here. Nothing on file is replaced; a second address or number is kept beside it.
create or replace function public.fn_outreach_fill(p_people jsonb) returns integer language plpgsql set search_path = public as $$
declare n integer;
begin
  update outreach_prospects p set
    email = coalesce(p.email, case when not exists (select 1 from outreach_prospects q where q.email = x.email) then x.email end),
    first_name = coalesce(p.first_name, x.first_name), last_name = coalesce(p.last_name, x.last_name), title = coalesce(p.title, x.title), company = coalesce(p.company, x.company), phone = coalesce(p.phone, x.phone),
    industry = coalesce(p.industry, x.industry), employee_count = coalesce(p.employee_count, x.employee_count), team_size = coalesce(p.team_size, x.team_size), city = coalesce(p.city, x.city), state = coalesce(p.state, x.state),
    website = coalesce(p.website, x.website), linkedin = coalesce(p.linkedin, x.linkedin), facebook = coalesce(p.facebook, x.facebook), found_at = coalesce(p.found_at, x.found_at), why_fit = coalesce(p.why_fit, x.why_fit),
    extra = coalesce(x.extra, '{}') || case when x.phone <> p.phone then jsonb_build_object('Another phone number', fn_phone_show(x.phone)) else '{}' end || case when x.email <> p.email then jsonb_build_object('Another email', x.email) else '{}' end || p.extra
  from jsonb_to_recordset(p_people) as x (id uuid, email text, first_name text, last_name text, title text, company text, phone text, industry text, employee_count integer, team_size text, city text, state text, website text, linkedin text, facebook text, found_at text, why_fit text, extra jsonb)
  where p.id = x.id or (x.id is null and p.email = x.email);
  get diagnostics n = row_count;
  return n;
end $$;

-- Two records are one person. Everything moves to the one that is kept; the other stays behind it, so an unsubscribe link already sent still works.
create or replace function public.fn_prospect_merge(p_keep uuid, p_other uuid) returns boolean language plpgsql set search_path = public as $$
declare k outreach_prospects; o outreach_prospects;
begin
  if p_keep = p_other then return false; end if;
  perform 1 from outreach_prospects where id in (p_keep, p_other) order by id for update;
  select * into k from outreach_prospects where id = p_keep and merged_into is null;
  select * into o from outreach_prospects where id = p_other and merged_into is null;
  if k.id is null or o.id is null then return false; end if;
  insert into outreach_list_members (list_id, prospect_id, was_known, added_at) select list_id, p_keep, was_known, added_at from outreach_list_members where prospect_id = p_other on conflict do nothing;
  delete from outreach_list_members where prospect_id = p_other;
  -- Never in two campaigns at once: the one they are in stays.
  if exists (select 1 from outreach_enrollments where prospect_id = p_keep and status = 'active') then
    update outreach_enrollments set status = 'stopped', stop_reason = 'Two records of one person were merged' where prospect_id = p_other and status = 'active';
  end if;
  -- A campaign both were in keeps its history with each.
  update outreach_events e set prospect_id = p_keep where e.prospect_id = p_other and (e.campaign_id is null or not exists (select 1 from outreach_enrollments x where x.prospect_id = p_keep and x.campaign_id = e.campaign_id));
  update outreach_messages m set prospect_id = p_keep where m.prospect_id = p_other and not exists (select 1 from outreach_enrollments x where x.prospect_id = p_keep and x.campaign_id = m.campaign_id);
  update outreach_enrollments e set prospect_id = p_keep where e.prospect_id = p_other and not exists (select 1 from outreach_enrollments x where x.prospect_id = p_keep and x.campaign_id = e.campaign_id);
  update outreach_enrollments set status = 'stopped', stop_reason = 'Two records of one person were merged' where prospect_id = p_other and status = 'active';
  update calls set prospect_id = p_keep where prospect_id = p_other;
  update outreach_prospects p set
    first_name = coalesce(k.first_name, o.first_name), last_name = coalesce(k.last_name, o.last_name), title = coalesce(k.title, o.title), company = coalesce(k.company, o.company), phone = coalesce(k.phone, o.phone),
    industry = coalesce(k.industry, o.industry), employee_count = coalesce(k.employee_count, o.employee_count), team_size = coalesce(k.team_size, o.team_size), city = coalesce(k.city, o.city), state = coalesce(k.state, o.state),
    website = coalesce(k.website, o.website), linkedin = coalesce(k.linkedin, o.linkedin), facebook = coalesce(k.facebook, o.facebook), found_at = coalesce(k.found_at, o.found_at), why_fit = coalesce(k.why_fit, o.why_fit),
    notes = nullif(concat_ws(E'\n', k.notes, o.notes), ''), tags = array(select distinct t from unnest(k.tags || o.tags) t order by t), call_notes = coalesce(k.call_notes, o.call_notes), lead_id = coalesce(k.lead_id, o.lead_id),
    extra = o.extra || case when o.phone <> k.phone then jsonb_build_object('Another phone number', fn_phone_show(o.phone)) else '{}' end || case when o.email <> k.email then jsonb_build_object('Another email', o.email) else '{}' end || k.extra,
    -- Anything that ended contact with either one ends it for the person. A bounce is about one address only.
    replied_at = coalesce(k.replied_at, o.replied_at), opted_in_at = coalesce(k.opted_in_at, o.opted_in_at), unsubscribed_at = coalesce(k.unsubscribed_at, o.unsubscribed_at), complained_at = coalesce(k.complained_at, o.complained_at),
    not_a_fit_at = coalesce(k.not_a_fit_at, o.not_a_fit_at), not_a_fit_reason = coalesce(k.not_a_fit_reason, o.not_a_fit_reason), phone_of = null
  where p.id = p_keep;
  update outreach_prospects set merged_into = p_keep, phone_of = null where id = p_other or merged_into = p_other;
  -- An address is only ever on one record: it moves when the one that is kept has none.
  if k.email is null and o.email is not null then
    update outreach_prospects set email = null where id = p_other;
    update outreach_prospects set email = o.email, bounced_at = o.bounced_at where id = p_keep;
  end if;
  update outreach_prospects set phone_of = null where phone_of = p_other and id = p_keep;
  update outreach_prospects set phone_of = p_keep where phone_of = p_other;
  insert into outreach_events (prospect_id, kind, detail) values (p_keep, 'merged', 'Merged with ' || coalesce(nullif(concat_ws(' ', o.first_name, o.last_name), ''), o.email, fn_phone_show(o.phone)));
  return true;
end $$;

-- As in 0082, with phone numbers in one clean form and the ones that may not be called.
create or replace function public.fn_ai_known(p_asked jsonb) returns jsonb language sql stable set search_path = public as $$
  with a as (select (o - 1)::int as i, lower(trim(v ->> 'email')) as email, fn_phone_clean(v ->> 'phone') as phone, fn_business_key(v ->> 'business_name') as business, fn_web_key(v ->> 'website') as web
    from jsonb_array_elements(p_asked) with ordinality as t (v, o)),
  mails as (select email from outreach_prospects union select email from leads union select lower(trim(email)) from contacts union select email from email_stops),
  phones as (select phone from outreach_prospects where phone is not null union select fn_phone_clean(phone) from contacts where phone is not null union select fn_phone_clean(phone) from organizations where phone is not null union select '+1' || phone_key from leads where phone_key is not null union select phone from call_stops),
  names as (select fn_business_key(name) as business from organizations union select fn_business_key(company) from outreach_prospects),
  webs as (select fn_web_key(website) as web from organizations union select fn_web_key(website) from outreach_prospects),
  stops as (select email from email_stops union select email from outreach_prospects where unsubscribed_at is not null or bounced_at is not null or complained_at is not null)
  select coalesce(jsonb_agg(jsonb_build_object(
    'person_known', a.email in (select email from mails where email is not null) is true or a.phone in (select phone from phones where phone is not null) is true,
    'business_known', a.business in (select business from names where business is not null) is true or a.web in (select web from webs where web is not null) is true,
    'do_not_contact', a.email in (select email from stops where email is not null) is true
      -- A number that may not be called still leaves an email address, unless they were turned away.
      or exists (select 1 from call_stops s where s.phone = a.phone and (s.reason = 'not_a_fit' or a.email is null or a.email = ''))
      or exists (select 1 from outreach_prospects p where p.phone = a.phone and (p.unsubscribed_at is not null or p.complained_at is not null))) order by a.i), '[]') from a
$$;

do $$
declare f text;
begin
  foreach f in array array['fn_list_results()', 'fn_outreach_enroll(uuid, uuid, uuid[])', 'fn_outreach_fill(jsonb)', 'fn_list_merge(uuid, uuid)', 'fn_ai_known(jsonb)', 'fn_outreach_match(jsonb)', 'fn_prospect_merge(uuid, uuid)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;

-- ====================================================================
-- 5. Where a list and its calls show
-- ====================================================================
-- As in 0082. Somebody called from a list and turned into a lead says so.
create or replace view public.v_timeline with (security_invoker = true) as
select i.id, i.org_id, i.at, i.kind, case when i.kind <> 'call' then i.subject end as title, i.body, i.sender as who, i.call_id, null::timestamptz as about, i.status, i.error, false as owner_only
from public.v_thread_items i where i.org_id is not null
union all
select 'f' || l.id, l.org_id, l.created_at, 'form', case l.origin when 'quick_scan' then 'Started the free assessment' when 'booking' then 'Booked from the booking page' when 'chat' then 'Left their details in the website chat'
    when 'call' then case when l.utm_source = 'list' then 'Said yes to a walkthrough on the phone' else 'Phoned for the first time' end when 'webhook' then 'Sent in by another system' when 'api' then case when l.warm then 'Added as a warm lead by ' || coalesce(l.first_source, 'an AI') else 'Added with an API key' end else 'Filled in the form' end,
  case when l.warm or l.utm_source = 'list' then public.fn_list_line(l.list_id) || '.' when l.utm_source = 'outreach' then concat_ws('. ', public.fn_list_line(l.list_id), 'Came from an outreach email', 'Campaign: ' || coalesce((select x.name from public.outreach_campaigns x where x.slug = l.utm_campaign limit 1), nullif(l.utm_campaign, '')))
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

-- As in 0082, with the calls promised to people on a list.
create or replace view public.v_needs with (security_invoker = true) as
with z as (select coalesce((select booking_time_zone from public.automation_settings where id = 1), 'America/New_York') as tz),
d as (select (now() at time zone z.tz)::date as day, z.tz from z),
last_call as (select distinct on (org_id) id, org_id, outcome, outcome_at, call_back_at, handed_over from public.calls where outcome is not null and org_id is not null order by org_id, outcome_at desc, id),
last_cold as (select distinct on (prospect_id) id, prospect_id, outcome, call_back_at from public.calls where outcome is not null and prospect_id is not null and org_id is null order by prospect_id, outcome_at desc, id),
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
-- The same promise to somebody on a list, who isn't a lead yet. `ref` is the person.
select 'callback:' || k.id, 7, 'callback', null, coalesce(nullif(concat_ws(' ', p.first_name, p.last_name), ''), p.company, public.fn_phone_show(p.phone)), p.id::text, k.call_back_at, 'prospect' from last_cold k join public.outreach_prospects p on p.id = k.prospect_id
where k.outcome = 'call_back' and k.call_back_at <= now() and p.lead_id is null and p.merged_into is null and p.unsubscribed_at is null and p.complained_at is null and p.phone is not null
  and not exists (select 1 from public.call_stops s where s.phone = p.phone)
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

-- As in 0081, with the same.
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
      and not exists (select 1 from meetings m where m.org_id = c.org_id and m.cancelled_at is null and m.scheduled_at > now()))
      + (select count(*) from (select distinct on (k.prospect_id) k.prospect_id, k.outcome, k.call_back_at from calls k where k.outcome is not null and k.prospect_id is not null and k.org_id is null order by k.prospect_id, k.outcome_at desc, k.id) c
      join outreach_prospects p on p.id = c.prospect_id where c.outcome = 'call_back' and c.call_back_at < p_today_end and p.lead_id is null and p.merged_into is null and p.unsubscribed_at is null and p.complained_at is null and p.phone is not null
      and not exists (select 1 from call_stops s where s.phone = p.phone)),
    'quiet', (select count(*) from v_businesses b left join (select org_id, max(at) as at from v_thread_items where sender = 'lead' group by org_id) i on i.org_id = b.org_id
      where b.place = 'open' and b.step < 5 and not b.is_demo and greatest(coalesce(b.lead_at, b.created_at), i.at) < now() - interval '3 days'
      and not exists (select 1 from meetings m where m.org_id = b.org_id and m.cancelled_at is null and m.scheduled_at > now())))
$$;
notify pgrst, 'reload schema';
