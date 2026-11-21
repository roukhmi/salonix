-- Phase 1 audit log: append-only, written only through private.write_audit_log().
-- Contract: docs/database/erd.md §3.8, docs/security/rls-matrix.md §3.

create table public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  -- No foreign keys by design: audit rows outlive the entities and users they describe.
  actor_id uuid,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  salon_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  constraint audit_logs_action_format check (
    action ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$' and char_length(action) <= 100
  ),
  constraint audit_logs_entity_type_format check (
    entity_type ~ '^[a-z][a-z0-9_]*$' and char_length(entity_type) <= 100
  ),
  constraint audit_logs_metadata_object check (jsonb_typeof(metadata) = 'object')
);

create index audit_logs_salon_id_occurred_at_idx on public.audit_logs (salon_id, occurred_at desc)
  where salon_id is not null;
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_actor_id_idx on public.audit_logs (actor_id);

comment on table public.audit_logs is
  'Append-only audit trail. Rows are written by private.write_audit_log(); update, delete and truncate raise for every role.';

-- ---------------------------------------------------------------------------------------------
-- Append-only enforcement (fires for every role, including the table owner)
-- ---------------------------------------------------------------------------------------------
create function private.audit_logs_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'AUDIT_LOGS_APPEND_ONLY'
    using hint = 'audit_logs rows can only be inserted (private.write_audit_log).';
end;
$$;

revoke all on function private.audit_logs_append_only() from public;

create trigger audit_logs_no_update_delete
  before update or delete on public.audit_logs
  for each row execute function private.audit_logs_append_only();

create trigger audit_logs_no_truncate
  before truncate on public.audit_logs
  for each statement execute function private.audit_logs_append_only();

-- ---------------------------------------------------------------------------------------------
-- Writer, called by other security definer functions (never granted to API roles)
-- ---------------------------------------------------------------------------------------------
create function private.write_audit_log(
  p_action text,
  p_entity_type text,
  p_entity_id uuid,
  p_salon_id uuid,
  p_metadata jsonb default '{}'::jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, salon_id, metadata)
  values (
    (select auth.uid()),
    p_action,
    p_entity_type,
    p_entity_id,
    p_salon_id,
    coalesce(p_metadata, '{}'::jsonb)
  )
  returning id into v_id;

  return v_id;
end;
$$;

revoke all on function private.write_audit_log(text, text, uuid, uuid, jsonb) from public;

-- ---------------------------------------------------------------------------------------------
-- RLS and grants: platform admins read; salon owners get read access in Phase 4.
-- ---------------------------------------------------------------------------------------------
alter table public.audit_logs enable row level security;

create policy audit_logs_select_admin on public.audit_logs
  for select to authenticated
  using ((select private.is_platform_admin()));

revoke all on table public.audit_logs from anon, authenticated;
revoke all on sequence public.audit_logs_id_seq from anon, authenticated;

grant select on table public.audit_logs to authenticated;
