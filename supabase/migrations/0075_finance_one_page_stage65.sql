-- Stage 65 — Finance (business lines, Stripe payments, clients who pay another way, costs)
-- and the reason, who and when behind a stage change.
-- Additive only. Safe to run twice. No amounts are created here.

-- ====================================================================
-- 1. Why a business changed stage, and whether a rule or a person did it.
-- ====================================================================
alter table public.opportunity_stage_history add column if not exists reason text;
alter table public.opportunity_stage_history add column if not exists automatic boolean;
comment on column public.opportunity_stage_history.automatic is 'true: a rule did it. false: a person did. null: recorded before Stage 65.';

-- What is on file for the businesses turned away before this stage. Matched by
-- record id and by the reason Stage 61 stored, so nothing else can be touched.
-- The stored reason of the first two was "Disqualified: not a business owner or manager",
-- though neither was ever asked their role: both were stopped over their company name.
update public.opportunity_stage_history h
   set automatic = true, reason = 'company name was not a business name ("' || org.name || '")'
  from public.opportunities o join public.organizations org on org.id = o.org_id
 where h.opportunity_id = o.id and h.to_stage = 'lost' and h.changed_by is null and h.reason is null
   and o.id in ('5dc132dd-97a4-4be6-9c12-aca2076087b7', '87b4f300-f352-4f71-8284-5e90b8c456c9')
   and o.lost_reason = 'Disqualified: not a business owner or manager';
update public.opportunities o
   set lost_reason = 'Disqualified: company name was not a business name ("' || org.name || '")'
  from public.organizations org
 where org.id = o.org_id and o.id in ('5dc132dd-97a4-4be6-9c12-aca2076087b7', '87b4f300-f352-4f71-8284-5e90b8c456c9')
   and o.lost_reason = 'Disqualified: not a business owner or manager';
-- Stopped by hand; who did it was not recorded.
update public.opportunity_stage_history
   set automatic = false, reason = 'not a business owner (personal home-care inquiry from Facebook ad)'
 where opportunity_id = '41ba7590-437f-49d8-968b-33f220888802' and to_stage = 'lost' and changed_by is null and reason is null;

-- ====================================================================
-- 2. Finance. No policies on any of these tables: no login can read them.
--    Only the server does, after checking the person is a verus_admin
--    (the dashboard shows staff totals only).
-- ====================================================================
create table if not exists public.business_lines (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  -- clients: everything not claimed by another line. product_plans: Stripe subscriptions flagged as a product plan. One of each.
  role text check (role in ('clients', 'product_plans')),
  -- Stripe products that belong to this line, whatever their role says.
  stripe_product_ids text[] not null default '{}',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists uq_business_lines_role on public.business_lines (role) where role is not null;
create unique index if not exists uq_business_lines_name on public.business_lines (lower(name));
insert into public.business_lines (name, role) values ('VERUS Operating Partners', 'clients'), ('Verus Trading', 'product_plans') on conflict do nothing;

-- One row per movement of money in Stripe: a payment, a refund, a dispute, or one of Stripe's own account fees.
create table if not exists public.stripe_payments (
  id text primary key,
  kind text not null check (kind in ('payment', 'refund', 'dispute', 'fee')),
  occurred_at timestamptz not null,
  -- In dollars. Refunds and lost disputes are negative. A fee row has amount 0.
  amount numeric(12,2) not null,
  fee numeric(12,2) not null default 0,
  net numeric(12,2) not null,
  currency text not null default 'usd',
  description text,
  charge_id text,
  invoice_id text,
  subscription_id text,
  customer_id text,
  customer_name text,
  customer_email text,
  product_ids text[] not null default '{}',
  is_product_plan boolean not null default false,
  line_id uuid not null references public.business_lines(id),
  org_id uuid references public.organizations(id) on delete set null,
  synced_at timestamptz not null default now()
);
create index if not exists idx_stripe_payments_occurred on public.stripe_payments (occurred_at);
create index if not exists idx_stripe_payments_org on public.stripe_payments (org_id);
create index if not exists idx_stripe_payments_line on public.stripe_payments (line_id);

-- A client who pays some other way than Stripe.
create table if not exists public.outside_clients (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  line_id uuid not null references public.business_lines(id),
  monthly_amount numeric(12,2) not null check (monthly_amount > 0),
  start_date date not null,
  end_date date,
  payment_method text not null,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);
create index if not exists idx_outside_clients_org on public.outside_clients (org_id);

create table if not exists public.outside_client_months (
  outside_client_id uuid not null references public.outside_clients(id) on delete cascade,
  -- The first of the month the payment was for.
  month date not null check (extract(day from month) = 1),
  status text not null check (status in ('received', 'missed')),
  -- What that month was worth when it was marked, so a later price change never rewrites it.
  amount numeric(12,2) not null,
  received_on date,
  marked_by uuid references public.profiles(id) on delete set null,
  marked_at timestamptz not null default now(),
  primary key (outside_client_id, month),
  check ((status = 'received') = (received_on is not null))
);

create table if not exists public.other_revenue (
  id uuid primary key default gen_random_uuid(),
  received_on date not null,
  description text not null,
  amount numeric(12,2) not null check (amount > 0),
  line_id uuid not null references public.business_lines(id),
  org_id uuid references public.organizations(id) on delete set null,
  payment_method text,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.finance_costs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  category text not null check (category in ('software_hosting', 'advertising', 'contractors', 'data_lists', 'payment_fees', 'other')),
  amount numeric(12,2) not null check (amount > 0),
  repeats text not null check (repeats in ('monthly', 'yearly', 'once')),
  start_date date not null,
  end_date date,
  line_id uuid not null references public.business_lines(id),
  org_id uuid references public.organizations(id) on delete set null,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_date is null or end_date >= start_date)
);

-- The "Add your regular bills" suggestions the owner has waved away. Names only, never an amount.
create table if not exists public.finance_dismissed_bills (
  key text primary key,
  dismissed_at timestamptz not null default now()
);

-- Which line a Facebook campaign's spend belongs to. Empty: the clients line.
alter table public.meta_campaigns add column if not exists line_id uuid references public.business_lines(id);

do $$
declare t text;
begin
  foreach t in array array['business_lines', 'stripe_payments', 'outside_clients', 'outside_client_months', 'other_revenue', 'finance_costs', 'finance_dismissed_bills'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

-- When a subscription really ended. canceled_at is the day someone asked for it, which can be weeks earlier.
alter table public.stripe_subscriptions add column if not exists ended_at timestamptz;
