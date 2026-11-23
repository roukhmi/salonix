-- Phase 4: salon dashboard management, CRM, calendar reads and portfolio consent.
-- Contract: docs/database/phase-4-contracts.md, docs/security/rls-matrix.md §3.

create table public.portfolio_consents (
  id uuid primary key default gen_random_uuid(),
  media_id uuid not null references public.media (id) on delete cascade,
  customer_id uuid not null references auth.users (id) on delete cascade,
  salon_id uuid not null references public.salons (id) on delete cascade,
  granted_at timestamptz not null default now(),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint portfolio_consents_one_active unique (media_id, customer_id),
  constraint portfolio_consents_revocation_order check (revoked_at is null or revoked_at >= granted_at)
);

create index portfolio_consents_salon_media_idx on public.portfolio_consents (salon_id, media_id);
create trigger portfolio_consents_set_updated_at before update on public.portfolio_consents
for each row execute function private.set_updated_at();

alter table public.portfolio_consents enable row level security;

create policy portfolio_consents_select_salon_customer on public.portfolio_consents for select to authenticated
using (
  customer_id = (select auth.uid())
  or private.is_salon_member(salon_id)
  or (select private.is_platform_admin())
);

create policy portfolio_consents_mutate_customer on public.portfolio_consents for all to authenticated
using (customer_id = (select auth.uid()))
with check (customer_id = (select auth.uid()));

revoke all on table public.portfolio_consents from anon, authenticated;
grant select on table public.portfolio_consents to authenticated;
grant insert (media_id, customer_id, salon_id, granted_at, revoked_at) on table public.portfolio_consents to authenticated;
grant update (revoked_at) on table public.portfolio_consents to authenticated;

create function private.require_salon_role(p_salon_id uuid, p_roles public.salon_member_role[])
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception using errcode='PT403', message='NOT_AUTHORIZED'; end if;
  if not exists (select 1 from public.salon_members m
                 where m.salon_id=p_salon_id and m.user_id=(select auth.uid())
                 and m.role = any(p_roles)) then
    raise exception using errcode='PT403', message='NOT_AUTHORIZED';
  end if;
end; $$;
revoke all on function private.require_salon_role(uuid, public.salon_member_role[]) from public;
grant execute on function private.require_salon_role(uuid, public.salon_member_role[]) to authenticated;

create function public.get_salon_dashboard(p_salon_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'salon', to_jsonb(s) - 'deleted_at' - 'created_by',
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'slug',c.slug,'name_ar',c.name_ar,'name_fr',c.name_fr,'name_en',c.name_en) order by c.sort_order,c.slug)
      from public.salon_category_links l join public.salon_categories c on c.id=l.category_id where l.salon_id=s.id), '[]'::jsonb),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id',st.id,'display_name',st.display_name,'bio',st.bio,'avatar_path',st.avatar_path,'is_bookable',st.is_bookable,'is_active',st.is_active,'sort_order',st.sort_order) order by st.sort_order,st.display_name)
      from public.staff st where st.salon_id=s.id and st.deleted_at is null), '[]'::jsonb),
    'services', coalesce((select jsonb_agg(jsonb_build_object('id',sv.id,'category_id',sv.category_id,'name',sv.name,'description',sv.description,'price_type',sv.price_type,'price_minor',sv.price_minor,'currency',sv.currency,'duration_minutes',sv.duration_minutes,'buffer_minutes',sv.buffer_minutes,'booking_mode_override',sv.booking_mode_override,'is_active',sv.is_active,'sort_order',sv.sort_order) order by sv.sort_order,sv.name)
      from public.services sv where sv.salon_id=s.id and sv.deleted_at is null), '[]'::jsonb),
    'salon_hours', coalesce((select jsonb_agg(jsonb_build_object('weekday',h.weekday,'opens_at',h.opens_at,'closes_at',h.closes_at) order by h.weekday,h.opens_at)
      from public.salon_hours h where h.salon_id=s.id), '[]'::jsonb),
    'staff_hours', coalesce((select jsonb_agg(jsonb_build_object('staff_id',h.staff_id,'weekday',h.weekday,'starts_at',h.starts_at,'ends_at',h.ends_at) order by h.staff_id,h.weekday,h.starts_at)
      from public.staff_hours h where h.salon_id=s.id), '[]'::jsonb),
    'exceptions', coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'staff_id',e.staff_id,'kind',e.kind,'starts_at',e.starts_at,'ends_at',e.ends_at,'note',e.note) order by e.starts_at)
      from public.availability_exceptions e where e.salon_id=s.id), '[]'::jsonb)
  )
  from public.salons s
  where s.id=p_salon_id and s.deleted_at is null
    and exists (select 1 from public.salon_members m where m.salon_id=p_salon_id and m.user_id=(select auth.uid()));
$$;
revoke all on function public.get_salon_dashboard(uuid) from public;
grant execute on function public.get_salon_dashboard(uuid) to authenticated;

create function public.list_salon_bookings(p_salon_id uuid,p_from timestamptz default null,p_to timestamptz default null,p_status public.booking_status[] default null,p_limit integer default 100,p_offset integer default 0)
returns table(id uuid,status public.booking_status,start_at timestamptz,end_at timestamptz,start_local text,staff_id uuid,staff_display_name text,customer_id uuid,customer_name text,customer_phone text,services text[],total_price_minor integer,currency text,customer_note text,cancellation_reason text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
declare v_member_role public.salon_member_role; begin
  if p_limit not between 1 and 500 or p_offset<0 then raise exception using errcode='PT422',message='INVALID_FILTER'; end if;
  select m.role into v_member_role from public.salon_members m where m.salon_id=p_salon_id and m.user_id=(select auth.uid());
  if v_member_role is null then raise exception using errcode='PT403',message='NOT_AUTHORIZED'; end if;
  return query
    select b.id,b.status,b.start_at,b.end_at,
      to_char((b.start_at at time zone s.timezone),'YYYY-MM-DD"T"HH24:MI'),b.staff_id,st.display_name,
      b.customer_id,p.display_name,p.phone,
      coalesce((select array_agg(sv.name order by bs.id) from public.booking_services bs join public.services sv on sv.id=bs.service_id and sv.salon_id=p_salon_id where bs.booking_id=b.id),'{}'::text[]),
      b.total_price_minor,b.currency,b.customer_note,b.cancellation_reason,b.created_at
    from public.bookings b join public.salons s on s.id=b.salon_id
    left join public.staff st on st.id=b.staff_id and st.salon_id=b.salon_id
    left join public.client_salon_profiles p on p.id=b.client_profile_id
    where b.salon_id=p_salon_id
      and (p_from is null or b.start_at>=p_from) and (p_to is null or b.start_at<p_to)
      and (p_status is null or b.status=any(p_status))
      and (v_member_role<>'staff' or b.staff_id in (select st2.id from public.staff st2 where st2.salon_id=p_salon_id and st2.user_id=(select auth.uid())) or b.staff_id is null)
    order by b.start_at desc,b.created_at desc limit p_limit offset p_offset;
end; $$;
revoke all on function public.list_salon_bookings(uuid,timestamptz,timestamptz,public.booking_status[],integer,integer) from public;
grant execute on function public.list_salon_bookings(uuid,timestamptz,timestamptz,public.booking_status[],integer,integer) to authenticated;

create function public.get_salon_stats(p_salon_id uuid,p_from timestamptz default null,p_to timestamptz default null)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object(
    'from',coalesce(p_from,now()-interval '30 days'),'to',coalesce(p_to,now()),
    'total',count(*),
    'pending',count(*) filter(where b.status='pending'),'confirmed',count(*) filter(where b.status='confirmed'),
    'completed',count(*) filter(where b.status='completed'),'cancelled',count(*) filter(where b.status='cancelled'),
    'rejected',count(*) filter(where b.status='rejected'),'no_show',count(*) filter(where b.status='no_show'),'expired',count(*) filter(where b.status='expired'),
    'new_customers',(select count(distinct c.customer_id) from public.bookings c where c.salon_id=p_salon_id and c.created_at>=coalesce(p_from,now()-interval '30 days') and c.created_at<coalesce(p_to,now()))
  )
  from public.bookings b
  where b.salon_id=p_salon_id
    and b.created_at>=coalesce(p_from,now()-interval '30 days') and b.created_at<coalesce(p_to,now())
    and exists (select 1 from public.salon_members m where m.salon_id=p_salon_id and m.user_id=(select auth.uid()));
$$;
revoke all on function public.get_salon_stats(uuid,timestamptz,timestamptz) from public;
grant execute on function public.get_salon_stats(uuid,timestamptz,timestamptz) to authenticated;

create function public.update_salon_profile(p_salon_id uuid,p_name text,p_description text,p_audience public.salon_audience,p_city_id uuid,p_neighborhood_id uuid,p_address_line text,p_phone text,p_whatsapp text,p_email text,p_booking_mode public.booking_mode,p_pending_expiry_minutes integer,p_min_lead_time_minutes integer,p_max_advance_days integer,p_cancellation_cutoff_minutes integer,p_slot_interval_minutes integer,p_category_ids uuid[])
returns public.salons language plpgsql volatile security definer set search_path='' as $$
declare v_s public.salons; begin
  perform private.require_salon_role(p_salon_id,'{owner,manager}'::public.salon_member_role[]);
  if p_name is null or char_length(trim(p_name)) not between 2 and 120 then raise exception using errcode='PT422',message='INVALID_PROFILE'; end;
  if p_category_ids is null or array_length(p_category_ids,1) not between 1 and 5 then raise exception using errcode='PT422',message='INVALID_CATEGORY'; end;
  if p_neighborhood_id is not null and not exists (select 1 from public.neighborhoods n where n.id=p_neighborhood_id and n.city_id=p_city_id and n.is_active) then raise exception using errcode='PT422',message='INVALID_NEIGHBORHOOD'; end;
  if not exists (select 1 from public.cities c where c.id=p_city_id and c.is_active) then raise exception using errcode='PT422',message='INVALID_CITY'; end;
  if p_pending_expiry_minutes not between 5 and 1440 or p_min_lead_time_minutes not between 0 and 10080 or p_max_advance_days not between 1 and 365 or p_cancellation_cutoff_minutes not between 0 and 10080 or p_slot_interval_minutes not in (5,10,15,20,30,60) then raise exception using errcode='PT422',message='INVALID_PROFILE'; end;
  update public.salons set name=trim(p_name),description=nullif(trim(p_description),''),audience=p_audience,city_id=p_city_id,neighborhood_id=p_neighborhood_id,address_line=nullif(trim(p_address_line),''),phone=nullif(trim(p_phone),''),whatsapp=nullif(trim(p_whatsapp),''),email=nullif(trim(p_email),''),booking_mode=p_booking_mode,pending_expiry_minutes=p_pending_expiry_minutes,min_lead_time_minutes=p_min_lead_time_minutes,max_advance_days=p_max_advance_days,cancellation_cutoff_minutes=p_cancellation_cutoff_minutes,slot_interval_minutes=p_slot_interval_minutes where id=p_salon_id returning * into v_s;
  delete from public.salon_category_links l where l.salon_id=p_salon_id;
  insert into public.salon_category_links(salon_id,category_id)
    select p_salon_id,c.id from unnest(p_category_ids) with ordinality u(id,ord) join public.salon_categories c on c.id=u.id and c.is_active group by c.id;
  return v_s;
end; $$;
revoke all on function public.update_salon_profile(uuid,text,text,public.salon_audience,uuid,uuid,text,text,text,text,public.booking_mode,integer,integer,integer,integer,integer,uuid[]) from public;
grant execute on function public.update_salon_profile(uuid,text,text,public.salon_audience,uuid,uuid,text,text,text,text,public.booking_mode,integer,integer,integer,integer,integer,uuid[]) to authenticated;

create function public.upsert_staff(p_salon_id uuid,p_staff_id uuid default null,p_display_name text default null,p_bio text default null,p_is_bookable boolean default true,p_is_active boolean default true,p_sort_order integer default 0,p_service_ids uuid[] default '{}')
returns public.staff language plpgsql volatile security definer set search_path='' as $$
declare v_staff public.staff; begin
  perform private.require_salon_role(p_salon_id,'{owner,manager}'::public.salon_member_role[]);
  if char_length(trim(p_display_name)) not between 1 and 80 then raise exception using errcode='PT422',message='INVALID_STAFF'; end;
  if p_sort_order<0 or p_sort_order>32767 then raise exception using errcode='PT422',message='INVALID_STAFF'; end;
  if p_staff_id is null then
    if (select count(*) from public.staff where salon_id=p_salon_id and deleted_at is null)>=100 then raise exception using errcode='PT429',message='STAFF_LIMIT_REACHED'; end;
    insert into public.staff(salon_id,display_name,bio,is_bookable,is_active,sort_order)
      values(p_salon_id,trim(p_display_name),nullif(trim(p_bio),''),p_is_bookable,p_is_active,p_sort_order) returning * into v_staff;
  else
    update public.staff set display_name=trim(p_display_name),bio=nullif(trim(p_bio),''),is_bookable=p_is_bookable,is_active=p_is_active,sort_order=p_sort_order
      where id=p_staff_id and salon_id=p_salon_id and deleted_at is null returning * into v_staff;
    if v_staff.id is null then raise exception using errcode='PT404',message='INVALID_STAFF'; end;
  end;
  delete from public.staff_services where salon_id=p_salon_id and staff_id=v_staff.id;
  insert into public.staff_services(salon_id,staff_id,service_id)
    select p_salon_id,v_staff.id,sv.id from unnest(coalesce(p_service_ids,'{}'::uuid[])) u(id)
    join public.services sv on sv.id=u.id and sv.salon_id=p_salon_id and sv.deleted_at is null;
  return v_staff;
end; $$;
revoke all on function public.upsert_staff(uuid,uuid,text,text,boolean,boolean,integer,uuid[]) from public;
grant execute on function public.upsert_staff(uuid,uuid,text,text,boolean,boolean,integer,uuid[]) to authenticated;

create function public.delete_staff(p_salon_id uuid,p_staff_id uuid)
returns void language plpgsql volatile security definer set search_path='' as $$
begin
  perform private.require_salon_role(p_salon_id,'{owner,manager}'::public.salon_member_role[]);
  update public.staff set deleted_at=coalesce(deleted_at,now()) where salon_id=p_salon_id and id=p_staff_id and deleted_at is null;
  if not found then raise exception using errcode='PT404',message='INVALID_STAFF'; end;
end; $$;
revoke all on function public.delete_staff(uuid,uuid) from public;
grant execute on function public.delete_staff(uuid,uuid) to authenticated;

create function public.upsert_service(p_salon_id uuid,p_service_id uuid default null,p_category_id uuid default null,p_name text default null,p_description text default null,p_price_type public.price_type default 'fixed',p_price_minor integer default null,p_currency text default 'MAD',p_duration_minutes integer default null,p_buffer_minutes integer default 0,p_booking_mode_override public.booking_mode default null,p_is_active boolean default true,p_sort_order integer default 0,p_staff_ids uuid[] default '{}')
returns public.services language plpgsql volatile security definer set search_path='' as $$
declare v_service public.services; begin
  perform private.require_salon_role(p_salon_id,'{owner,manager}'::public.salon_member_role[]);
  if char_length(trim(p_name)) not between 1 and 120 or p_duration_minutes not between 5 and 720 or p_buffer_minutes not between 0 and 240 or p_price_minor<0 or p_sort_order<0 then raise exception using errcode='PT422',message='INVALID_SERVICE'; end;
  if p_price_type='on_request' and p_price_minor is not null then raise exception using errcode='PT422',message='INVALID_SERVICE'; end;
  if p_price_type<> 'on_request' and p_price_minor is null then raise exception using errcode='PT422',message='INVALID_SERVICE'; end;
  if p_category_id is not null and not exists (select 1 from public.service_categories c where c.id=p_category_id and c.is_active) then raise exception using errcode='PT422',message='INVALID_SERVICE'; end;
  if p_service_id is null then
    if (select count(*) from public.services where salon_id=p_salon_id and deleted_at is null)>=200 then raise exception using errcode='PT429',message='SERVICE_LIMIT_REACHED'; end;
    insert into public.services(salon_id,category_id,name,description,price_type,price_minor,currency,duration_minutes,buffer_minutes,booking_mode_override,is_active,sort_order)
      values(p_salon_id,p_category_id,trim(p_name),nullif(trim(p_description),''),p_price_type,p_price_minor,upper(p_currency),p_duration_minutes,p_buffer_minutes,p_booking_mode_override,p_is_active,p_sort_order) returning * into v_service;
  else
    update public.services set category_id=p_category_id,name=trim(p_name),description=nullif(trim(p_description),''),price_type=p_price_type,price_minor=p_price_minor,currency=upper(p_currency),duration_minutes=p_duration_minutes,buffer_minutes=p_buffer_minutes,booking_mode_override=p_booking_mode_override,is_active=p_is_active,sort_order=p_sort_order
      where id=p_service_id and salon_id=p_salon_id and deleted_at is null returning * into v_service;
    if v_service.id is null then raise exception using errcode='PT404',message='INVALID_SERVICE'; end;
  end;
  delete from public.staff_services where salon_id=p_salon_id and service_id=v_service.id;
  insert into public.staff_services(salon_id,staff_id,service_id)
    select p_salon_id,st.id,v_service.id from unnest(coalesce(p_staff_ids,'{}'::uuid[])) u(id)
    join public.staff st on st.id=u.id and st.salon_id=p_salon_id and st.deleted_at is null;
  return v_service;
end; $$;
revoke all on function public.upsert_service(uuid,uuid,uuid,text,text,public.price_type,integer,text,integer,integer,public.booking_mode,boolean,integer,uuid[]) from public;
grant execute on function public.upsert_service(uuid,uuid,uuid,text,text,public.price_type,integer,text,integer,integer,public.booking_mode,boolean,integer,uuid[]) to authenticated;

create function public.delete_service(p_salon_id uuid,p_service_id uuid)
returns void language plpgsql volatile security definer set search_path='' as $$
begin
  perform private.require_salon_role(p_salon_id,'{owner,manager}'::public.salon_member_role[]);
  update public.services set deleted_at=coalesce(deleted_at,now()) where salon_id=p_salon_id and id=p_service_id and deleted_at is null;
  if not found then raise exception using errcode='PT404',message='INVALID_SERVICE'; end;
end; $$;
revoke all on function public.delete_service(uuid,uuid) from public;
grant execute on function public.delete_service(uuid,uuid) to authenticated;

create function public.replace_salon_hours(p_salon_id uuid,p_rows jsonb)
returns void language plpgsql volatile security definer set search_path='' as $$
declare v_row jsonb; begin
  perform private.require_salon_role(p_salon_id,'{owner,manager}'::public.salon_member_role[]);
  delete from public.salon_hours where salon_id=p_salon_id;
  for v_row in select * from jsonb_array_elements(coalesce(p_rows,'[]'::jsonb)) loop
    insert into public.salon_hours(salon_id,weekday,opens_at,closes_at)
      values(p_salon_id,(v_row->>'weekday')::smallint,(v_row->>'opens_at')::time,(v_row->>'closes_at')::time);
  end loop;
end; $$;
revoke all on function public.replace_salon_hours(uuid,jsonb) from public;
grant execute on function public.replace_salon_hours(uuid,jsonb) to authenticated;

create function public.replace_staff_hours(p_salon_id uuid,p_staff_id uuid,p_rows jsonb)
returns void language plpgsql volatile security definer set search_path='' as $$
declare v_row jsonb; begin
  perform private.require_salon_role(p_salon_id,'{owner,manager}'::public.salon_member_role[]);
  if not exists (select 1 from public.staff st where st.id=p_staff_id and st.salon_id=p_salon_id and st.deleted_at is null) then raise exception using errcode='PT404',message='INVALID_STAFF'; end;
  delete from public.staff_hours where salon_id=p_salon_id and staff_id=p_staff_id;
  for v_row in select * from jsonb_array_elements(coalesce(p_rows,'[]'::jsonb)) loop
    insert into public.staff_hours(salon_id,staff_id,weekday,starts_at,ends_at)
      values(p_salon_id,p_staff_id,(v_row->>'weekday')::smallint,(v_row->>'starts_at')::time,(v_row->>'ends_at')::time);
  end loop;
end; $$;
revoke all on function public.replace_staff_hours(uuid,uuid,jsonb) from public;
grant execute on function public.replace_staff_hours(uuid,uuid,jsonb) to authenticated;

create function public.upsert_availability_exception(p_salon_id uuid,p_exception_id uuid default null,p_staff_id uuid default null,p_kind public.availability_exception_kind default null,p_starts_at timestamptz default null,p_ends_at timestamptz default null,p_note text default null)
returns public.availability_exceptions language plpgsql volatile security definer set search_path='' as $$
declare v_e public.availability_exceptions; begin
  perform private.require_salon_role(p_salon_id,'{owner,manager}'::public.salon_member_role[]);
  if p_kind is null or p_starts_at is null or p_ends_at is null or p_ends_at<=p_starts_at or char_length(coalesce(p_note,''))>300 then raise exception using errcode='PT422',message='INVALID_EXCEPTION'; end;
  if p_staff_id is not null and not exists (select 1 from public.staff st where st.id=p_staff_id and st.salon_id=p_salon_id and st.deleted_at is null) then raise exception using errcode='PT422',message='INVALID_STAFF'; end;
  if p_exception_id is null then
    insert into public.availability_exceptions(salon_id,staff_id,kind,starts_at,ends_at,note,created_by)
      values(p_salon_id,p_staff_id,p_kind,p_starts_at,p_ends_at,nullif(trim(p_note),''),(select auth.uid())) returning * into v_e;
  else
    update public.availability_exceptions set staff_id=p_staff_id,kind=p_kind,starts_at=p_starts_at,ends_at=p_ends_at,note=nullif(trim(p_note),'')
      where id=p_exception_id and salon_id=p_salon_id returning * into v_e;
    if v_e.id is null then raise exception using errcode='PT404',message='INVALID_EXCEPTION'; end;
  end;
  return v_e;
end; $$;
revoke all on function public.upsert_availability_exception(uuid,uuid,uuid,public.availability_exception_kind,timestamptz,timestamptz,text) from public;
grant execute on function public.upsert_availability_exception(uuid,uuid,uuid,public.availability_exception_kind,timestamptz,timestamptz,text) to authenticated;

create function public.delete_availability_exception(p_salon_id uuid,p_exception_id uuid)
returns void language plpgsql volatile security definer set search_path='' as $$
begin
  perform private.require_salon_role(p_salon_id,'{owner,manager}'::public.salon_member_role[]);
  delete from public.availability_exceptions where salon_id=p_salon_id and id=p_exception_id;
  if not found then raise exception using errcode='PT404',message='INVALID_EXCEPTION'; end;
end; $$;
revoke all on function public.delete_availability_exception(uuid,uuid) from public;
grant execute on function public.delete_availability_exception(uuid,uuid) to authenticated;

create function public.list_salon_customers(p_salon_id uuid,p_query text default null,p_limit integer default 50,p_offset integer default 0)
returns table(id uuid,customer_id uuid,display_name text,phone text,email text,notes text,preferences jsonb,updated_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  perform private.require_salon_role(p_salon_id,'{owner,manager,staff}'::public.salon_member_role[]);
  if p_limit not between 1 and 100 or p_offset<0 then raise exception using errcode='PT422',message='INVALID_FILTER'; end;
  return query select p.id,p.customer_id,p.display_name,p.phone,p.email,p.notes,p.preferences,p.updated_at
    from public.client_salon_profiles p where p.salon_id=p_salon_id
      and (p_query is null or p.display_name ilike '%'||trim(p_query)||'%' or p.phone ilike '%'||trim(p_query)||'%' or p.email ilike '%'||trim(p_query)||'%')
    order by p.updated_at desc limit p_limit offset p_offset;
end; $$;
revoke all on function public.list_salon_customers(uuid,text,integer,integer) from public;
grant execute on function public.list_salon_customers(uuid,text,integer,integer) to authenticated;

create function public.upsert_client_profile(p_salon_id uuid,p_customer_id uuid default null,p_full_name text default null,p_phone text default null,p_notes text default null,p_preferences jsonb default '{}'::jsonb)
returns public.client_salon_profiles language plpgsql volatile security definer set search_path='' as $$
declare v_profile public.client_salon_profiles; begin
  perform private.require_salon_role(p_salon_id,'{owner,manager,staff}'::public.salon_member_role[]);
  if char_length(coalesce(trim(p_full_name),''))>120 or char_length(coalesce(p_notes,''))>2000 or jsonb_typeof(coalesce(p_preferences,'{}'::jsonb))<>'object' then raise exception using errcode='PT422',message='INVALID_PROFILE'; end;
  if p_customer_id is null then
    insert into public.client_salon_profiles(salon_id,display_name,phone,notes,preferences)
      values(p_salon_id,coalesce(nullif(trim(p_full_name),''),'Walk-in'),nullif(trim(p_phone),''),nullif(trim(p_notes),''),coalesce(p_preferences,'{}'::jsonb)) returning * into v_profile;
  else
    insert into public.client_salon_profiles(salon_id,customer_id,display_name,phone,notes,preferences)
      values(p_salon_id,p_customer_id,coalesce(nullif(trim(p_full_name),''),'Client'),nullif(trim(p_phone),''),nullif(trim(p_notes),''),coalesce(p_preferences,'{}'::jsonb))
      on conflict (salon_id,customer_id) do update set display_name=excluded.display_name,phone=excluded.phone,notes=excluded.notes,preferences=excluded.preferences
      returning * into v_profile;
  end;
  return v_profile;
end; $$;
revoke all on function public.upsert_client_profile(uuid,uuid,text,text,text,jsonb) from public;
grant execute on function public.upsert_client_profile(uuid,uuid,text,text,text,jsonb) to authenticated;

create function public.share_client_history(p_salon_id uuid,p_history_id uuid,p_shared_with_client boolean)
returns public.client_service_history language plpgsql volatile security definer set search_path='' as $$
declare v_h public.client_service_history; begin
  perform private.require_salon_role(p_salon_id,'{owner,manager,staff}'::public.salon_member_role[]);
  update public.client_service_history set shared_with_client=p_shared_with_client where id=p_history_id and salon_id=p_salon_id returning * into v_h;
  if v_h.id is null then raise exception using errcode='PT404',message='NOT_FOUND'; end;
  return v_h;
end; $$;
revoke all on function public.share_client_history(uuid,uuid,boolean) from public;
grant execute on function public.share_client_history(uuid,uuid,boolean) to authenticated;

create function public.invite_salon_member(p_salon_id uuid,p_email text,p_role public.salon_member_role)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
begin
  perform private.require_salon_role(p_salon_id,'{owner,manager}'::public.salon_member_role[]);
  if p_email is null or char_length(trim(p_email))>254 or p_role is null or p_role='owner' then raise exception using errcode='PT422',message='INVALID_MEMBER_ROLE'; end;
  raise exception using errcode='PT422',message='INVALID_MEMBER_ROLE';
end; $$;
revoke all on function public.invite_salon_member(uuid,text,public.salon_member_role) from public;
grant execute on function public.invite_salon_member(uuid,text,public.salon_member_role) to authenticated;

create function public.update_salon_member_role(p_salon_id uuid,p_member_id uuid,p_role public.salon_member_role)
returns public.salon_members language plpgsql volatile security definer set search_path='' as $$
declare v_member public.salon_members; begin
  perform private.require_salon_role(p_salon_id,'{owner}'::public.salon_member_role[]);
  select * into v_member from public.salon_members where id=p_member_id and salon_id=p_salon_id;
  if v_member.id is null then raise exception using errcode='PT404',message='MEMBER_NOT_FOUND'; end;
  if v_member.role='owner' or p_role='owner' then raise exception using errcode='PT409',message='OWNER_PROTECTED'; end;
  update public.salon_members set role=p_role where id=p_member_id and salon_id=p_salon_id returning * into v_member;
  return v_member;
end; $$;
revoke all on function public.update_salon_member_role(uuid,uuid,public.salon_member_role) from public;
grant execute on function public.update_salon_member_role(uuid,uuid,public.salon_member_role) to authenticated;

create function public.remove_salon_member(p_salon_id uuid,p_member_id uuid)
returns void language plpgsql volatile security definer set search_path='' as $$
declare v_member public.salon_members; begin
  perform private.require_salon_role(p_salon_id,'{owner}'::public.salon_member_role[]);
  select * into v_member from public.salon_members where id=p_member_id and salon_id=p_salon_id;
  if v_member.id is null then raise exception using errcode='PT404',message='MEMBER_NOT_FOUND'; end;
  if v_member.role='owner' then raise exception using errcode='PT409',message='OWNER_PROTECTED'; end;
  delete from public.salon_members where id=p_member_id and salon_id=p_salon_id;
end; $$;
revoke all on function public.remove_salon_member(uuid,uuid) from public;
grant execute on function public.remove_salon_member(uuid,uuid) to authenticated;
