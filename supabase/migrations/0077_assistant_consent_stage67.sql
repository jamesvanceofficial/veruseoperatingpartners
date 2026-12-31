-- Stage 67: the agreement checkbox, the AI appointment assistant (web chat,
-- email, text), unfinished free assessments. Additive only.

-- ---------- agreement to texts and emails ----------
-- Null: never ticked. Everyone from before this stage stays null, and is never texted.
alter table public.leads
  add column if not exists consent_at timestamptz,
  add column if not exists consent_page text,
  add column if not exists consent_text text,
  add column if not exists time_zone text;
alter table public.contacts
  add column if not exists consent_at timestamptz,
  add column if not exists consent_page text,
  add column if not exists consent_text text;
alter table public.lead_submissions
  add column if not exists consent_at timestamptz,
  add column if not exists consent_page text,
  add column if not exists consent_text text;

alter table public.leads drop constraint if exists leads_origin_check;
alter table public.leads add constraint leads_origin_check check (origin in ('contact_form', 'quick_scan', 'booking', 'webhook', 'api', 'chat'));
alter table public.lead_submissions drop constraint if exists lead_submissions_origin_check;
alter table public.lead_submissions add constraint lead_submissions_origin_check check (origin in ('contact_form', 'quick_scan', 'webhook', 'api', 'chat'));

alter table public.integration_connections drop constraint if exists integration_connections_kind_check;
alter table public.integration_connections add constraint integration_connections_kind_check check (kind in ('resend', 'stripe', 'meta', 'apollo', 'anthropic', 'twilio', 'custom', 'mcp'));

-- ---------- the assistant ----------
create table if not exists public.assistant_settings (
  id integer primary key default 1 check (id = 1),
  name text not null default 'VERUS Assistant',
  model text not null default 'claude-opus-5-6',
  web_on boolean not null default true,
  email_on boolean not null default true,
  text_on boolean not null default false,
  -- Texts go only to forms sent after this moment.
  text_on_at timestamptz,
  -- Twilio's own answer that the campaign is approved.
  text_approved_at timestamptz,
  web_opening text not null default 'Hi, I''m {name}, James''s assistant at VERUS Operating Partners. What is slowing your business down right now?',
  email_opening text not null default 'I''m {name}, James''s assistant at VERUS Operating Partners.',
  text_opening text not null default 'Hi {first}, this is {name}, James''s assistant at VERUS Operating Partners. Thanks for your form. What is slowing your business down right now?',
  followup_days integer[] not null default '{2,5,9}',
  max_followups integer not null default 3 check (max_followups between 0 and 10),
  pickup_on boolean not null default true,
  handoff_after integer not null default 12 check (handoff_after between 3 and 50),
  handoff_words text not null default '',
  daily_cost_cap numeric(8, 2) not null default 5 check (daily_cost_cap > 0),
  daily_message_cap integer not null default 300 check (daily_message_cap > 0),
  -- Where Resend receives replies. Used only once an email has really arrived there.
  reply_address text,
  reply_address_ok_at timestamptz,
  replies_checked_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.assistant_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.assistant_conversations (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('web', 'email', 'text')),
  -- The browser's own key to its chat. Never shown to staff or put in an address.
  token text not null unique,
  lead_id uuid references public.leads (id) on delete cascade,
  org_id uuid references public.organizations (id) on delete cascade,
  submission_id uuid references public.lead_submissions (id) on delete set null,
  visit_id uuid,
  status text not null default 'active' check (status in ('active', 'booked', 'needs_you', 'stopped')),
  status_reason text,
  taken_over_at timestamptz,
  taken_over_by uuid references public.profiles (id) on delete set null,
  handed_back_at timestamptz,
  -- The form in this chat was answered by someone who can be offered a call.
  can_book boolean not null default false,
  -- This browser created the lead, or holds its private link: it may see and change that lead's call.
  verified boolean not null default false,
  booking_id uuid references public.call_bookings (id) on delete set null,
  booked_at timestamptz,
  source text not null default 'Direct',
  page text,
  time_zone text,
  unread integer not null default 0,
  first_inbound_at timestamptz,
  last_message_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists idx_assistant_conversations_lead on public.assistant_conversations (lead_id, channel);
create index if not exists idx_assistant_conversations_org on public.assistant_conversations (org_id);
create index if not exists idx_assistant_conversations_last on public.assistant_conversations (last_message_at desc);
create index if not exists idx_assistant_conversations_visit on public.assistant_conversations (visit_id);

create table if not exists public.assistant_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.assistant_conversations (id) on delete cascade,
  sender text not null check (sender in ('assistant', 'owner', 'lead', 'note')),
  body text not null,
  status text not null default 'sent' check (status in ('received', 'queued', 'sending', 'sent', 'delivered', 'failed')),
  error text,
  -- Twilio's or Resend's ID of this message, so one that arrives twice is kept once.
  provider_id text unique,
  email_id uuid references public.automated_emails (id) on delete set null,
  attempts integer not null default 0,
  attempted_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_assistant_messages_conversation on public.assistant_messages (conversation_id, created_at);
create index if not exists idx_assistant_messages_queued on public.assistant_messages (created_at) where status in ('queued', 'sending');
create index if not exists idx_assistant_messages_created on public.assistant_messages (created_at);

-- What each answer from the AI model cost. No words in it.
create table if not exists public.assistant_usage (
  id bigint generated always as identity primary key,
  conversation_id uuid references public.assistant_conversations (id) on delete set null,
  model text not null,
  input_tokens integer not null,
  cache_write_tokens integer not null default 0,
  cache_read_tokens integer not null default 0,
  output_tokens integer not null,
  cost numeric(10, 6) not null,
  created_at timestamptz not null default now()
);
create index if not exists idx_assistant_usage_created on public.assistant_usage (created_at);

-- Numbers that asked for no more texts: the last ten digits. START takes one off again.
create table if not exists public.text_stops (
  phone_key text primary key,
  created_at timestamptz not null default now()
);

-- ---------- unfinished free assessments ----------
create table if not exists public.assessment_drafts (
  id uuid primary key default gen_random_uuid(),
  -- The key in the pick-up email's link.
  token text not null unique,
  -- The token the form gave this browser: the lead's, or its repeat form's.
  form_token text not null unique,
  lead_id uuid not null references public.leads (id) on delete cascade,
  -- Question id -> 0 to 3, or null for "doesn't apply".
  answers jsonb not null default '{}'::jsonb,
  position integer not null default 0,
  last_answer_at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_assessment_drafts_open on public.assessment_drafts (last_answer_at) where finished_at is null;
create index if not exists idx_assessment_drafts_lead on public.assessment_drafts (lead_id);

-- ---------- access: VERUS staff may read, only the server writes ----------
do $$
declare t text;
begin
  foreach t in array array['assistant_settings', 'assistant_conversations', 'assistant_messages', 'assistant_usage', 'text_stops', 'assessment_drafts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_staff_read', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.fn_is_verus_staff())', t || '_staff_read', t);
  end loop;
end $$;
-- The two keys that open a chat or an assessment stay out of every browser, staff included.
revoke select on public.assistant_conversations, public.assessment_drafts from authenticated;
grant select (id, channel, lead_id, org_id, submission_id, visit_id, status, status_reason, taken_over_at, taken_over_by, handed_back_at, can_book, verified, booking_id, booked_at, source, page, time_zone, unread, first_inbound_at, last_message_at, created_at) on public.assistant_conversations to authenticated;
grant select (id, lead_id, position, last_answer_at, finished_at, created_at) on public.assessment_drafts to authenticated;
