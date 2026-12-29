-- Stage 59: internal tasks. Additive only; every existing record is kept.
--
-- Client logins are already refused the tasks table outright (0067), so an
-- internal task needs no new rule there. The flag keeps it off the client
-- screens, which are written by the server.

alter table public.tasks add column if not exists internal boolean not null default false;
comment on column public.tasks.internal is 'VERUS staff only: never shown to a client login.';

update public.tasks set internal = true where lower(btrim(title)) = 'schedule kickoff' and not internal;

-- A task made from a meeting's action item repeats its words, and clients can
-- open some meetings. Clients can't read tasks, so the look-up runs as owner.
create or replace function public.fn_task_is_internal(p_task_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.tasks t where t.id = p_task_id and t.internal) $$;
revoke all on function public.fn_task_is_internal(uuid) from public, anon;
grant execute on function public.fn_task_is_internal(uuid) to authenticated, service_role;

drop policy if exists meeting_action_items_isolation on public.meeting_action_items;
create policy meeting_action_items_isolation on public.meeting_action_items for select to authenticated using (
  public.fn_is_verus_staff()
  or (
    exists (select 1 from public.meetings m where m.id = meeting_action_items.meeting_id and m.org_id = public.fn_my_org_id())
    and (linked_task_id is null or not public.fn_task_is_internal(linked_task_id))
  )
);
