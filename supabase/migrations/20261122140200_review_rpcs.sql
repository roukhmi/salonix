-- Phase 3 review RPCs: submit_review (customer) and reply_to_review (salon owner/manager).
-- Contract: docs/database/phase-3-contracts.md §2 and §4.
-- Errors: NOT_AUTHORIZED (PT403), NOT_FOUND (PT404), INVALID_RATING / INVALID_COMMENT (PT422),
-- REVIEW_NOT_ALLOWED / ALREADY_REVIEWED (PT409).

-- ---------------------------------------------------------------------------------------------
-- Reviewer display name: first word of the full name + first letter of the last word + '.'
-- ("Salma Ben Ali" → "Salma A."), the first word alone for a one-word name, null when empty.
-- ---------------------------------------------------------------------------------------------
create function private.reviewer_name(p_full_name text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when w.words is null then null
    when pg_catalog.cardinality(w.words) = 1 then w.words[1]
    else w.words[1] || ' '
      || pg_catalog.upper(pg_catalog.left(w.words[pg_catalog.cardinality(w.words)], 1)) || '.'
  end
  from (
    select pg_catalog.regexp_split_to_array(private.clean_text(p_full_name), '[[:space:]]+') as words
  ) w;
$$;

revoke all on function private.reviewer_name(text) from public;

-- ---------------------------------------------------------------------------------------------
-- submit_review: checks in the contract order — NOT_FOUND (not the caller's booking) →
-- INVALID_RATING → INVALID_COMMENT → REVIEW_NOT_ALLOWED (not completed, or completed more than 90
-- days ago; completion time = status_changed_at, completed being terminal) → ALREADY_REVIEWED.
-- A concurrent duplicate loses on reviews_booking_id_key and gets ALREADY_REVIEWED as well.
-- ---------------------------------------------------------------------------------------------
create function public.submit_review(
  p_booking_id uuid,
  p_rating smallint,
  p_comment text default null
)
returns public.reviews
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_user_id();
  v_booking public.bookings;
  v_comment text := private.clean_text(p_comment);
  v_review public.reviews;
begin
  if v_uid is null then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  select * into v_booking
  from public.bookings b
  where b.id = p_booking_id
    and b.customer_id = v_uid;
  if not found then
    raise sqlstate 'PT404' using message = 'NOT_FOUND';
  end if;

  if p_rating is null or p_rating not between 1 and 5 then
    raise sqlstate 'PT422' using message = 'INVALID_RATING';
  end if;

  if pg_catalog.char_length(v_comment) > 1000 then
    raise sqlstate 'PT422' using message = 'INVALID_COMMENT';
  end if;

  if v_booking.status <> 'completed'
    or v_booking.status_changed_at < pg_catalog.now() - interval '90 days'
  then
    raise sqlstate 'PT409' using message = 'REVIEW_NOT_ALLOWED';
  end if;

  if exists (select 1 from public.reviews r where r.booking_id = v_booking.id) then
    raise sqlstate 'PT409' using message = 'ALREADY_REVIEWED';
  end if;

  begin
    insert into public.reviews (booking_id, salon_id, customer_id, rating, comment, reviewer_name, status)
    values (
      v_booking.id,
      v_booking.salon_id,
      v_uid,
      p_rating,
      v_comment,
      private.reviewer_name((select p.full_name from public.profiles p where p.id = v_uid)),
      'published'
    )
    returning * into v_review;
  exception
    when unique_violation then
      raise sqlstate 'PT409' using message = 'ALREADY_REVIEWED';
  end;

  return v_review;
end;
$$;

comment on function public.submit_review(uuid, smallint, text) is
  'Review of the caller''s completed booking (once, within 90 days of completion). Errors: NOT_AUTHORIZED (PT403), NOT_FOUND (PT404), INVALID_RATING, INVALID_COMMENT (PT422), REVIEW_NOT_ALLOWED, ALREADY_REVIEWED (PT409).';

revoke all on function public.submit_review(uuid, smallint, text) from public, anon, authenticated;
grant execute on function public.submit_review(uuid, smallint, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- reply_to_review: NOT_FOUND when the review is not visible to the caller (reviews RLS: published,
-- own, member of its salon, platform admin) → NOT_AUTHORIZED unless owner/manager of its salon →
-- INVALID_COMMENT unless the trimmed reply has 1–1000 characters. Replying again replaces the
-- reply and salon_replied_at.
-- ---------------------------------------------------------------------------------------------
create function public.reply_to_review(p_review_id uuid, p_reply text)
returns public.reviews
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := private.current_user_id();
  v_review public.reviews;
  v_role public.salon_member_role;
  v_reply text := private.clean_text(p_reply);
begin
  if v_uid is null then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  select * into v_review from public.reviews r where r.id = p_review_id for update;
  if not found then
    raise sqlstate 'PT404' using message = 'NOT_FOUND';
  end if;

  select m.role into v_role
  from public.salon_members m
  where m.salon_id = v_review.salon_id
    and m.user_id = v_uid;

  if not (
    v_review.status = 'published'
    or v_review.customer_id = v_uid
    or v_role is not null
    or exists (select 1 from public.platform_roles pr where pr.user_id = v_uid and pr.role = 'admin')
  ) then
    raise sqlstate 'PT404' using message = 'NOT_FOUND';
  end if;

  if v_role is null or v_role not in ('owner', 'manager') then
    raise sqlstate 'PT403' using message = 'NOT_AUTHORIZED';
  end if;

  if v_reply is null or pg_catalog.char_length(v_reply) > 1000 then
    raise sqlstate 'PT422' using message = 'INVALID_COMMENT';
  end if;

  update public.reviews r
  set salon_reply = v_reply,
      salon_replied_at = pg_catalog.now()
  where r.id = v_review.id
  returning * into v_review;

  return v_review;
end;
$$;

comment on function public.reply_to_review(uuid, text) is
  'Public reply of the salon (owner/manager) to a review; replying again replaces it. Errors: NOT_AUTHORIZED (PT403), NOT_FOUND (PT404), INVALID_COMMENT (PT422).';

revoke all on function public.reply_to_review(uuid, text) from public, anon, authenticated;
grant execute on function public.reply_to_review(uuid, text) to authenticated;
