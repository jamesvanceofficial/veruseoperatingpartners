-- Stage 58, part 1 — what a client login can read.
--
-- A client login may read a table directly only if nothing in it is VERUS's
-- own: projects, support tickets and their non-internal replies, and the
-- meetings held WITH the client (never a sales call, never an internal
-- review). Everything else a client is shown (tasks, build phases, support
-- plan, released report) is read by the server with named columns, in
-- src/modules/clientPortal. Every other table is staff only.

-- Removing a login keeps the person's row, and so their name on old tickets.
alter table public.profiles add column if not exists access_removed_at timestamptz;

create or replace function public.fn_is_verus_staff()
returns boolean language plpgsql stable security definer set search_path to 'public'
as $$
begin
  return exists (
    select 1 from public.profiles
    where id = auth.uid() and role in ('verus_admin', 'verus_staff') and access_removed_at is null
  );
end;
$$;

create or replace function public.fn_my_org_id()
returns uuid language plpgsql stable security definer set search_path to 'public'
as $$
declare result uuid;
begin
  select org_id into result from public.profiles where id = auth.uid() and access_removed_at is null;
  return result;
end;
$$;

-- The server (no signed-in user behind it) may change a role; a person can't change their own.
create or replace function public.fn_prevent_self_role_change()
returns trigger language plpgsql
as $$
begin
  if auth.uid() is not null and not public.fn_is_verus_staff() then
    if new.role is distinct from old.role or new.org_id is distinct from old.org_id or new.access_removed_at is distinct from old.access_removed_at then
      raise exception 'cannot change your own role or organization';
    end if;
  end if;
  return new;
end;
$$;

-- A removed login may outlive its company.
alter table public.profiles drop constraint if exists profiles_client_requires_org;
alter table public.profiles add constraint profiles_client_requires_org
  check (role in ('verus_admin', 'verus_staff') or org_id is not null or access_removed_at is not null);

do $$
declare t text; p record;
begin
  foreach t in array array[
    'opportunities', 'opportunity_stage_history', 'organizations', 'contacts',
    'assessments', 'assessment_answers', 'assessment_category_scores', 'assessment_financial_profiles',
    'assessment_business_presence', 'assessment_workforce', 'assessment_operational_needs',
    'assessment_questions', 'assessment_categories', 'assessment_bands',
    'build_packages', 'build_package_phases', 'build_package_scope_items',
    'subscriptions', 'subscription_line_items', 'tasks', 'documents', 'client_sop_deliverables',
    'kpi_definitions', 'kpi_values', 'revenue_transactions', 'vendor_agreements', 'vendor_revenue_events'
  ] loop
    for p in select policyname from pg_policies where schemaname = 'public' and tablename = t and cmd = 'SELECT' loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('create policy %I on public.%I for select to authenticated using (public.fn_is_verus_staff())', t || '_staff_read', t);
  end loop;
end $$;

drop policy if exists meetings_isolation on public.meetings;
create policy meetings_isolation on public.meetings for select to authenticated using (
  public.fn_is_verus_staff()
  or (org_id = public.fn_my_org_id() and opportunity_id is null and meeting_type not in ('discovery_call', 'internal_verus_review'))
);
-- meeting_attendees and meeting_action_items follow: their policies look the meeting up through the rule above.
