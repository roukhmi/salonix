-- Phase 3 engagement: review_status, reviews (with the salon rating aggregate) and favorites.
-- Contract: docs/database/phase-3-contracts.md §2–§3, docs/database/erd.md §3.7,
-- docs/security/rls-matrix.md §3. Reviews are written only by the RPCs submit_review and
-- reply_to_review (later migration); no API role inserts, updates or deletes them directly.

create type public.review_status as enum ('published', 'hidden', 'flagged');

-- ---------------------------------------------------------------------------------------------
-- salons: rating aggregate over published reviews, maintained by trigger. Not in the owner/
-- manager column grants (rls-matrix.md footnote ¹ lists the updatable columns explicitly), so
-- only the trigger writes them.
-- ---------------------------------------------------------------------------------------------
alter table public.salons
  add column rating_avg numeric(3, 2),
  add column rating_count integer not null default 0,
  add constraint salons_rating_avg_range check (rating_avg between 1 and 5),
  add constraint salons_rating_count_non_negative check (rating_count >= 0),
  add constraint salons_rating_avg_iff_reviews check ((rating_avg is null) = (rating_count = 0));

comment on column public.salons.rating_avg is
  'Average rating of the published reviews (2 decimals), null until the first one. Trigger-maintained.';
comment on column public.salons.rating_count is
  'Number of published reviews. Trigger-maintained.';

-- ---------------------------------------------------------------------------------------------
-- reviews: one per completed booking, by its customer
-- ---------------------------------------------------------------------------------------------
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null,
  salon_id uuid not null references public.salons (id),
  customer_id uuid references auth.users (id) on delete set null,
  rating smallint not null,
  comment text,
  -- Snapshot of the reviewer's display name at submission ("Salma B."), null when unknown.
  reviewer_name text,
  status public.review_status not null default 'published',
  salon_reply text,
  salon_replied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reviews_booking_id_key unique (booking_id),
  -- Tenancy: the reviewed booking belongs to the same salon.
  constraint reviews_booking_fk foreign key (salon_id, booking_id)
    references public.bookings (salon_id, id) on delete cascade,
  constraint reviews_rating_range check (rating between 1 and 5),
  constraint reviews_comment_length check (char_length(comment) between 1 and 1000),
  constraint reviews_reviewer_name_length check (char_length(reviewer_name) between 1 and 124),
  constraint reviews_salon_reply_length check (char_length(salon_reply) between 1 and 1000),
  constraint reviews_reply_has_date check ((salon_reply is null) = (salon_replied_at is null))
);

comment on table public.reviews is
  'Customer reviews of completed bookings. Written only by submit_review / reply_to_review (moderation: Phase 6).';

-- Salon page (latest published reviews) and the aggregate scan both read by salon, newest first.
create index reviews_salon_id_created_at_idx on public.reviews (salon_id, created_at desc, id desc);
create index reviews_customer_id_idx on public.reviews (customer_id);

create trigger reviews_set_updated_at
  before update on public.reviews
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------------------------
-- Rating aggregate. The salon row is locked before aggregating so concurrent review writes of the
-- same salon serialise: the aggregate runs in a new statement (READ COMMITTED snapshot taken once
-- the lock is granted), so no write is lost. security definer: an API role that changes a review
-- (Phase 6 moderation) cannot write the protected salon columns itself.
-- ---------------------------------------------------------------------------------------------
create function private.refresh_salon_rating(p_salon_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_avg numeric(3, 2);
  v_count integer;
begin
  if p_salon_id is null then
    return;
  end if;

  perform 1 from public.salons s where s.id = p_salon_id for update;

  select pg_catalog.round(avg(r.rating), 2), count(*)::integer
  into v_avg, v_count
  from public.reviews r
  where r.salon_id = p_salon_id
    and r.status = 'published';

  update public.salons s
  set rating_avg = v_avg,
      rating_count = v_count
  where s.id = p_salon_id
    and (s.rating_avg is distinct from v_avg or s.rating_count is distinct from v_count);
end;
$$;

create function private.reviews_refresh_salon_rating()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform private.refresh_salon_rating(old.salon_id);
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and new.salon_id is distinct from old.salon_id) then
    perform private.refresh_salon_rating(new.salon_id);
  end if;
  return null;
end;
$$;

revoke all on function private.refresh_salon_rating(uuid) from public;
revoke all on function private.reviews_refresh_salon_rating() from public;

-- Replies do not touch the aggregate: only rating, status and salon_id changes refresh it.
create trigger reviews_refresh_salon_rating
  after insert or delete or update of rating, status, salon_id on public.reviews
  for each row execute function private.reviews_refresh_salon_rating();

-- ---------------------------------------------------------------------------------------------
-- favorites
-- ---------------------------------------------------------------------------------------------
create table public.favorites (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  salon_id uuid not null references public.salons (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, salon_id)
);

comment on table public.favorites is 'Salons a user saved. Rows of auth.uid() only; published salons only on insert.';

create index favorites_salon_id_idx on public.favorites (salon_id);
-- my_favorites: the caller's rows, newest first.
create index favorites_user_id_created_at_idx on public.favorites (user_id, created_at desc);

-- ---------------------------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------------------------
alter table public.reviews enable row level security;
alter table public.favorites enable row level security;

-- reviews: anon reads published; signed-in users read published, their own (any status), their
-- salons' (any status); platform admins read all.
create policy reviews_select_published_anon on public.reviews
  for select to anon
  using (status = 'published');

create policy reviews_select_authenticated on public.reviews
  for select to authenticated
  using (
    status = 'published'
    or customer_id = (select auth.uid())
    or private.is_salon_member(salon_id)
    or (select private.is_platform_admin())
  );

-- favorites: own rows only; a new favorite must point at a published, non-deleted salon.
create policy favorites_select_own on public.favorites
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy favorites_insert_own_published on public.favorites
  for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_salon_public(salon_id));

create policy favorites_delete_own on public.favorites
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------
-- Grants. reviews: no insert/update/delete for API roles (RPCs only); the reviewer's user id is
-- never readable through the table (column grants: customer_id is left out for both roles, and
-- anon does not get booking_id either). favorites: user_id comes from the default auth.uid().
-- ---------------------------------------------------------------------------------------------
revoke all on table public.reviews, public.favorites from anon, authenticated;

grant select (
  id, salon_id, rating, comment, reviewer_name, status, salon_reply, salon_replied_at, created_at,
  updated_at
) on table public.reviews to anon;
grant select (
  id, booking_id, salon_id, rating, comment, reviewer_name, status, salon_reply, salon_replied_at,
  created_at, updated_at
) on table public.reviews to authenticated;

grant select, delete on table public.favorites to authenticated;
grant insert (salon_id) on table public.favorites to authenticated;
