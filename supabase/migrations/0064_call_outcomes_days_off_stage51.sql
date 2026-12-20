-- Stage 51 — call outcomes answered by James, federal holidays and days
-- off. Additive only. The new table follows 0063: staff-only read, no
-- write policy (every write is server-side after a staff check).

-- The counterpart of held_at. Both null = nobody has said, which counts as held.
alter table public.meetings add column missed_at timestamptz;

-- The "did the call happen?" buttons: one token per booked time, good for one answer.
alter table public.call_bookings
  add column answer_token text unique,
  add column answer_used_at timestamptz;

-- A recorded email that must wait (a no-show marked at night goes out at 9:00).
alter table public.automated_emails add column not_before timestamptz;

alter table public.automation_settings add column block_federal_holidays boolean not null default true;

create table public.booking_days_off (
  id uuid primary key default gen_random_uuid(),
  starts_on date not null,
  ends_on date not null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint booking_days_off_order check (ends_on >= starts_on)
);
create index idx_booking_days_off_ends on public.booking_days_off(ends_on);
alter table public.booking_days_off enable row level security;
create policy booking_days_off_staff_read on public.booking_days_off for select to authenticated using (public.fn_is_verus_staff());
