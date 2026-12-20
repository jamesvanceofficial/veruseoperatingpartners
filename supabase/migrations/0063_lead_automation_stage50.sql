-- Stage 50 — automatic lead follow-up, online call booking, first-party
-- visitor tracking. Additive only: new nullable columns on two existing
-- tables, everything else is new.
--
-- RLS: every new table is STAFF-ONLY READ with NO write policy. Every
-- write is made server-side with the admin client (a public booking, the
-- background job, a staff settings save after requireStaff()). Nothing here
-- is client-facing: it holds lead email addresses, booking tokens and site
-- traffic, so the default org-scoped client read does not apply.

-- ---------- meetings: what a booked call needs ----------
alter table public.meetings
  add column duration_minutes integer check (duration_minutes is null or duration_minutes between 5 and 600),
  add column held_at timestamptz,
  add column cancelled_at timestamptz;

-- ---------- communication_log: who an automated email went to, and what happened to it ----------
alter table public.communication_log
  add column recipient text,
  add column result text;

-- ---------- settings (one row) ----------
create table public.automation_settings (
  id integer primary key default 1 check (id = 1),
  booking_days integer[] not null default '{1,2,3,4,5}', -- 0 = Sunday ... 6 = Saturday
  booking_start time not null default '09:00',
  booking_end time not null default '17:00',
  booking_time_zone text not null default 'America/New_York',
  booking_notice_hours integer not null default 4 check (booking_notice_hours between 0 and 336),
  booking_gap_minutes integer not null default 15 check (booking_gap_minutes between 0 and 240),
  reminders_enabled boolean not null default true,
  reminder_first_hours integer not null default 24 check (reminder_first_hours between 2 and 168),
  reminder_second_hours integer not null default 1 check (reminder_second_hours between 1 and 24),
  followup_enabled boolean not null default true,
  followup_first_days integer not null default 1 check (followup_first_days between 1 and 90),
  followup_second_days integer not null default 3 check (followup_second_days between 1 and 90),
  followup_third_days integer not null default 7 check (followup_third_days between 1 and 90),
  missed_enabled boolean not null default true,
  missed_send_time time not null default '09:00',
  meta_pixel_id text,
  google_tag_id text,
  updated_at timestamptz not null default now(),
  constraint automation_settings_hours check (booking_end > booking_start),
  constraint automation_settings_reminder_order check (reminder_first_hours > reminder_second_hours),
  constraint automation_settings_followup_order check (followup_first_days < followup_second_days and followup_second_days < followup_third_days)
);
insert into public.automation_settings (id) values (1);
create trigger trg_automation_settings_updated_at before update on public.automation_settings
  for each row execute function public.fn_set_updated_at();

-- ---------- leads: one row per website lead, created alongside the CRM records ----------
-- Only leads that arrive after this stage have a row, which is what keeps
-- the follow-up job away from everyone already in the CRM.
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  contact_id uuid references public.contacts(id) on delete set null,
  opportunity_id uuid references public.opportunities(id) on delete set null,
  origin text not null check (origin in ('contact_form', 'quick_scan', 'booking')),
  full_name text not null,
  email text not null, -- always lower case
  company_name text not null,
  booking_token text not null unique,
  stop_token text not null unique,
  visit_id uuid,
  first_source text,
  first_referrer text,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  landing_page text,
  conversion_page text,
  created_at timestamptz not null default now()
);
create index idx_leads_org on public.leads(org_id);
create index idx_leads_opportunity on public.leads(opportunity_id);
create index idx_leads_email on public.leads(email);
create index idx_leads_created on public.leads(created_at);

-- ---------- call bookings: the public side of a meeting ----------
create table public.call_bookings (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null unique references public.meetings(id) on delete cascade,
  org_id uuid not null references public.organizations(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  status text not null default 'booked' check (status in ('booked', 'cancelled')),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  blocked_until timestamptz not null, -- ends_at plus the gap in force when it was booked
  visitor_name text not null,
  visitor_email text not null,
  visitor_phone text,
  visitor_time_zone text not null,
  manage_token text not null unique,
  invite_sequence integer not null default 0,
  time_set_at timestamptz not null default now(), -- when the current time was chosen
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  -- Two people can never hold overlapping calls, whatever the app code does.
  constraint call_bookings_no_overlap exclude using gist (tstzrange(starts_at, blocked_until) with &&) where (status = 'booked')
);
create index idx_call_bookings_org on public.call_bookings(org_id);
create index idx_call_bookings_lead on public.call_bookings(lead_id);
create index idx_call_bookings_email on public.call_bookings(visitor_email);
create index idx_call_bookings_starts on public.call_bookings(starts_at);

-- ---------- automated emails: recorded BEFORE they are sent ----------
-- dedupe_key is what makes the job safe to run twice: a second attempt to
-- record the same email fails, so it can never be sent again.
create table public.automated_emails (
  id uuid primary key default gen_random_uuid(),
  dedupe_key text not null unique,
  kind text not null,
  audience text not null check (audience in ('visitor', 'staff')),
  org_id uuid not null references public.organizations(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete cascade,
  booking_id uuid references public.call_bookings(id) on delete cascade,
  opportunity_id uuid references public.opportunities(id) on delete set null,
  recipient text not null,
  subject text not null,
  payload jsonb not null,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'stopped')),
  attempts integer not null default 0,
  provider_id text,
  error text,
  log_id uuid references public.communication_log(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  attempted_at timestamptz,
  sent_at timestamptz
);
create index idx_automated_emails_org on public.automated_emails(org_id);
create index idx_automated_emails_open on public.automated_emails(status) where status in ('queued', 'sending', 'failed');
create index idx_automated_emails_recipient on public.automated_emails(recipient, created_at);

-- ---------- addresses that asked for no more automated email ----------
create table public.email_stops (
  email text primary key, -- always lower case
  created_at timestamptz not null default now()
);

-- ---------- page views: no names, no IP addresses ----------
create table public.page_views (
  id bigint generated always as identity primary key,
  viewed_at timestamptz not null default now(),
  visit_id uuid not null,
  path text not null,
  source text, -- null for a move from one of our own pages to another
  referrer text, -- the referring site's host only
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_term text,
  utm_content text,
  device text not null check (device in ('phone', 'tablet', 'desktop'))
);
create index idx_page_views_viewed on public.page_views(viewed_at);
create index idx_page_views_visit on public.page_views(visit_id, viewed_at);

-- ---------- RLS ----------
alter table public.automation_settings enable row level security;
alter table public.leads enable row level security;
alter table public.call_bookings enable row level security;
alter table public.automated_emails enable row level security;
alter table public.email_stops enable row level security;
alter table public.page_views enable row level security;

create policy automation_settings_staff_read on public.automation_settings for select to authenticated using (public.fn_is_verus_staff());
create policy leads_staff_read on public.leads for select to authenticated using (public.fn_is_verus_staff());
create policy call_bookings_staff_read on public.call_bookings for select to authenticated using (public.fn_is_verus_staff());
create policy automated_emails_staff_read on public.automated_emails for select to authenticated using (public.fn_is_verus_staff());
create policy email_stops_staff_read on public.email_stops for select to authenticated using (public.fn_is_verus_staff());
create policy page_views_staff_read on public.page_views for select to authenticated using (public.fn_is_verus_staff());

-- ---------- Traffic & Leads report ----------
-- Runs as the caller (no security definer), so the staff-only policies
-- above decide what it can see: anyone else gets zeros.
create or replace function public.fn_traffic_report(p_days integer, p_time_zone text)
returns jsonb
language sql
stable
set search_path = public
as $$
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
    from leads l, bounds b where l.created_at >= b.since
  ),
  lead_sources as (select source, count(*) as leads, count(*) filter (where booked) as booked from period_leads group by 1 order by 2 desc, 1 limit 10),
  period_calls as (select c.* from call_bookings c, bounds b where c.created_at >= b.since)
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
$$;
revoke all on function public.fn_traffic_report(integer, text) from public, anon;
grant execute on function public.fn_traffic_report(integer, text) to authenticated, service_role;
