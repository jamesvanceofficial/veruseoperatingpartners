-- Stage 66 — outreach goes out through Resend. COMPASS asks Resend what became
-- of each outreach email, the ones not asked about for longest first. Additive.
alter table public.outreach_messages add column if not exists checked_at timestamptz;
create index if not exists idx_outreach_messages_checked on public.outreach_messages (checked_at nulls first) where provider_id is not null and bounced_at is null and complained_at is null;
