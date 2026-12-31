-- Stage 64 — Settings > Integrations (connections, webhooks, API keys, MCP) and Marketing > Outreach.
-- Additive only. Safe to run twice. Nothing here sends an email: every campaign starts as a draft.

-- ====================================================================
-- 1. Integrations. No policies on any of these tables: no login can read
--    them, staff included. Only the server reads them, after checking that
--    the person asking is a verus_admin.
-- ====================================================================
create table if not exists public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('resend', 'stripe', 'meta', 'apollo', 'custom', 'mcp')),
  name text not null,
  base_url text,
  auth_type text not null default 'bearer' check (auth_type in ('header', 'bearer', 'basic', 'none')),
  header_name text,
  username text,
  secret_ciphertext text,
  secret_last4 text,
  notes text,
  last_ok_at timestamptz,
  last_tested_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- One each of the built-in ones; any number of custom connections and MCP servers.
create unique index if not exists uq_integration_connections_kind on public.integration_connections (kind) where kind not in ('custom', 'mcp');

create table if not exists public.integration_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid references public.profiles (id) on delete set null,
  actor_label text not null,
  action text not null,
  target text not null,
  detail text
);
create index if not exists idx_integration_audit_at on public.integration_audit (at desc);

create table if not exists public.webhook_endpoints (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  url text not null,
  events text[] not null default '{}',
  secret_ciphertext text not null,
  secret_last4 text not null,
  active boolean not null default true,
  failures_in_row integer not null default 0,
  off_reason text,
  last_ok_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.webhook_deliveries (
  id uuid primary key default gen_random_uuid(),
  endpoint_id uuid not null references public.webhook_endpoints (id) on delete cascade,
  -- The same thing happening once is one delivery per destination.
  event_key text not null,
  event text not null,
  data jsonb not null default '{}',
  status text not null default 'queued' check (status in ('queued', 'sending', 'delivered', 'failed')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  attempted_at timestamptz,
  response_code integer,
  error text,
  created_at timestamptz not null default now(),
  delivered_at timestamptz,
  unique (endpoint_id, event_key)
);
create index if not exists idx_webhook_deliveries_open on public.webhook_deliveries (next_attempt_at) where status in ('queued', 'sending');
create index if not exists idx_webhook_deliveries_created on public.webhook_deliveries (created_at desc);

create table if not exists public.inbound_webhooks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address_token text not null unique,
  purpose text not null check (purpose in ('create_lead', 'create_prospect', 'add_note')),
  secret_ciphertext text not null,
  secret_last4 text not null,
  -- Our field name -> where to find it in what they send ("contact.email").
  mapping jsonb not null default '{}',
  active boolean not null default true,
  last_used_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.inbound_calls (
  id uuid primary key default gen_random_uuid(),
  webhook_id uuid not null references public.inbound_webhooks (id) on delete cascade,
  received_at timestamptz not null default now(),
  result text not null check (result in ('working', 'accepted', 'duplicate', 'refused', 'failed')),
  response_code integer not null,
  message text,
  -- Null once a call failed, so the sender may try the same one again.
  dedupe_key text,
  -- Only kept for calls that passed the secret check.
  payload jsonb,
  record text,
  unique (webhook_id, dedupe_key)
);
create index if not exists idx_inbound_calls_recent on public.inbound_calls (webhook_id, received_at desc);

create table if not exists public.api_keys (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  key_hash text not null unique, -- sha-256; the key itself is never stored
  last4 text not null,
  permissions text[] not null default '{read}' check (permissions <@ array['read', 'write_records', 'write_notes'] and cardinality(permissions) > 0),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);

-- ====================================================================
-- 2. Leads that came in another way
-- ====================================================================
alter table public.leads
  -- Added with an API key: no automatic email of any kind, to them or about them.
  add column if not exists quiet boolean not null default false;
alter table public.leads drop constraint if exists leads_origin_check;
alter table public.leads add constraint leads_origin_check check (origin in ('contact_form', 'quick_scan', 'booking', 'webhook', 'api'));
alter table public.lead_submissions drop constraint if exists lead_submissions_origin_check;
alter table public.lead_submissions add constraint lead_submissions_origin_check check (origin in ('contact_form', 'quick_scan', 'webhook', 'api'));
-- An address that can't receive mail, or reported us, is stopped for good like one that asked.
alter table public.email_stops drop constraint if exists email_stops_reason_check;
alter table public.email_stops add constraint email_stops_reason_check check (reason in ('asked', 'disqualified', 'role', 'bounced', 'complained'));

-- ====================================================================
-- 3. Outreach. VERUS staff may read; every write is the server's.
-- ====================================================================
create table if not exists public.outreach_settings (
  id integer primary key default 1 check (id = 1),
  daily_start integer not null default 10 check (daily_start between 1 and 500),
  weekly_step integer not null default 5 check (weekly_step between 0 and 500),
  daily_max integer not null default 30 check (daily_max between 1 and 500),
  bounce_pause_percent numeric(5, 2) not null default 5 check (bounce_pause_percent > 0 and bounce_pause_percent <= 100),
  complaint_pause_percent numeric(5, 2) not null default 0.1 check (complaint_pause_percent > 0 and complaint_pause_percent <= 100),
  -- The first day anything was sent: the daily limit rises from here.
  first_sent_on date,
  next_send_at timestamptz,
  last_run_at timestamptz,
  last_run_note text,
  updated_at timestamptz not null default now()
);
insert into public.outreach_settings (id) values (1) on conflict do nothing;

create table if not exists public.outreach_lists (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  created_at timestamptz not null default now()
);
create table if not exists public.outreach_imports (
  id uuid primary key default gen_random_uuid(),
  list_id uuid references public.outreach_lists (id) on delete set null,
  source text not null check (source in ('csv', 'apollo', 'webhook', 'api')),
  file_name text,
  total integer not null,
  kept integer not null,
  removed jsonb not null default '{}', -- reason -> how many
  examples jsonb not null default '[]', -- the rows removed, with the reason (at most 500)
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.outreach_prospects (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  first_name text,
  last_name text,
  title text,
  company text,
  phone text,
  industry text,
  employee_count integer check (employee_count >= 0),
  city text,
  state text,
  website text,
  linkedin text,
  notes text,
  tags text[] not null default '{}',
  list_id uuid references public.outreach_lists (id) on delete set null,
  import_id uuid references public.outreach_imports (id) on delete set null,
  apollo_id text unique, -- so nobody is paid for twice
  -- Their private link and their unsubscribe link.
  link_token text not null unique,
  stop_token text not null unique,
  lead_id uuid references public.leads (id) on delete set null,
  replied_at timestamptz,
  opted_in_at timestamptz,
  unsubscribed_at timestamptz,
  bounced_at timestamptz,
  complained_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_outreach_prospects_list on public.outreach_prospects (list_id);
create index if not exists idx_outreach_prospects_lead on public.outreach_prospects (lead_id);
create index if not exists idx_outreach_prospects_tags on public.outreach_prospects using gin (tags);
drop trigger if exists trg_outreach_prospects_updated_at on public.outreach_prospects;
create trigger trg_outreach_prospects_updated_at before update on public.outreach_prospects for each row execute function public.fn_set_updated_at();

create table if not exists public.outreach_campaigns (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]+$'), -- the utm_campaign tag on its links
  name text not null,
  status text not null default 'draft' check (status in ('draft', 'running', 'paused')),
  pause_reason text,
  paused_at timestamptz,
  launched_at timestamptz,
  launched_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create table if not exists public.outreach_steps (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.outreach_campaigns (id) on delete cascade,
  number integer not null check (number between 1 and 9),
  day_offset integer not null check (day_offset between 0 and 90),
  subject text not null,
  body text not null,
  updated_at timestamptz not null default now(),
  unique (campaign_id, number)
);
create table if not exists public.outreach_enrollments (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.outreach_campaigns (id) on delete cascade,
  prospect_id uuid not null references public.outreach_prospects (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'finished', 'stopped')),
  stop_reason text,
  next_step integer not null default 1,
  next_at timestamptz not null default now(),
  first_sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (campaign_id, prospect_id)
);
-- One prospect is only ever in one campaign at a time.
create unique index if not exists uq_outreach_enrollments_active on public.outreach_enrollments (prospect_id) where status = 'active';
create index if not exists idx_outreach_enrollments_due on public.outreach_enrollments (campaign_id, next_at) where status = 'active';

create table if not exists public.outreach_messages (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.outreach_campaigns (id) on delete cascade,
  enrollment_id uuid not null references public.outreach_enrollments (id) on delete cascade,
  prospect_id uuid not null references public.outreach_prospects (id) on delete cascade,
  step integer not null,
  subject text not null,
  body text not null,
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  attempts integer not null default 1,
  attempted_at timestamptz not null default now(),
  provider text,
  provider_id text,
  error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  delivered_at timestamptz,
  bounced_at timestamptz,
  complained_at timestamptz,
  -- Recorded before it is sent, so no step can reach one person twice.
  unique (enrollment_id, step)
);
create index if not exists idx_outreach_messages_sent on public.outreach_messages (campaign_id, sent_at desc) where sent_at is not null;
create index if not exists idx_outreach_messages_provider on public.outreach_messages (provider_id) where provider_id is not null;
create index if not exists idx_outreach_messages_prospect on public.outreach_messages (prospect_id, created_at);

create table if not exists public.outreach_events (
  id bigint generated always as identity primary key,
  prospect_id uuid not null references public.outreach_prospects (id) on delete cascade,
  campaign_id uuid references public.outreach_campaigns (id) on delete set null,
  kind text not null check (kind in ('added', 'enrolled', 'removed', 'replied', 'opted_in', 'unsubscribed', 'bounced', 'complained')),
  detail text,
  at timestamptz not null default now()
);
create index if not exists idx_outreach_events_prospect on public.outreach_events (prospect_id, at);
create index if not exists idx_outreach_events_campaign on public.outreach_events (campaign_id, kind);

do $$
declare t text;
begin
  foreach t in array array['integration_connections', 'integration_audit', 'webhook_endpoints', 'webhook_deliveries', 'inbound_webhooks', 'inbound_calls', 'api_keys'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
  foreach t in array array['outreach_settings', 'outreach_lists', 'outreach_imports', 'outreach_prospects', 'outreach_campaigns', 'outreach_steps', 'outreach_enrollments', 'outreach_messages', 'outreach_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_staff_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.fn_is_verus_staff())', t || '_staff_read', t);
  end loop;
end $$;

-- Which of these addresses may not become prospects, and why. The strongest reason wins.
create or replace function public.fn_outreach_known(p_emails text[])
returns table (email text, why text)
language sql
stable
set search_path = public
as $$
  with asked as (select distinct lower(trim(e)) as email from unnest(p_emails) e),
  found as (
    select a.email, case when s.reason in ('disqualified', 'role') then 'disqualified' else 'stopped' end as why, case when s.reason in ('disqualified', 'role') then 2 else 1 end as rank
      from asked a join email_stops s on s.email = a.email
    union all
    select a.email, case when o.stage = 'lost' and o.lost_reason ilike 'disqualified%' then 'disqualified' when g.type in ('active_client', 'former_client') then 'client' else 'lead' end,
      case when o.stage = 'lost' and o.lost_reason ilike 'disqualified%' then 2 when g.type in ('active_client', 'former_client') then 3 else 4 end
      from asked a join leads l on l.email = a.email left join opportunities o on o.id = l.opportunity_id left join organizations g on g.id = l.org_id
    union all
    select a.email, case when g.type in ('active_client', 'former_client') then 'client' else 'contact' end, case when g.type in ('active_client', 'former_client') then 3 else 5 end
      from asked a join contacts c on lower(trim(c.email)) = a.email join organizations g on g.id = c.org_id
    union all
    select a.email, 'contact', 5 from asked a join profiles p on lower(trim(p.email)) = a.email
    union all
    select a.email, 'prospect', 6 from asked a join outreach_prospects p on p.email = a.email
  )
  select distinct on (f.email) f.email, f.why from found f order by f.email, f.rank;
$$;
revoke all on function public.fn_outreach_known(text[]) from public, anon, authenticated;
grant execute on function public.fn_outreach_known(text[]) to service_role;

-- What happened, per campaign. Each prospect counts once per column. Runs as the caller.
create or replace function public.fn_outreach_figures()
returns jsonb
language sql
stable
set search_path = public
as $$
  with opted as (
    select distinct e.campaign_id, p.lead_id from outreach_events e join outreach_prospects p on p.id = e.prospect_id where e.kind = 'opted_in' and p.lead_id is not null
  ), lead_steps as (
    select o.campaign_id, o.lead_id,
      coalesce((select not (d.stage = 'lost' and d.lost_reason ilike 'disqualified%') from opportunities d where d.id = l.opportunity_id), true) and (l.review_reason is null or l.reviewed_at is not null) as qualified,
      exists (select 1 from funnel_events f where f.person_id = l.person_id and f.step = 'call_booked') as booked,
      exists (select 1 from funnel_events f where f.person_id = l.person_id and f.step = 'client_won') as client
    from opted o join leads l on l.id = o.lead_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'name', c.name, 'slug', c.slug, 'status', c.status,
    'prospects', (select count(*) from outreach_enrollments x where x.campaign_id = c.id),
    'sent', (select count(*) from outreach_messages m where m.campaign_id = c.id and m.sent_at is not null),
    'delivered', (select count(*) from outreach_messages m where m.campaign_id = c.id and m.delivered_at is not null),
    'bounced', (select count(distinct e.prospect_id) from outreach_events e where e.campaign_id = c.id and e.kind = 'bounced'),
    'complained', (select count(distinct e.prospect_id) from outreach_events e where e.campaign_id = c.id and e.kind = 'complained'),
    'unsubscribed', (select count(distinct e.prospect_id) from outreach_events e where e.campaign_id = c.id and e.kind = 'unsubscribed'),
    'replies', (select count(distinct e.prospect_id) from outreach_events e where e.campaign_id = c.id and e.kind = 'replied'),
    'optIns', (select count(distinct e.prospect_id) from outreach_events e where e.campaign_id = c.id and e.kind = 'opted_in'),
    'qualified', (select count(*) from lead_steps s where s.campaign_id = c.id and s.qualified),
    'booked', (select count(*) from lead_steps s where s.campaign_id = c.id and s.booked),
    'clients', (select count(*) from lead_steps s where s.campaign_id = c.id and s.client)
  ) order by c.created_at, c.slug), '[]') from outreach_campaigns c;
$$;

-- ====================================================================
-- 4. Webhooks out: the database notes each event as it happens, whatever
--    screen, form, job or key caused it. Nothing is kept unless a
--    destination asked for that event, and a problem here never stops the
--    change that caused it.
-- ====================================================================
create or replace function public.fn_queue_webhook(p_event text, p_key text, p_data jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into webhook_deliveries (endpoint_id, event_key, event, data)
  select e.id, p_event || ':' || p_key, p_event, jsonb_strip_nulls(p_data) from webhook_endpoints e where e.active and p_event = any (e.events)
  on conflict do nothing;
exception when others then
  raise warning 'webhook event % not queued: %', p_event, sqlerrm;
end;
$$;
revoke all on function public.fn_queue_webhook(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.fn_queue_webhook(text, text, jsonb) to service_role;

create or replace function public.fn_webhook_events()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare n jsonb := to_jsonb(new); o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end; l record; v_name text;
begin
  -- Nobody is listening: nothing to work out.
  if not exists (select 1 from webhook_endpoints where active) then return null; end if;
  if n ->> 'org_id' is not null then select name into v_name from organizations where id = (n ->> 'org_id')::uuid; end if;

  if tg_table_name = 'leads' then
    n := n - array['booking_token', 'stop_token', 'visit_id', 'person_id', 'fbclid', 'phone_key'];
    n := jsonb_build_object('lead_id', n ->> 'id', 'company_id', n ->> 'org_id', 'deal_id', n ->> 'opportunity_id', 'name', n ->> 'full_name', 'company', n ->> 'company_name', 'email', n ->> 'email', 'role', n ->> 'business_role', 'team_size', n ->> 'team_size',
      'business_type', n ->> 'business_type', 'website', n ->> 'website', 'source', n ->> 'first_source', 'campaign', n ->> 'utm_campaign', 'needs_review', new.review_reason is not null and new.reviewed_at is null);
    if tg_op = 'INSERT' then perform fn_queue_webhook('lead.created', new.id::text, n); end if;
    if (new.sorted_at is not null and o ->> 'sorted_at' is null and new.business_role in ('owner', 'manager')) or (new.requalified_at is not null and o ->> 'requalified_at' is distinct from to_jsonb(new) ->> 'requalified_at') then
      perform fn_queue_webhook('lead.qualified', new.id || ':' || extract(epoch from coalesce(new.requalified_at, new.sorted_at)), n);
    end if;
  elsif tg_table_name = 'opportunities' then
    if new.stage = 'lost' and o ->> 'stage' is distinct from 'lost' and new.lost_reason ilike 'disqualified%' then
      select id, full_name, email into l from leads where opportunity_id = new.id order by created_at desc limit 1;
      perform fn_queue_webhook('lead.disqualified', new.id || ':' || extract(epoch from new.stage_changed_at), jsonb_build_object('deal_id', new.id, 'company_id', new.org_id, 'company', v_name, 'lead_id', l.id, 'name', l.full_name, 'email', l.email, 'reason', new.lost_reason));
    end if;
  elsif tg_table_name = 'assessments' then
    if new.status = 'completed' and o ->> 'status' is distinct from 'completed' then
      perform fn_queue_webhook('assessment.finished', new.id::text, jsonb_build_object('assessment_id', new.id, 'company_id', new.org_id, 'company', v_name, 'type', case new.assessment_type when 'quick_scan' then 'free_assessment' else 'business_assessment' end, 'score', round(new.enterprise_score), 'finished_at', new.completed_at));
    end if;
  elsif tg_table_name = 'call_bookings' then
    n := jsonb_build_object('booking_id', new.id, 'meeting_id', new.meeting_id, 'lead_id', new.lead_id, 'company_id', new.org_id, 'company', v_name, 'name', new.visitor_name, 'email', new.visitor_email, 'starts_at', new.starts_at, 'ends_at', new.ends_at);
    if tg_op = 'INSERT' then perform fn_queue_webhook('call.booked', new.id::text, n); end if;
    if new.counted_held_at is not null and o ->> 'counted_held_at' is null then perform fn_queue_webhook('call.held', new.id || ':' || extract(epoch from new.starts_at), n); end if;
  elsif tg_table_name = 'proposals' then
    n := jsonb_build_object('proposal_id', new.id, 'company_id', new.org_id, 'company', new.company_name, 'deal_id', new.opportunity_id, 'build_price', new.build_price);
    if new.status = 'sent' and (o ->> 'status' is distinct from 'sent' or o ->> 'sent_at' is distinct from to_jsonb(new) ->> 'sent_at') then perform fn_queue_webhook('proposal.sent', new.id || ':' || coalesce(extract(epoch from new.sent_at), 0), n); end if;
    if new.status = 'accepted' and o ->> 'status' is distinct from 'accepted' then perform fn_queue_webhook('proposal.accepted', new.id || ':' || coalesce(extract(epoch from new.accepted_at), 0), n || jsonb_build_object('signed_by', new.signed_name)); end if;
    if new.status = 'declined' and o ->> 'status' is distinct from 'declined' then perform fn_queue_webhook('proposal.declined', new.id || ':' || coalesce(extract(epoch from new.declined_at), 0), n || jsonb_build_object('reason', new.decline_reason)); end if;
  elsif tg_table_name = 'client_payments' then
    if new.paid_on is not null and o ->> 'paid_on' is null then
      perform fn_queue_webhook('payment.paid', new.id || ':' || new.paid_on, jsonb_build_object('payment_id', new.id, 'proposal_id', new.proposal_id, 'company_id', new.org_id, 'company', v_name, 'payment', new.label, 'amount', new.amount, 'paid_on', new.paid_on));
    end if;
  elsif tg_table_name = 'outreach_events' then
    if new.kind in ('replied', 'opted_in') then
      select p.*, c.name as campaign into l from outreach_prospects p left join outreach_campaigns c on c.id = new.campaign_id where p.id = new.prospect_id;
      perform fn_queue_webhook('prospect.' || new.kind, new.id::text, jsonb_build_object('prospect_id', l.id, 'name', nullif(trim(concat_ws(' ', l.first_name, l.last_name)), ''), 'company', l.company, 'email', l.email, 'campaign', l.campaign, 'lead_id', l.lead_id));
    end if;
  elsif tg_table_name = 'outreach_campaigns' then
    if new.status = 'paused' and o ->> 'status' is distinct from 'paused' then
      perform fn_queue_webhook('campaign.paused', new.id || ':' || extract(epoch from coalesce(new.paused_at, now())), jsonb_build_object('campaign_id', new.id, 'campaign', new.name, 'reason', new.pause_reason));
    end if;
  end if;
  return null;
exception when others then
  raise warning 'webhook events for % not worked out: %', tg_table_name, sqlerrm;
  return null;
end;
$$;
do $$
declare t text;
begin
  foreach t in array array['leads', 'opportunities', 'assessments', 'call_bookings', 'proposals', 'client_payments', 'outreach_events', 'outreach_campaigns'] loop
    execute format('drop trigger if exists trg_webhook_events on public.%I', t);
    execute format('create trigger trg_webhook_events after insert or update on public.%I for each row execute function public.fn_webhook_events()', t);
  end loop;
end $$;

-- ====================================================================
-- 5. Marketing counts: which source a visit and a lead came from, so
--    Outreach stands beside Facebook. Otherwise unchanged from 0070.
-- ====================================================================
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
    'visitors', (select coalesce(jsonb_agg(jsonb_build_object('day', day, 'utmSource', utm_source, 'utmCampaign', utm_campaign, 'utmContent', utm_content, 'utmTerm', utm_term, 'n', n)), '[]') from visitors),
    'people', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', p.person_id, 'utmSource', fp.utm_source, 'utmCampaign', fp.utm_campaign, 'utmContent', fp.utm_content, 'utmTerm', fp.utm_term, 'steps', coalesce(p.steps, '{}'), 'answers', p.answers, 'score', p.score, 'band', p.band,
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
      'role', l.business_role, 'teamSize', l.team_size, 'requalifiedAt', l.requalified_at, 'quiet', l.quiet,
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

-- ====================================================================
-- 6. The four draft campaigns, one per live ad. Facts only from the site's
--    own case studies. The footer with the address and the unsubscribe link is
--    added when an email is built, so nobody can edit it away.
-- ====================================================================
insert into public.outreach_campaigns (slug, name, created_at) values ('leads-dried-up', 'Leads dried up', now() + interval '0 milliseconds') on conflict (slug) do nothing;
insert into public.outreach_steps (campaign_id, number, day_offset, subject, body)
select c.id, s.number, s.day_offset, s.subject, s.body from public.outreach_campaigns c, (values
  (1, 0, 'When new leads slow down', 'Hi {{first_name}},

If new leads at {{company}} have slowed down, it is hard to fix while you are also doing the work.

A business with no real presence grows only as fast as the owner can talk to people. That is a system problem, not an effort problem.

Our free assessment shows you where yours is weakest. It is twenty questions and takes about four minutes. No call needed:
{{link}}

James Vance
VERUS Operating Partners

We build it. We fix it. You run it.'),
  (2, 3, 'Who follows up when you''re busy?', 'Hi {{first_name}},

When you are on a job, who answers the person who just asked {{company}} for a price?

For Radiant Moments, a local service business, we built the website, the booking funnel, quote requests and the CRM behind them. Customers find it, price it and request a date without a phone call ever happening.

If you want to see what is missing in yours, start here:
{{link}}

James Vance
VERUS Operating Partners

We build it. We fix it. You run it.'),
  (3, 7, 'Last note about your leads', 'Hi {{first_name}},

This is my last email about this.

If leads at {{company}} are where you want them, ignore it. If they are not, the free assessment will show you your three weakest areas and what to fix first in each one:
{{link}}

If you would rather just talk, reply to this email.

James Vance
VERUS Operating Partners

We build it. We fix it. You run it.')
) as s (number, day_offset, subject, body) where c.slug = 'leads-dried-up'
on conflict (campaign_id, number) do nothing;
insert into public.outreach_campaigns (slug, name, created_at) values ('whiteboard-dispatch', 'Dispatch from a whiteboard', now() + interval '1 milliseconds') on conflict (slug) do nothing;
insert into public.outreach_steps (campaign_id, number, day_offset, subject, body)
select c.id, s.number, s.day_offset, s.subject, s.body from public.outreach_campaigns c, (values
  (1, 0, 'Is your schedule still on a whiteboard?', 'Hi {{first_name}},

If dispatch at {{company}} runs on a whiteboard, phone calls and texts, the schedule is only right until the next change.

Then somebody has to remember to tell everyone.

Our free assessment shows you how much of your business depends on that. It is twenty questions and takes about four minutes. No call needed:
{{link}}

James Vance
VERUS Operating Partners

We build it. We fix it. You run it.'),
  (2, 3, 'A dispatch desk that doesn''t need your phone', 'Hi {{first_name}},

RBL Safety, a security company in Denver, ran dispatch by phone call and text, and scheduling by spreadsheet. Every schedule change went through the owner''s phone.

We built them one platform with officer scheduling and a dispatch desk. Then we hired and trained the dispatchers who run that desk.

To see where {{company}} stands, start here:
{{link}}

James Vance
VERUS Operating Partners

We build it. We fix it. You run it.'),
  (3, 7, 'Last note about dispatch', 'Hi {{first_name}},

This is my last email about this.

Here is one question to ask yourself: if you were off for a week, would everyone at {{company}} still know where to be?

If the answer is no, the free assessment will show you what to fix first:
{{link}}

James Vance
VERUS Operating Partners

We build it. We fix it. You run it.')
) as s (number, day_offset, subject, body) where c.slug = 'whiteboard-dispatch'
on conflict (campaign_id, number) do nothing;
insert into public.outreach_campaigns (slug, name, created_at) values ('jobs-getting-lost', 'Jobs getting lost', now() + interval '2 milliseconds') on conflict (slug) do nothing;
insert into public.outreach_steps (campaign_id, number, day_offset, subject, body)
select c.id, s.number, s.day_offset, s.subject, s.body from public.outreach_campaigns c, (values
  (1, 0, 'Did a job slip through this month?', 'Hi {{first_name}},

A customer called. Somebody wrote it down. Then nobody at {{company}} went.

When jobs live in texts, notebooks and people''s heads, some of them get lost, and you often hear about it from the customer.

Our free assessment shows you where that can happen in your business. It is twenty questions and takes about four minutes. No call needed:
{{link}}

James Vance
VERUS Operating Partners

We build it. We fix it. You run it.'),
  (2, 3, 'One place for every job', 'Hi {{first_name}},

W2D LeadFlow is a command center we built for field work that used to be scheduled in one place and done in another.

Now the pipeline, the schedule and the open tickets sit on one screen, from the first lead to the final invoice.

To see where jobs can fall through at {{company}}, start here:
{{link}}

James Vance
VERUS Operating Partners

We build it. We fix it. You run it.'),
  (3, 7, 'Last note about lost jobs', 'Hi {{first_name}},

This is my last email about this.

If you can name every open job at {{company}} and who has it, you don''t need us for this one.

If you can''t, the free assessment will show you what to fix first:
{{link}}

James Vance
VERUS Operating Partners

We build it. We fix it. You run it.')
) as s (number, day_offset, subject, body) where c.slug = 'jobs-getting-lost'
on conflict (campaign_id, number) do nothing;
insert into public.outreach_campaigns (slug, name, created_at) values ('late-invoices', 'Invoice goes out late', now() + interval '3 milliseconds') on conflict (slug) do nothing;
insert into public.outreach_steps (campaign_id, number, day_offset, subject, body)
select c.id, s.number, s.day_offset, s.subject, s.body from public.outreach_campaigns c, (values
  (1, 0, 'How long until the invoice goes out?', 'Hi {{first_name}},

The job is done. How long does it take {{company}} to send the invoice?

If the answer is "when I get to it", you are waiting on money you have already earned.

Our free assessment shows you what is holding things like that up. It is twenty questions and takes about four minutes. No call needed:
{{link}}

James Vance
VERUS Operating Partners

We build it. We fix it. You run it.'),
  (2, 3, 'Billing from memory', 'Hi {{first_name}},

Before we built W2D LeadFlow, the work was billed from memory at month end. Rates changed by time of day, travel and equipment, so invoices were only as good as whoever remembered the rules.

Now work orders are signed on site, and the invoicing applies the rate card itself.

To see what slows billing down at {{company}}, start here:
{{link}}

James Vance
VERUS Operating Partners

We build it. We fix it. You run it.'),
  (3, 7, 'Last note about invoices', 'Hi {{first_name}},

This is my last email about this.

If invoices leave {{company}} the day the work is done, you have this handled.

If they don''t, the free assessment will show you what to fix first:
{{link}}

James Vance
VERUS Operating Partners

We build it. We fix it. You run it.')
) as s (number, day_offset, subject, body) where c.slug = 'late-invoices'
on conflict (campaign_id, number) do nothing;
