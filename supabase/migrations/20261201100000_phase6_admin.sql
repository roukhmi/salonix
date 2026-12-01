-- Phase 6: platform administration and moderation.
-- Contract: docs/database/phase-6-contracts.md; access: docs/security/rls-matrix.md (admin_*,
-- content_reports). Every write goes through a security definer RPC that checks the caller's
-- platform role and appends to audit_logs. Errors: NOT_AUTHORIZED (PT403), NOT_FOUND (PT404),
-- INVALID_REASON (PT422), INVALID_TRANSITION / ALREADY_REPORTED / CANNOT_CHANGE_OWN_ROLE (PT409),
-- RATE_LIMITED (PT429).

-- ---------------------------------------------------------------------------------------------
-- Helper: is the caller platform staff (admin or moderator)? Moderators read and moderate
-- content (reviews, reports); everything else stays admin-only (private.is_platform_admin()).
-- ---------------------------------------------------------------------------------------------
create function private.is_platform_staff()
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
      and pr.role in ('admin', 'moderator')
  );
$$;

revoke all on function private.is_platform_staff() from public;
grant execute on function private.is_platform_staff() to authenticated;

-- Moderators see every review (admins already do through reviews_select_authenticated).
create policy reviews_select_platform_staff on public.reviews
  for select to authenticated
  using ((select private.is_platform_staff()));

-- ---------------------------------------------------------------------------------------------
-- content_reports
-- ---------------------------------------------------------------------------------------------
create type public.report_status as enum ('open', 'reviewing', 'resolved', 'dismissed');
create type public.report_target as enum ('salon', 'review', 'user', 'media');

create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references auth.users (id) on delete set null,
  target_type public.report_target not null,
  target_id uuid not null,
  reason text not null,
  details text,
  status public.report_status not null default 'open',
  resolution_note text,
  resolved_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint content_reports_reason_allowed check (
    reason in ('spam', 'inappropriate', 'fake', 'harassment', 'other')
  ),
  constraint content_reports_details_length check (char_length(details) between 1 and 1000),
  constraint content_reports_resolution_note_length check (
    char_length(resolution_note) between 1 and 500
  ),
  constraint content_reports_closed_has_date check (
    (status in ('resolved', 'dismissed')) = (resolved_at is not null)
  )
);

comment on table public.content_reports is
  'User reports of salons, reviews, users or media. Created by report_content, handled by platform staff through resolve_report.';

-- One open report per reporter and target; a closed report can be filed again.
create unique index content_reports_open_per_reporter_key
  on public.content_reports (reporter_id, target_type, target_id)
  where status in ('open', 'reviewing');
create index content_reports_status_created_at_idx
  on public.content_reports (status, created_at desc);
create index content_reports_target_idx on public.content_reports (target_type, target_id);
create index content_reports_reporter_id_created_at_idx
  on public.content_reports (reporter_id, created_at desc);
create index content_reports_resolved_by_idx on public.content_reports (resolved_by);

create trigger content_reports_set_updated_at
  before update on public.content_reports
  for each row execute function private.set_updated_at();

alter table public.content_reports enable row level security;

create policy content_reports_select_own_or_staff on public.content_reports
  for select to authenticated
  using (reporter_id = (select auth.uid()) or (select private.is_platform_staff()));

revoke all on table public.content_reports from anon, authenticated;
grant select on table public.content_reports to authenticated;

-- ---------------------------------------------------------------------------------------------
-- report_content: any signed-in user reports a visible target. At most 10 reports per hour.
-- ---------------------------------------------------------------------------------------------
create function public.report_content(
  p_target_type public.report_target,
  p_target_id uuid,
  p_reason text,
  p_details text default null
)
returns public.content_reports
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_user_id();
  v_details text := private.clean_text(p_details);
  v_found boolean;
  v_report public.content_reports;
begin
  if v_uid is null then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;
  if p_reason is null
    or p_reason not in ('spam', 'inappropriate', 'fake', 'harassment', 'other')
    or (v_details is not null and char_length(v_details) > 1000)
  then
    raise sqlstate 'PT422' using message = 'INVALID_REASON';
  end if;

  v_found := case p_target_type
    when 'salon' then exists (
      select 1 from public.salons s
      where s.id = p_target_id and s.status = 'published' and s.deleted_at is null
    )
    when 'review' then exists (
      select 1 from public.reviews r where r.id = p_target_id and r.status = 'published'
    )
    when 'user' then exists (select 1 from public.profiles p where p.id = p_target_id)
    when 'media' then exists (select 1 from public.media m where m.id = p_target_id)
    else false
  end;
  if not coalesce(v_found, false) then
    raise sqlstate 'PT404' using message = 'NOT_FOUND';
  end if;

  if (
    select count(*)
    from public.content_reports c
    where c.reporter_id = v_uid and c.created_at > pg_catalog.now() - interval '1 hour'
  ) >= 10 then
    raise sqlstate 'PT429' using message = 'RATE_LIMITED';
  end if;

  begin
    insert into public.content_reports (reporter_id, target_type, target_id, reason, details)
    values (v_uid, p_target_type, p_target_id, p_reason, v_details)
    returning * into v_report;
  exception when unique_violation then
    raise sqlstate 'PT409' using message = 'ALREADY_REPORTED';
  end;

  return v_report;
end;
$$;

revoke all on function public.report_content(public.report_target, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.report_content(public.report_target, uuid, text, text)
  to authenticated;

-- ---------------------------------------------------------------------------------------------
-- resolve_report (staff): open → reviewing; open/reviewing → resolved/dismissed (final).
-- ---------------------------------------------------------------------------------------------
create function public.resolve_report(
  p_report_id uuid,
  p_status public.report_status,
  p_note text default null
)
returns public.content_reports
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_user_id();
  v_note text := private.clean_text(p_note);
  v_report public.content_reports;
begin
  if v_uid is null or not private.is_platform_staff() then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;
  if v_note is not null and char_length(v_note) > 500 then
    raise sqlstate 'PT422' using message = 'INVALID_REASON';
  end if;

  select * into v_report from public.content_reports c where c.id = p_report_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'NOT_FOUND';
  end if;
  if v_report.status in ('resolved', 'dismissed')
    or p_status is null
    or p_status = 'open'
    or p_status = v_report.status
  then
    raise sqlstate 'PT409' using message = 'INVALID_TRANSITION';
  end if;

  update public.content_reports c
  set status = p_status,
      resolution_note = coalesce(v_note, c.resolution_note),
      resolved_by = case when p_status in ('resolved', 'dismissed') then v_uid end,
      resolved_at = case when p_status in ('resolved', 'dismissed') then pg_catalog.now() end
  where c.id = p_report_id
  returning * into v_report;

  perform private.write_audit_log(
    'content_report.' || p_status::text,
    'content_report',
    v_report.id,
    null,
    pg_catalog.jsonb_build_object(
      'target_type', v_report.target_type,
      'target_id', v_report.target_id,
      'note', v_note
    )
  );
  return v_report;
end;
$$;

revoke all on function public.resolve_report(uuid, public.report_status, text)
  from public, anon, authenticated;
grant execute on function public.resolve_report(uuid, public.report_status, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- moderate_review (staff): publish, hide or flag a review. The salon rating follows through
-- reviews_refresh_salon_rating.
-- ---------------------------------------------------------------------------------------------
create function public.moderate_review(
  p_review_id uuid,
  p_status public.review_status,
  p_reason text default null
)
returns public.reviews
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_user_id();
  v_reason text := private.clean_text(p_reason);
  v_review public.reviews;
  v_from public.review_status;
begin
  if v_uid is null or not private.is_platform_staff() then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;
  if v_reason is not null and char_length(v_reason) > 500 then
    raise sqlstate 'PT422' using message = 'INVALID_REASON';
  end if;

  select * into v_review from public.reviews r where r.id = p_review_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'NOT_FOUND';
  end if;
  if p_status is null or p_status = v_review.status then
    raise sqlstate 'PT409' using message = 'INVALID_TRANSITION';
  end if;
  v_from := v_review.status;

  update public.reviews r set status = p_status where r.id = p_review_id returning * into v_review;

  perform private.write_audit_log(
    'review.' || p_status::text,
    'review',
    v_review.id,
    v_review.salon_id,
    pg_catalog.jsonb_build_object('from', v_from, 'reason', v_reason)
  );
  return v_review;
end;
$$;

revoke all on function public.moderate_review(uuid, public.review_status, text)
  from public, anon, authenticated;
grant execute on function public.moderate_review(uuid, public.review_status, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- admin_set_salon_suspended (admin): suspend with a reason, or lift the suspension (back to
-- published when the salon had been published, otherwise draft).
-- ---------------------------------------------------------------------------------------------
create function public.admin_set_salon_suspended(
  p_salon_id uuid,
  p_suspended boolean,
  p_reason text default null
)
returns public.salons
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_user_id();
  v_reason text := private.clean_text(p_reason);
  v_salon public.salons;
begin
  if v_uid is null or not private.is_platform_admin() then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  select * into v_salon
  from public.salons s
  where s.id = p_salon_id and s.deleted_at is null
  for update;
  if not found then
    raise sqlstate 'PT404' using message = 'NOT_FOUND';
  end if;

  if coalesce(p_suspended, false) then
    if v_reason is null or char_length(v_reason) > 500 then
      raise sqlstate 'PT422' using message = 'INVALID_REASON';
    end if;
    if v_salon.status = 'suspended' then
      raise sqlstate 'PT409' using message = 'INVALID_TRANSITION';
    end if;
    update public.salons s
    set status = 'suspended', suspended_at = pg_catalog.now(), suspension_reason = v_reason
    where s.id = p_salon_id
    returning * into v_salon;
    perform private.write_audit_log(
      'salon.suspended', 'salon', v_salon.id, v_salon.id,
      pg_catalog.jsonb_build_object('reason', v_reason)
    );
  else
    if v_salon.status <> 'suspended' then
      raise sqlstate 'PT409' using message = 'INVALID_TRANSITION';
    end if;
    update public.salons s
    set status = case when s.published_at is not null then 'published' else 'draft' end::public.salon_status,
        suspended_at = null,
        suspension_reason = null
    where s.id = p_salon_id
    returning * into v_salon;
    perform private.write_audit_log(
      'salon.unsuspended', 'salon', v_salon.id, v_salon.id,
      pg_catalog.jsonb_build_object('status', v_salon.status, 'reason', v_reason)
    );
  end if;
  return v_salon;
end;
$$;

revoke all on function public.admin_set_salon_suspended(uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.admin_set_salon_suspended(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- admin_set_salon_verified (admin): the "verified" badge, ranked first in search.
-- ---------------------------------------------------------------------------------------------
create function public.admin_set_salon_verified(p_salon_id uuid, p_verified boolean)
returns public.salons
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_user_id();
  v_salon public.salons;
begin
  if v_uid is null or not private.is_platform_admin() then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  select * into v_salon
  from public.salons s
  where s.id = p_salon_id and s.deleted_at is null
  for update;
  if not found then
    raise sqlstate 'PT404' using message = 'NOT_FOUND';
  end if;
  if p_verified is null or v_salon.is_verified = p_verified then
    raise sqlstate 'PT409' using message = 'INVALID_TRANSITION';
  end if;

  update public.salons s
  set is_verified = p_verified,
      verified_at = case when p_verified then pg_catalog.now() end
  where s.id = p_salon_id
  returning * into v_salon;

  perform private.write_audit_log(
    case when p_verified then 'salon.verified' else 'salon.unverified' end,
    'salon', v_salon.id, v_salon.id, '{}'::jsonb
  );
  return v_salon;
end;
$$;

revoke all on function public.admin_set_salon_verified(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_set_salon_verified(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- admin_set_platform_role (admin): grant admin/moderator (p_role) or revoke (p_role null).
-- An admin never changes their own role, so the platform cannot lock itself out.
-- ---------------------------------------------------------------------------------------------
create function public.admin_set_platform_role(p_user_id uuid, p_role public.platform_role)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_user_id();
  v_previous public.platform_role;
begin
  if v_uid is null or not private.is_platform_admin() then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;
  if p_user_id = v_uid then
    raise sqlstate 'PT409' using message = 'CANNOT_CHANGE_OWN_ROLE';
  end if;
  if not exists (
    select 1 from auth.users u where u.id = p_user_id and u.deleted_at is null
  ) then
    raise sqlstate 'PT404' using message = 'NOT_FOUND';
  end if;

  select pr.role into v_previous from public.platform_roles pr where pr.user_id = p_user_id;
  if v_previous is not distinct from p_role then
    raise sqlstate 'PT409' using message = 'INVALID_TRANSITION';
  end if;

  if p_role is null then
    delete from public.platform_roles pr where pr.user_id = p_user_id;
    perform private.write_audit_log(
      'platform_role.revoked', 'user', p_user_id, null,
      pg_catalog.jsonb_build_object('role', v_previous)
    );
  else
    insert into public.platform_roles (user_id, role, granted_by)
    values (p_user_id, p_role, v_uid)
    on conflict (user_id) do update set role = excluded.role, granted_by = excluded.granted_by;
    perform private.write_audit_log(
      'platform_role.granted', 'user', p_user_id, null,
      pg_catalog.jsonb_build_object('role', p_role, 'previous', v_previous)
    );
  end if;
end;
$$;

revoke all on function public.admin_set_platform_role(uuid, public.platform_role)
  from public, anon, authenticated;
grant execute on function public.admin_set_platform_role(uuid, public.platform_role)
  to authenticated;

-- ---------------------------------------------------------------------------------------------
-- admin_list_users (admin): accounts with e-mail, profile and platform role. Search matches the
-- e-mail or the full name (case-insensitive substring, 2–100 characters).
-- ---------------------------------------------------------------------------------------------
create function public.admin_list_users(
  p_query text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns table (
  id uuid,
  email text,
  full_name text,
  account_type public.account_type,
  platform_role public.platform_role,
  created_at timestamptz,
  last_sign_in_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_query text := private.clean_text(p_query);
  v_pattern text;
begin
  if private.current_user_id() is null or not private.is_platform_admin() then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;
  if v_query is not null then
    if char_length(v_query) not between 2 and 100 then
      raise sqlstate 'PT422' using message = 'INVALID_FILTER';
    end if;
    v_pattern := '%' || pg_catalog.replace(
      pg_catalog.replace(pg_catalog.replace(pg_catalog.lower(v_query), '\', '\\'), '%', '\%'),
      '_', '\_'
    ) || '%';
  end if;

  return query
  select u.id, u.email::text, p.full_name, p.account_type, pr.role, u.created_at, u.last_sign_in_at
  from auth.users u
  left join public.profiles p on p.id = u.id
  left join public.platform_roles pr on pr.user_id = u.id
  where u.deleted_at is null
    and (
      v_pattern is null
      or pg_catalog.lower(u.email) like v_pattern
      or pg_catalog.lower(coalesce(p.full_name, '')) like v_pattern
    )
  order by u.created_at desc, u.id desc
  limit least(greatest(coalesce(p_limit, 50), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

revoke all on function public.admin_list_users(text, integer, integer)
  from public, anon, authenticated;
grant execute on function public.admin_list_users(text, integer, integer) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- admin_platform_stats (staff): headline counts for the admin overview.
-- ---------------------------------------------------------------------------------------------
create function public.admin_platform_stats()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if private.current_user_id() is null or not private.is_platform_staff() then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  return pg_catalog.jsonb_build_object(
    'users', (select count(*) from auth.users u where u.deleted_at is null),
    'salons_published', (
      select count(*) from public.salons s where s.status = 'published' and s.deleted_at is null
    ),
    'salons_draft', (
      select count(*) from public.salons s where s.status = 'draft' and s.deleted_at is null
    ),
    'salons_suspended', (
      select count(*) from public.salons s where s.status = 'suspended' and s.deleted_at is null
    ),
    'bookings_30d', (
      select count(*) from public.bookings b
      where b.created_at > pg_catalog.now() - interval '30 days'
    ),
    'reviews_published', (select count(*) from public.reviews r where r.status = 'published'),
    'reviews_flagged', (select count(*) from public.reviews r where r.status = 'flagged'),
    'reports_open', (
      select count(*) from public.content_reports c where c.status in ('open', 'reviewing')
    )
  );
end;
$$;

revoke all on function public.admin_platform_stats() from public, anon, authenticated;
grant execute on function public.admin_platform_stats() to authenticated;
