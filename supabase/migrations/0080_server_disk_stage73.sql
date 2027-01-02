-- Stage 73: how full the server is, recorded every hour. Additive.
create table if not exists public.disk_checks (
  id bigint generated always as identity primary key,
  checked_at timestamptz not null default now(),
  total_bytes bigint not null check (total_bytes > 0),
  free_bytes bigint not null check (free_bytes >= 0),
  -- What uses the most, largest first: [{"name": "Supabase", "bytes": 1}]. Only a deploy can measure it; null on the hourly rows.
  biggest jsonb
);
create index if not exists disk_checks_checked_at on public.disk_checks (checked_at desc);
alter table public.disk_checks enable row level security;
drop policy if exists disk_checks_staff_read on public.disk_checks;
create policy disk_checks_staff_read on public.disk_checks for select to authenticated using (public.fn_is_verus_staff());
revoke insert, update, delete on public.disk_checks from anon, authenticated;
notify pgrst, 'reload schema';
