-- Stage 60: the redesigned proposal, and a deposit with monthly payments.
-- Additive only; every existing proposal keeps its own terms.

alter table public.proposals drop constraint if exists proposals_payment_terms_check;
alter table public.proposals add constraint proposals_payment_terms_check check (payment_terms in ('paid_in_full', 'half_upfront', 'deposit_payments'));
alter table public.proposals
  add column if not exists deposit_percent integer check (deposit_percent between 1 and 90),
  add column if not exists payment_count integer check (payment_count between 1 and 24),
  add column if not exists monthly_payment_link text,
  add column if not exists valid_until date,
  add column if not exists platforms text[] not null default '{rbl-safety,etrax,verus-trading}';
comment on column public.proposals.valid_until is 'Set by hand only. Empty means 30 days after it was sent.';
comment on column public.proposals.monthly_payment_link is 'Pasted by staff, used in payment reminders. COMPASS never creates one.';

alter table public.automation_settings
  add column if not exists default_payment_terms text not null default 'deposit_payments' check (default_payment_terms in ('paid_in_full', 'half_upfront', 'deposit_payments')),
  add column if not exists default_deposit_percent integer not null default 25 check (default_deposit_percent between 1 and 90),
  add column if not exists default_payment_count integer not null default 3 check (default_payment_count between 1 and 24),
  add column if not exists payment_reminders_enabled boolean not null default true,
  add column if not exists payment_reminder_days integer not null default 3 check (payment_reminder_days between 1 and 14),
  add column if not exists payment_overdue_days integer not null default 3 check (payment_overdue_days between 1 and 60);

-- What a client owes for a build, made when their proposal is accepted.
-- number 0 is due at signing. A payment with no due_date is tied to an event
-- (kickoff, completion), so nothing is ever sent about it.
create table if not exists public.client_payments (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations (id) on delete cascade,
  proposal_id uuid not null references public.proposals (id) on delete cascade,
  number integer not null check (number >= 0),
  label text not null,
  amount numeric(12, 2) not null check (amount > 0),
  due_date date,
  due_note text,
  signed_at timestamptz not null,
  paid_on date,
  paid_source text check (paid_source in ('stripe', 'staff')),
  marked_at timestamptz,
  marked_by uuid references public.profiles (id) on delete set null,
  stripe_charge_id text unique,
  -- Stripe payments staff said were not this one; never matched again.
  ignored_charge_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (proposal_id, number)
);
create index if not exists idx_client_payments_org on public.client_payments (org_id);
create index if not exists idx_client_payments_open on public.client_payments (due_date) where paid_on is null;
drop trigger if exists trg_client_payments_updated_at on public.client_payments;
create trigger trg_client_payments_updated_at before update on public.client_payments for each row execute function public.fn_set_updated_at();

-- Staff read only. Every write is server-side; a client sees theirs through the server too.
alter table public.client_payments enable row level security;
drop policy if exists client_payments_staff_read on public.client_payments;
create policy client_payments_staff_read on public.client_payments for select to authenticated using (public.fn_is_verus_staff());
