-- Phase 1 identity: profiles, platform roles, sign-up trigger. Contract: docs/database/erd.md §3.2,
-- docs/security/rls-matrix.md §3.

-- ---------------------------------------------------------------------------------------------
-- profiles: one row per auth user, created by private.handle_new_user()
-- ---------------------------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '',
  phone text,
  locale public.app_locale not null default 'fr',
  account_type public.account_type not null default 'customer',
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_full_name_length check (char_length(full_name) <= 120),
  constraint profiles_phone_format check (phone ~ '^\+212[5-8][0-9]{8}$'),
  constraint profiles_avatar_path_length check (char_length(avatar_path) between 1 and 512)
);

comment on table public.profiles is 'One row per auth user (created by private.handle_new_user).';
comment on column public.profiles.account_type is
  'Onboarding hint only (customer or business). Never used for authorization.';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- platform_roles: no API writes; granted by SQL runbook or a future audited admin RPC
-- ---------------------------------------------------------------------------------------------
create table public.platform_roles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role public.platform_role not null,
  granted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create index platform_roles_granted_by_idx on public.platform_roles (granted_by);

comment on table public.platform_roles is
  'Platform staff (admin, moderator). Written only by SQL runbook or audited admin RPC.';

-- ---------------------------------------------------------------------------------------------
-- RLS helper: is the caller a platform admin?
-- ---------------------------------------------------------------------------------------------
create function private.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_roles pr
    where pr.user_id = (select auth.uid())
      and pr.role = 'admin'
  );
$$;

revoke all on function private.is_platform_admin() from public;
grant execute on function private.is_platform_admin() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Sign-up trigger. Metadata contract (erd.md §3.2): { full_name, locale, account_type }.
-- Unknown keys are ignored and invalid values fall back to defaults: sign-up never fails here.
-- ---------------------------------------------------------------------------------------------
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meta jsonb := new.raw_user_meta_data;
  v_full_name text := '';
  v_locale public.app_locale := 'fr';
  v_account_type public.account_type := 'customer';
begin
  if v_meta is not null and pg_catalog.jsonb_typeof(v_meta) = 'object' then
    if pg_catalog.jsonb_typeof(v_meta -> 'full_name') = 'string' then
      -- Trim surrounding whitespace, cap at 120 characters, trim again after the cut.
      v_full_name := pg_catalog.regexp_replace(
        v_meta ->> 'full_name', '^[[:space:]]+|[[:space:]]+$', '', 'g');
      v_full_name := pg_catalog.regexp_replace(
        pg_catalog.left(v_full_name, 120), '[[:space:]]+$', '');
    end if;

    if pg_catalog.jsonb_typeof(v_meta -> 'locale') = 'string'
      and (v_meta ->> 'locale') in ('ar', 'fr', 'en') then
      v_locale := (v_meta ->> 'locale')::public.app_locale;
    end if;

    if pg_catalog.jsonb_typeof(v_meta -> 'account_type') = 'string'
      and (v_meta ->> 'account_type') in ('customer', 'business') then
      v_account_type := (v_meta ->> 'account_type')::public.account_type;
    end if;
  end if;

  insert into public.profiles (id, full_name, locale, account_type)
  values (new.id, v_full_name, v_locale, v_account_type)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------------------------
-- RLS and grants
-- ---------------------------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.platform_roles enable row level security;

create policy profiles_select_own_or_admin on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_platform_admin()));

create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy platform_roles_select_own_or_admin on public.platform_roles
  for select to authenticated
  using (user_id = (select auth.uid()) or (select private.is_platform_admin()));

revoke all on table public.profiles from anon, authenticated;
revoke all on table public.platform_roles from anon, authenticated;

grant select on table public.profiles to authenticated;
grant update (full_name, phone, locale, account_type, avatar_path)
  on table public.profiles to authenticated;

grant select on table public.platform_roles to authenticated;
