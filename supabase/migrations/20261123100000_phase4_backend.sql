-- Phase 4 backend: member invitations, consent-backed portfolio media and bounded salon reads.
-- All user-facing functions derive the caller from auth.uid(); trusted cleanup runs only in an
-- Edge Function using the service role.

-- ---------------------------------------------------------------------------------------------
-- Salon membership: pending invitations require an explicit acceptance from the verified invitee.
-- ---------------------------------------------------------------------------------------------
create table private.salon_invitations (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons (id) on delete cascade,
  invited_email text not null,
  role public.salon_member_role not null check (role <> 'owner'),
  invited_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  revoked_at timestamptz,
  constraint salon_invitations_email_format check (
    invited_email = lower(btrim(invited_email))
    and char_length(invited_email) between 3 and 254
    and invited_email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  ),
  constraint salon_invitations_expiry check (expires_at > created_at)
);

create index salon_invitations_salon_pending_idx
  on private.salon_invitations (salon_id, expires_at)
  where accepted_at is null and revoked_at is null;

revoke all on table private.salon_invitations from public, anon, authenticated, service_role;

create or replace function public.invite_salon_member(
  p_salon_id uuid,
  p_email text,
  p_role public.salon_member_role
)
returns table (invitation_id uuid, invited_email text, role public.salon_member_role, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text := lower(btrim(p_email));
  v_invitation_id uuid;
  v_expires_at timestamptz;
begin
  if v_uid is null or not private.has_salon_role(p_salon_id, '{owner}'::public.salon_member_role[]) then
    raise exception 'NOT_AUTHORIZED' using errcode = 'PT403';
  end if;
  if p_role is null or p_role not in ('manager', 'staff') or v_email is null
    or char_length(v_email) not between 3 and 254
    or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'
  then
    raise exception 'INVALID_INVITATION' using errcode = 'PT422';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('salon-invitations:' || p_salon_id::text, 0)
  );
  if exists (
    select 1 from auth.users u
    join public.salon_members m on m.user_id = u.id
    where m.salon_id = p_salon_id and lower(u.email) = v_email
  ) then
    raise exception 'MEMBER_EXISTS' using errcode = 'PT409';
  end if;

  update private.salon_invitations i
  set revoked_at = now()
  where i.salon_id = p_salon_id and i.invited_email = v_email
    and i.accepted_at is null and i.revoked_at is null
    and i.expires_at <= now();

  if (select count(*) from private.salon_invitations i
      where i.salon_id = p_salon_id and i.accepted_at is null
        and i.revoked_at is null and i.expires_at > now()) >= 100 then
    raise exception 'INVITATION_LIMIT_REACHED' using errcode = 'PT429';
  end if;

  update private.salon_invitations i
  set revoked_at = now()
  where i.salon_id = p_salon_id and i.invited_email = v_email
    and i.accepted_at is null and i.revoked_at is null;

  insert into private.salon_invitations as invitation (salon_id, invited_email, role, invited_by)
  values (p_salon_id, v_email, p_role, v_uid)
  returning invitation.id, invitation.expires_at
  into v_invitation_id, v_expires_at;

  return query select v_invitation_id, v_email, p_role, v_expires_at;
end;
$$;

create or replace function public.accept_salon_invitation(p_invitation_id uuid)
returns public.salon_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_confirmed_at timestamptz;
  v_invitation private.salon_invitations%rowtype;
  v_member public.salon_members%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHORIZED' using errcode = 'PT403';
  end if;

  select lower(u.email), u.email_confirmed_at
  into v_email, v_confirmed_at
  from auth.users u
  where u.id = v_uid;

  if v_confirmed_at is null or v_email is null then
    raise exception 'EMAIL_NOT_VERIFIED' using errcode = 'PT403';
  end if;

  select i.* into v_invitation
  from private.salon_invitations i
  where i.id = p_invitation_id
  for update;

  if not found or v_invitation.invited_email <> v_email
    or v_invitation.accepted_at is not null or v_invitation.revoked_at is not null
    or v_invitation.expires_at <= now()
  then
    raise exception 'INVITATION_UNAVAILABLE' using errcode = 'PT404';
  end if;

  if exists (
    select 1 from public.salon_members m
    where m.salon_id = v_invitation.salon_id and m.user_id = v_uid
  ) then
    raise exception 'MEMBER_EXISTS' using errcode = 'PT409';
  end if;

  insert into public.salon_members (salon_id, user_id, role)
  values (v_invitation.salon_id, v_uid, v_invitation.role)
  returning * into v_member;

  update private.salon_invitations
  set accepted_at = now()
  where id = v_invitation.id;

  return v_member;
end;
$$;

create or replace function public.revoke_salon_invitation(p_invitation_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update private.salon_invitations i
  set revoked_at = now()
  where i.id = p_invitation_id and i.accepted_at is null and i.revoked_at is null
    and private.has_salon_role(i.salon_id, '{owner}'::public.salon_member_role[]);
  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

-- The owner may remove non-owner members, but membership rows can only be created by acceptance.
drop policy salon_members_insert_owner on public.salon_members;
revoke insert (salon_id, user_id, role) on table public.salon_members from authenticated;

revoke all on function public.invite_salon_member(uuid, text, public.salon_member_role) from public, anon;
revoke all on function public.accept_salon_invitation(uuid) from public, anon;
revoke all on function public.revoke_salon_invitation(uuid) from public, anon;
grant execute on function public.invite_salon_member(uuid, text, public.salon_member_role) to authenticated;
grant execute on function public.accept_salon_invitation(uuid) to authenticated;
grant execute on function public.revoke_salon_invitation(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Portfolio consent. Salon copies are marked by a consent id and excluded from public reads after
-- revocation. The trusted Edge worker physically removes the public Storage object.
-- ---------------------------------------------------------------------------------------------
create table public.portfolio_consents (
  id uuid primary key default gen_random_uuid(),
  salon_id uuid not null references public.salons (id) on delete cascade,
  source_media_id uuid not null references public.media (id) on delete cascade,
  customer_id uuid not null references auth.users (id) on delete cascade,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  constraint portfolio_consents_salon_id_id_key unique (salon_id, id)
);

create index portfolio_consents_customer_idx on public.portfolio_consents (customer_id, granted_at desc);
create unique index portfolio_consents_active_source_idx
  on public.portfolio_consents (salon_id, source_media_id)
  where revoked_at is null;
alter table public.portfolio_consents enable row level security;

create policy portfolio_consents_select on public.portfolio_consents
  for select to authenticated
  using (customer_id = (select auth.uid()) or private.is_salon_member(salon_id));

revoke all on table public.portfolio_consents from anon, authenticated;
grant select on table public.portfolio_consents to authenticated;

create or replace function private.storage_private_media_can_write(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_parts text[] := pg_catalog.string_to_array(p_name, '/');
  v_salon_id uuid;
begin
  if v_uid is null or p_name is null then
    return false;
  end if;

  if v_parts[1] = 'customers' and pg_catalog.cardinality(v_parts) = 3 then
    return v_parts[2] = v_uid::text and v_parts[3] <> ''
      and not exists (
        select 1
        from public.media m
        join public.portfolio_consents c on c.source_media_id = m.id
        where m.object_path = p_name and m.owner_id = v_uid and c.revoked_at is null
      );
  end if;

  if v_parts[1] = 'salons' and v_parts[3] = 'clients' and pg_catalog.cardinality(v_parts) = 5
    and v_parts[5] <> ''
  then
    v_salon_id := private.try_uuid(v_parts[2]);
    return v_salon_id is not null
      and private.is_salon_member(v_salon_id)
      and exists (
        select 1 from public.client_salon_profiles p
        where p.salon_id = v_salon_id and p.id = private.try_uuid(v_parts[4])
      );
  end if;

  return false;
end;
$$;

create table private.portfolio_media_cleanup (
  id bigint generated always as identity primary key,
  bucket text not null check (bucket = 'salon-public'),
  object_path text not null,
  queued_at timestamptz not null default now(),
  attempts integer not null default 0,
  claimed_at timestamptz,
  cleaned_at timestamptz,
  unique (bucket, object_path)
);
revoke all on table private.portfolio_media_cleanup from public, anon, authenticated, service_role;

alter table public.media add column portfolio_consent_id uuid;
alter table public.media
  add constraint media_portfolio_consent_fk
  foreign key (salon_id, portfolio_consent_id)
  references public.portfolio_consents (salon_id, id) on delete cascade;
create index media_portfolio_consent_id_idx on public.media (portfolio_consent_id)
  where portfolio_consent_id is not null;
grant insert (portfolio_consent_id) on table public.media to authenticated;

create or replace function private.storage_salon_public_can_write(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts text[] := pg_catalog.string_to_array(p_name, '/');
  v_salon_id uuid;
  v_consent_id uuid;
begin
  if p_name is null or pg_catalog.cardinality(v_parts) <> 3 or v_parts[3] = '' then
    return false;
  end if;
  v_salon_id := private.try_uuid(v_parts[1]);
  if v_parts[2] = 'gallery'
    and pg_catalog.substr(v_parts[3], 37, 1) = '-'
    and pg_catalog.substr(v_parts[3], 1, 36) ~*
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then
    v_consent_id := private.try_uuid(pg_catalog.substr(v_parts[3], 1, 36));
    return private.has_salon_role(v_salon_id, '{owner,manager}'::public.salon_member_role[])
      and exists (
        select 1 from public.portfolio_consents c
        where c.id = v_consent_id and c.salon_id = v_salon_id and c.revoked_at is null
      );
  end if;
  return v_parts[2] in ('logo', 'cover', 'gallery', 'staff')
    and coalesce(
      private.has_salon_role(v_salon_id, '{owner,manager}'::public.salon_member_role[]),
      false
    );
end;
$$;

create function private.validate_portfolio_media()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.portfolio_consent_id is null then
    return new;
  end if;
  if new.bucket <> 'salon-public' or new.purpose <> 'salon_gallery'
    or pg_catalog.substr(pg_catalog.split_part(new.object_path, '/', 3), 37, 1) <> '-'
    or private.try_uuid(pg_catalog.substr(
      pg_catalog.split_part(new.object_path, '/', 3), 1, 36
    )) <> new.portfolio_consent_id
    or not exists (
      select 1 from public.portfolio_consents c
      join public.media source on source.id = c.source_media_id
      join public.bookings b on b.id = source.booking_id and b.salon_id = c.salon_id
      where c.id = new.portfolio_consent_id and c.salon_id = new.salon_id
        and c.revoked_at is null and source.bucket = 'private-media'
        and source.purpose = 'booking_reference' and source.owner_id = c.customer_id
        and source.deleted_at is null and b.customer_id = c.customer_id
    )
  then
    raise exception 'PORTFOLIO_CONSENT_REQUIRED' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger media_validate_portfolio_consent
  before insert or update of portfolio_consent_id on public.media
  for each row execute function private.validate_portfolio_media();

create function private.queue_portfolio_media_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.portfolio_consent_id is not null and old.bucket = 'salon-public' then
    insert into private.portfolio_media_cleanup (bucket, object_path)
    values (old.bucket, old.object_path)
    on conflict (bucket, object_path) do update
    set queued_at = now(), claimed_at = null, cleaned_at = null;
  end if;
  return old;
end;
$$;

create trigger media_queue_portfolio_delete
  before delete on public.media
  for each row execute function private.queue_portfolio_media_delete();
revoke all on function private.queue_portfolio_media_delete() from public, anon, authenticated, service_role;

create or replace function public.grant_portfolio_consent(p_source_media_id uuid)
returns public.portfolio_consents
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_salon_id uuid;
  v_consent public.portfolio_consents%rowtype;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHORIZED' using errcode = 'PT403';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('portfolio-consent:' || p_source_media_id::text, 0)
  );
  select b.salon_id into v_salon_id
  from public.media m
  join public.bookings b on b.id = m.booking_id
  where m.id = p_source_media_id and m.owner_id = v_uid
    and m.bucket = 'private-media' and m.purpose = 'booking_reference'
    and m.deleted_at is null and b.customer_id = v_uid;
  if v_salon_id is null then
    raise exception 'NOT_FOUND' using errcode = 'PT404';
  end if;

  update public.portfolio_consents
  set revoked_at = null, granted_at = now()
  where source_media_id = p_source_media_id and customer_id = v_uid
    and salon_id = v_salon_id and revoked_at is not null;

  select * into v_consent from public.portfolio_consents c
  where c.source_media_id = p_source_media_id and c.customer_id = v_uid
    and c.salon_id = v_salon_id and c.revoked_at is null;
  if not found then
    insert into public.portfolio_consents (salon_id, source_media_id, customer_id)
    values (v_salon_id, p_source_media_id, v_uid)
    returning * into v_consent;
  end if;
  return v_consent;
end;
$$;

create or replace function public.revoke_portfolio_consent(p_consent_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_count integer;
  v_source_media_id uuid;
  v_salon_id uuid;
begin
  select c.source_media_id, c.salon_id
  into v_source_media_id, v_salon_id
  from public.portfolio_consents c
  where c.id = p_consent_id and c.customer_id = v_uid;
  if not found then
    return false;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('portfolio-consent:' || v_source_media_id::text, 0)
  );

  update public.portfolio_consents c
  set revoked_at = now()
  where c.id = p_consent_id and c.customer_id = v_uid and c.revoked_at is null;
  get diagnostics v_count = row_count;
  if v_count = 0 then
    return false;
  end if;

  with retired as (
    update public.media m
    set deleted_at = now()
    where m.portfolio_consent_id = p_consent_id and m.deleted_at is null
    returning m.bucket, m.object_path
  ), objects_to_remove as (
    select r.bucket, r.object_path from retired r
    union
    select o.bucket_id, o.name
    from storage.objects o
    where o.bucket_id = 'salon-public'
      and o.name like v_salon_id::text || '/gallery/' || p_consent_id::text || '-%'
  )
  insert into private.portfolio_media_cleanup (bucket, object_path)
  select o.bucket, o.object_path from objects_to_remove o
  on conflict (bucket, object_path) do update
  set queued_at = now(), claimed_at = null, cleaned_at = null;
  return true;
end;
$$;

revoke all on function public.grant_portfolio_consent(uuid) from public, anon;
revoke all on function public.revoke_portfolio_consent(uuid) from public, anon;
grant execute on function public.grant_portfolio_consent(uuid) to authenticated;
grant execute on function public.revoke_portfolio_consent(uuid) to authenticated;
revoke all on function private.validate_portfolio_media() from public, anon, authenticated, service_role;

create or replace function public.claim_portfolio_media_cleanup(p_limit integer default 50)
returns table (cleanup_id bigint, bucket text, object_path text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_limit is null or p_limit not between 1 and 200 then
    raise exception 'INVALID_LIMIT' using errcode = '22023';
  end if;
  return query
  with claimed as (
    select q.id
    from private.portfolio_media_cleanup q
    where q.cleaned_at is null
      and (q.claimed_at is null or q.claimed_at < now() - interval '5 minutes')
    order by q.queued_at
    limit p_limit
    for update skip locked
  )
  update private.portfolio_media_cleanup q
  set claimed_at = now(), attempts = q.attempts + 1
  from claimed c
  where q.id = c.id
  returning q.id, q.bucket, q.object_path;
end;
$$;

create or replace function public.complete_portfolio_media_cleanup(p_cleanup_id bigint, p_cleaned boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_cleaned is null then
    raise exception 'INVALID_CLEANUP_RESULT' using errcode = '22023';
  end if;
  update private.portfolio_media_cleanup q
  set cleaned_at = case when p_cleaned then now() else null end,
      claimed_at = null
  where q.id = p_cleanup_id and q.cleaned_at is null and q.claimed_at is not null;
  get diagnostics v_count = row_count;
  return v_count > 0;
end;
$$;

revoke all on function public.claim_portfolio_media_cleanup(integer) from public, anon, authenticated;
revoke all on function public.complete_portfolio_media_cleanup(bigint, boolean) from public, anon, authenticated;
grant execute on function public.claim_portfolio_media_cleanup(integer) to service_role;
grant execute on function public.complete_portfolio_media_cleanup(bigint, boolean) to service_role;

-- ---------------------------------------------------------------------------------------------
-- Salon appointment calendar: fixed projection and strict date/window/page bounds.
-- ---------------------------------------------------------------------------------------------
create function public.get_salon_calendar(
  p_salon_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_limit integer default 100,
  p_offset integer default 0
)
returns table (
  id uuid,
  staff_id uuid,
  staff_name text,
  client_profile_id uuid,
  client_name text,
  client_phone text,
  start_at timestamptz,
  end_at timestamptz,
  status public.booking_status,
  services text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null
    or not private.is_salon_member(p_salon_id)
  then
    raise exception 'NOT_AUTHORIZED' using errcode = 'PT403';
  end if;
  if p_from is null or p_to is null or p_to <= p_from
    or p_to > p_from + interval '31 days'
    or p_limit is null or p_limit not between 1 and 200
    or p_offset is null or p_offset not between 0 and 5000
  then
    raise exception 'INVALID_CALENDAR_RANGE' using errcode = 'PT422';
  end if;

  return query
  select b.id, b.staff_id, st.display_name, b.client_profile_id, cp.display_name, cp.phone,
         b.start_at, b.end_at, b.status,
         coalesce(array(
           select bs.service_name from public.booking_services bs
           where bs.booking_id = b.id order by bs.position
         ), array[]::text[])
  from public.bookings b
  join public.staff st on st.id = b.staff_id and st.salon_id = b.salon_id
  join public.client_salon_profiles cp on cp.id = b.client_profile_id and cp.salon_id = b.salon_id
  where b.salon_id = p_salon_id and b.start_at >= p_from and b.start_at < p_to
  order by b.start_at, b.id
  limit p_limit offset p_offset;
end;
$$;

revoke all on function public.get_salon_calendar(uuid, timestamptz, timestamptz, integer, integer)
  from public, anon;
grant execute on function public.get_salon_calendar(uuid, timestamptz, timestamptz, integer, integer)
  to authenticated;
