-- Phase 2 media: the media table, the storage buckets and the storage.objects policies.
-- Contract: docs/database/phase-2-contracts.md §3 and §6, docs/database/erd.md §3.6,
-- docs/security/rls-matrix.md §3 (media) and §5 (storage).
--
-- Path layout (first segment decides ownership):
--   salon-public:  {salon_id}/{logo|cover|gallery|staff}/{file}
--   private-media: customers/{user_id}/{file}
--                  salons/{salon_id}/clients/{client_profile_id}/{file}

-- ---------------------------------------------------------------------------------------------
-- media
-- ---------------------------------------------------------------------------------------------
create table public.media (
  id uuid primary key default gen_random_uuid(),
  bucket text not null,
  object_path text not null,
  owner_id uuid default auth.uid() references auth.users (id) on delete set null,
  salon_id uuid references public.salons (id) on delete cascade,
  purpose public.media_purpose not null,
  booking_id uuid references public.bookings (id) on delete set null,
  client_history_id uuid references public.client_service_history (id) on delete set null,
  mime_type text not null,
  size_bytes integer not null,
  width integer,
  height integer,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint media_bucket_object_path_key unique (bucket, object_path),
  constraint media_bucket_allowed check (bucket in ('salon-public', 'private-media')),
  constraint media_object_path_format check (
    char_length(object_path) between 3 and 512 and object_path !~ '(^/|/$|//|\.\.)'
  ),
  constraint media_mime_type_allowed check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  constraint media_size_bytes_range check (size_bytes between 1 and 5242880),
  constraint media_width_range check (width between 1 and 20000),
  constraint media_height_range check (height between 1 and 20000)
);

create index media_salon_id_idx on public.media (salon_id);
create index media_owner_id_idx on public.media (owner_id);
create index media_booking_id_idx on public.media (booking_id);
create index media_client_history_id_idx on public.media (client_history_id);

-- ---------------------------------------------------------------------------------------------
-- Helpers. try_uuid never raises (policies must not error on a malformed path segment).
-- ---------------------------------------------------------------------------------------------
create function private.try_uuid(p_value text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return p_value::uuid;
  end if;
  return null;
end;
$$;

revoke all on function private.try_uuid(text) from public;

-- Is the caller a member of the salon of this booking? (reference photos)
create function private.is_booking_salon_member(p_booking_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.bookings b
    join public.salon_members m on m.salon_id = b.salon_id
    where b.id = p_booking_id
      and m.user_id = (select auth.uid())
  );
$$;

-- Is this client history entry shared with the caller (the client of that CRM record)?
create function private.is_shared_client_history(p_client_history_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.client_service_history h
    join public.client_salon_profiles p on p.id = h.client_profile_id and p.salon_id = h.salon_id
    where h.id = p_client_history_id
      and h.shared_with_client
      and p.customer_id = (select auth.uid())
  );
$$;

-- Insert rules for media rows: bucket, purpose, path and links must agree, and the caller must
-- own the path (rls-matrix.md §3 and §5).
create function private.can_insert_media(
  p_bucket text,
  p_object_path text,
  p_salon_id uuid,
  p_purpose public.media_purpose,
  p_booking_id uuid,
  p_client_history_id uuid
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_parts text[] := pg_catalog.string_to_array(p_object_path, '/');
  v_count integer := coalesce(pg_catalog.cardinality(pg_catalog.string_to_array(p_object_path, '/')), 0);
begin
  if v_uid is null or p_object_path is null then
    return false;
  end if;

  if p_bucket = 'salon-public' then
    return p_purpose in ('salon_logo', 'salon_cover', 'salon_gallery', 'staff_avatar')
      and p_salon_id is not null
      and p_booking_id is null
      and p_client_history_id is null
      and v_count = 3
      and v_parts[1] = p_salon_id::text
      and v_parts[2] = case p_purpose
        when 'salon_logo' then 'logo'
        when 'salon_cover' then 'cover'
        when 'salon_gallery' then 'gallery'
        when 'staff_avatar' then 'staff'
      end
      and v_parts[3] <> ''
      and private.has_salon_role(p_salon_id, '{owner,manager}'::public.salon_member_role[]);
  end if;

  if p_bucket <> 'private-media' then
    return false;
  end if;

  if p_purpose = 'profile_avatar' then
    return p_salon_id is null and p_booking_id is null and p_client_history_id is null
      and v_count = 3 and v_parts[1] = 'customers' and v_parts[2] = v_uid::text and v_parts[3] <> '';
  end if;

  if p_purpose = 'booking_reference' then
    return p_client_history_id is null
      and v_count = 3 and v_parts[1] = 'customers' and v_parts[2] = v_uid::text and v_parts[3] <> ''
      and exists (
        select 1
        from public.bookings b
        where b.id = p_booking_id
          and b.customer_id = v_uid
          and (p_salon_id is null or p_salon_id = b.salon_id)
      );
  end if;

  if p_purpose = 'client_history' then
    return p_salon_id is not null
      and p_booking_id is null
      and v_count = 5
      and v_parts[1] = 'salons'
      and v_parts[2] = p_salon_id::text
      and v_parts[3] = 'clients'
      and v_parts[5] <> ''
      and private.is_salon_member(p_salon_id)
      and exists (
        select 1
        from public.client_salon_profiles p
        where p.salon_id = p_salon_id
          and p.id = private.try_uuid(v_parts[4])
      )
      and (
        p_client_history_id is null
        or exists (
          select 1
          from public.client_service_history h
          where h.id = p_client_history_id
            and h.salon_id = p_salon_id
            and h.client_profile_id = private.try_uuid(v_parts[4])
        )
      );
  end if;

  return false;
end;
$$;

revoke all on function private.is_booking_salon_member(uuid) from public;
revoke all on function private.is_shared_client_history(uuid) from public;
revoke all on function private.can_insert_media(text, text, uuid, public.media_purpose, uuid, uuid)
  from public;
grant execute on function private.is_booking_salon_member(uuid) to authenticated;
grant execute on function private.is_shared_client_history(uuid) to authenticated;
grant execute on function private.can_insert_media(text, text, uuid, public.media_purpose, uuid, uuid)
  to authenticated;

-- ---------------------------------------------------------------------------------------------
-- media RLS and grants
-- ---------------------------------------------------------------------------------------------
alter table public.media enable row level security;

-- Public purposes of published salons (logo, cover, gallery, staff avatars).
create policy media_select_public_anon on public.media
  for select to anon
  using (
    bucket = 'salon-public'
    and purpose in ('salon_logo', 'salon_cover', 'salon_gallery', 'staff_avatar')
    and deleted_at is null
    and private.is_salon_public(salon_id)
  );

-- Signed-in: public media, own uploads, media of the caller's salons, reference photos of the
-- caller's salons' bookings, client-history photos shared with the caller, everything for admins.
create policy media_select_authenticated on public.media
  for select to authenticated
  using (
    (
      bucket = 'salon-public'
      and purpose in ('salon_logo', 'salon_cover', 'salon_gallery', 'staff_avatar')
      and deleted_at is null
      and private.is_salon_public(salon_id)
    )
    or owner_id = (select auth.uid())
    or (salon_id is not null and private.is_salon_member(salon_id))
    or (booking_id is not null and private.is_booking_salon_member(booking_id))
    or (client_history_id is not null and private.is_shared_client_history(client_history_id))
    or (select private.is_platform_admin())
  );

create policy media_insert_own on public.media
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and private.can_insert_media(bucket, object_path, salon_id, purpose, booking_id, client_history_id)
  );

-- Own uploads; owners/managers also delete their salon's media (not customers' reference photos).
create policy media_delete_own_or_salon on public.media
  for delete to authenticated
  using (
    owner_id = (select auth.uid())
    or (
      salon_id is not null
      and purpose in ('salon_logo', 'salon_cover', 'salon_gallery', 'staff_avatar', 'client_history')
      and private.has_salon_role(salon_id, '{owner,manager}'::public.salon_member_role[])
    )
  );

revoke all on table public.media from anon, authenticated;

grant select on table public.media to anon;
grant select, delete on table public.media to authenticated;
grant insert (
  bucket, object_path, salon_id, purpose, booking_id, client_history_id, mime_type, size_bytes,
  width, height
) on table public.media to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Storage buckets, created by migration so every environment has them (5 MiB, JPEG/PNG/WebP).
-- ---------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('salon-public', 'salon-public', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('private-media', 'private-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  name = excluded.name,
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------------------------
-- Storage path checks (security definer: they read memberships, bookings and CRM rows whatever
-- the caller's own table privileges). They never raise on malformed paths.
-- ---------------------------------------------------------------------------------------------

-- salon-public read (list / authenticated download; public URLs bypass policies): objects of
-- published salons, plus members and admins.
create function private.storage_salon_public_can_read(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    private.is_salon_public(private.try_uuid(pg_catalog.split_part(p_name, '/', 1)))
    or private.is_salon_member(private.try_uuid(pg_catalog.split_part(p_name, '/', 1)))
    or private.is_platform_admin(),
    false
  );
$$;

-- salon-public write: owner/manager of {salon_id}, path {salon_id}/{logo|cover|gallery|staff}/{file}.
create function private.storage_salon_public_can_write(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_parts text[] := pg_catalog.string_to_array(p_name, '/');
begin
  if p_name is null or pg_catalog.cardinality(v_parts) <> 3 or v_parts[3] = '' then
    return false;
  end if;
  return v_parts[2] in ('logo', 'cover', 'gallery', 'staff')
    and coalesce(
      private.has_salon_role(private.try_uuid(v_parts[1]), '{owner,manager}'::public.salon_member_role[]),
      false
    );
end;
$$;

-- private-media read:
--   customers/{user_id}/…: that customer; members of a salon whose booking a media row links the
--     object to.
--   salons/{salon_id}/clients/{client_profile_id}/…: salon members; the client only when a media
--     row links the object to a history entry shared with them.
create function private.storage_private_media_can_read(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_parts text[] := pg_catalog.string_to_array(p_name, '/');
begin
  if v_uid is null or p_name is null then
    return false;
  end if;

  if v_parts[1] = 'customers' and pg_catalog.cardinality(v_parts) = 3 then
    return v_parts[2] = v_uid::text
      or exists (
        select 1
        from public.media m
        join public.bookings b on b.id = m.booking_id
        join public.salon_members sm on sm.salon_id = b.salon_id
        where m.bucket = 'private-media'
          and m.object_path = p_name
          and m.deleted_at is null
          and sm.user_id = v_uid
      );
  end if;

  if v_parts[1] = 'salons' and v_parts[3] = 'clients' and pg_catalog.cardinality(v_parts) = 5 then
    return coalesce(private.is_salon_member(private.try_uuid(v_parts[2])), false)
      or exists (
        select 1
        from public.media m
        join public.client_service_history h on h.id = m.client_history_id
        join public.client_salon_profiles p on p.id = h.client_profile_id and p.salon_id = h.salon_id
        where m.bucket = 'private-media'
          and m.object_path = p_name
          and m.deleted_at is null
          and h.shared_with_client
          and h.salon_id::text = v_parts[2]
          and p.id::text = v_parts[4]
          and p.customer_id = v_uid
      );
  end if;

  return false;
end;
$$;

-- private-media write/delete: the customer in their own folder; salon members (owner, manager,
-- staff) under a client profile of their salon.
create function private.storage_private_media_can_write(p_name text)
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
    return v_parts[2] = v_uid::text and v_parts[3] <> '';
  end if;

  if v_parts[1] = 'salons' and v_parts[3] = 'clients' and pg_catalog.cardinality(v_parts) = 5
    and v_parts[5] <> ''
  then
    v_salon_id := private.try_uuid(v_parts[2]);
    return v_salon_id is not null
      and private.is_salon_member(v_salon_id)
      and exists (
        select 1
        from public.client_salon_profiles p
        where p.salon_id = v_salon_id
          and p.id = private.try_uuid(v_parts[4])
      );
  end if;

  return false;
end;
$$;

revoke all on function private.storage_salon_public_can_read(text) from public;
revoke all on function private.storage_salon_public_can_write(text) from public;
revoke all on function private.storage_private_media_can_read(text) from public;
revoke all on function private.storage_private_media_can_write(text) from public;
grant execute on function private.storage_salon_public_can_read(text) to anon, authenticated;
grant execute on function private.storage_salon_public_can_write(text) to authenticated;
grant execute on function private.storage_private_media_can_read(text) to authenticated;
grant execute on function private.storage_private_media_can_write(text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- storage.objects policies (RLS is enabled on storage.objects by Supabase Storage). Uploads with
-- upsert need select + insert + update.
-- ---------------------------------------------------------------------------------------------
create policy salonix_salon_public_select on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'salon-public' and private.storage_salon_public_can_read(name));

create policy salonix_salon_public_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'salon-public' and private.storage_salon_public_can_write(name));

create policy salonix_salon_public_update on storage.objects
  for update to authenticated
  using (bucket_id = 'salon-public' and private.storage_salon_public_can_write(name))
  with check (bucket_id = 'salon-public' and private.storage_salon_public_can_write(name));

-- Owner/manager of the salon; platform admins may delete (moderation).
create policy salonix_salon_public_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'salon-public'
    and (private.storage_salon_public_can_write(name) or (select private.is_platform_admin()))
  );

create policy salonix_private_media_select on storage.objects
  for select to authenticated
  using (bucket_id = 'private-media' and private.storage_private_media_can_read(name));

create policy salonix_private_media_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'private-media' and private.storage_private_media_can_write(name));

create policy salonix_private_media_update on storage.objects
  for update to authenticated
  using (bucket_id = 'private-media' and private.storage_private_media_can_write(name))
  with check (bucket_id = 'private-media' and private.storage_private_media_can_write(name));

create policy salonix_private_media_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'private-media' and private.storage_private_media_can_write(name));
