# Phase 3 contracts — marketplace, booking flow, reviews, favorites

Binding interface for Phase 3. The Backend agent implements §1–§4 in SQL; the Web agent builds §5–§6 against it; the lead provides `@salonix/api` wrappers and the search-parameter helpers. Phase 1–2 conventions apply (security definer + `search_path = ''`, explicit grants, `PTxxx` errors with stable codes, identity only from `auth.uid()`). Changing anything here requires a lead decision first.

## 1. Read model for the marketplace

The marketplace never reads `salons`, `staff`, `services` or `media` tables directly: these RPCs return only public fields (no `staff.user_id`, no `media.owner_id`).

### 1.1 `search_salons`

```sql
public.search_salons(
  p_city_id          uuid default null,
  p_neighborhood_id  uuid default null,
  p_salon_category   text default null,               -- salon_categories.slug
  p_service_category text default null,               -- service_categories.slug: ≥ 1 active service in it
  p_audience         public.salon_audience default null,
  p_query            text default null,               -- 2–60 chars after trim; salon name, case/accent-insensitive
  p_limit            integer default 20,              -- 1–50
  p_offset           integer default 0                -- 0–1000
) returns table (
  id uuid, slug text, name text, audience public.salon_audience,
  city_id uuid, city_slug text, city_name_ar text, city_name_fr text, city_name_en text,
  neighborhood_name_ar text, neighborhood_name_fr text, neighborhood_name_en text,
  logo_path text, cover_path text, is_verified boolean,
  rating_avg numeric, rating_count integer,
  min_price_minor integer,          -- cheapest active fixed / starting_at service; null if none
  category_slugs text[],
  total_count bigint                -- count(*) over () — same value on every row
)
-- stable; anon + authenticated
```

- Published, non-deleted salons only. Order: `is_verified desc`, `rating_avg desc nulls last`, `rating_count desc`, `published_at desc`, `id`.
- Unknown slug or id, limit/offset out of range, query outside 2–60 chars → `INVALID_FILTER` (PT422). Neighborhood must belong to the city when both are given.

### 1.2 `get_salon_page`

```sql
public.get_salon_page(p_slug text) returns jsonb   -- stable; anon + authenticated
```

Published salons for everyone; owners/managers also get their own **draft** salon (preview). Otherwise `NOT_FOUND` (PT404). Shape:

```json
{
  "salon": {
    "id": "…",
    "slug": "…",
    "name": "…",
    "description": "…",
    "status": "published",
    "audience": "unisex",
    "address_line": "…",
    "latitude": null,
    "longitude": null,
    "phone": "+212…",
    "whatsapp": null,
    "logo_path": null,
    "cover_path": null,
    "is_verified": false,
    "rating_avg": 4.5,
    "rating_count": 12,
    "booking_mode": "manual",
    "cancellation_cutoff_minutes": 120,
    "timezone": "Africa/Casablanca",
    "city": { "id": "…", "slug": "casablanca", "name_ar": "…", "name_fr": "…", "name_en": "…" },
    "neighborhood": null,
    "categories": [{ "slug": "hair-salon", "name_ar": "…", "name_fr": "…", "name_en": "…" }]
  },
  "hours": [{ "weekday": 1, "opens_at": "09:00", "closes_at": "13:00" }],
  "services": [
    {
      "id": "…",
      "name": "…",
      "description": null,
      "category": { "slug": "haircut", "name_ar": "…", "name_fr": "…", "name_en": "…" },
      "price_type": "fixed",
      "price_minor": 8000,
      "currency": "MAD",
      "duration_minutes": 30,
      "booking_mode": "manual",
      "staff_ids": ["…"]
    }
  ],
  "staff": [{ "id": "…", "display_name": "…", "bio": null, "avatar_path": null }],
  "gallery": [{ "path": "…", "width": 1200, "height": 800 }],
  "reviews": [
    {
      "id": "…",
      "rating": 5,
      "comment": "…",
      "reviewer_name": "Salma B.",
      "created_at": "…",
      "salon_reply": null,
      "salon_replied_at": null
    }
  ]
}
```

`services` = active, non-deleted services assigned to ≥ 1 active, bookable staff member, ordered by `sort_order, name`; each service's `booking_mode` is its own effective mode (override, else salon). `staff` = active, bookable, non-deleted. `gallery` = media with purpose `salon_gallery`. `reviews` = latest 10 published.

### 1.3 `get_available_dates`

```sql
public.get_available_dates(
  p_salon_id uuid, p_service_ids uuid[], p_from date,
  p_days integer default 14,            -- 1–31
  p_staff_id uuid default null
) returns setof date                    -- salon-local dates with ≥ 1 slot, ascending
-- stable; anon + authenticated
```

Same validation, errors and slot rules as `get_available_slots` (it must reuse the same private helpers). `p_days` out of range → `INVALID_FILTER`.

### 1.4 `my_bookings`

```sql
public.my_bookings(
  p_scope  text default 'upcoming',     -- 'upcoming' | 'past'
  p_limit  integer default 20,          -- 1–50
  p_offset integer default 0
) returns table (
  id uuid, status public.booking_status, start_at timestamptz, end_at timestamptz,
  start_local text,                     -- 'YYYY-MM-DDTHH:MM' in the salon's time zone (Postgres)
  salon_id uuid, salon_name text, salon_slug text, salon_published boolean,
  staff_display_name text, services text[], total_price_minor integer, currency text,
  customer_note text, cancellation_reason text,
  can_cancel boolean,                   -- state machine + cancellation cutoff, evaluated now
  can_review boolean,                   -- completed, within 90 days, no review yet
  review_id uuid, created_at timestamptz
)
-- authenticated; the caller's bookings only (customer_id = auth.uid())
```

`upcoming` = `pending`/`confirmed` with `start_at >= now()`, ascending; `past` = everything else, descending. Bad scope/limit/offset → `INVALID_FILTER`. Works even if the salon was unpublished later (`salon_published = false`).

## 2. Reviews

Table `reviews` per [erd.md](erd.md) §3.7 plus `reviewer_name text` (snapshot). New protected columns on `salons`: `rating_avg numeric(3,2)` (null until the first review) and `rating_count integer not null default 0`, maintained by trigger over **published** reviews and **not** updatable by owners (not in the column grants).

```sql
public.submit_review(p_booking_id uuid, p_rating smallint, p_comment text default null)
  returns public.reviews                -- authenticated
public.reply_to_review(p_review_id uuid, p_reply text)
  returns public.reviews                -- authenticated; owner/manager of the review's salon
```

- `submit_review` order: booking not the caller's → `NOT_FOUND`; rating not 1–5 → `INVALID_RATING` (PT422); comment > 1000 chars → `INVALID_COMMENT` (PT422); booking not `completed`, or completed more than 90 days ago → `REVIEW_NOT_ALLOWED` (PT409); already reviewed → `ALREADY_REVIEWED` (PT409). Status `published` (moderation in Phase 6). `reviewer_name` = first word of the profile's full name + first letter of the last word + `.` (e.g. `Salma B.`), or null (UI shows a generic label). Comments are trimmed; blank = null.
- `reply_to_review`: not visible → `NOT_FOUND`; not owner/manager → `NOT_AUTHORIZED`; reply 1–1000 chars (trimmed) → else `INVALID_COMMENT`. Replying again replaces the reply and `salon_replied_at`.
- RLS: anon `select` published; customers `select` their own; salon members `select` their salon's. No direct insert/update/delete for anyone.

## 3. Favorites

Table `favorites (user_id uuid default auth.uid(), salon_id uuid, created_at)`, PK `(user_id, salon_id)`. Grants: authenticated `select`, `insert (salon_id)`, `delete`; RLS own rows; insert allowed only for published salons.

```sql
public.my_favorites() returns table (…same columns as search_salons, without total_count…)
-- authenticated; only salons still published; newest favorite first
```

## 4. Error codes added in Phase 3

`INVALID_FILTER` (422), `INVALID_RATING` (422), `INVALID_COMMENT` (422), `REVIEW_NOT_ALLOWED` (409), `ALREADY_REVIEWED` (409). The lead adds them to `@salonix/api` and the web catalogues.

## 5. Web routes (Phase 3)

| Route                     | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/[locale]`               | home + search form (city, service category, free text) → `/salons`                                                                                                                                                                                                                                                                                                                                                                                      |
| `/[locale]/salons`        | results with filters (city, neighborhood, salon category, service category, audience, text), "load more", empty state. URL parameters (parsed by `@salonix/domain` `parseSearchParams`): `city` (city slug), `neighborhood` (slug), `category`, `service`, `audience`, `q`, `page`. Invalid parameters are dropped with a visible notice — never an error page (MKT-12).                                                                                |
| `/[locale]/s/[slug]`      | salon page: cover, logo, name, verified badge, rating, about, address, opening hours (localized weekdays), services by category (price via `formatMoney`, duration), staff, gallery, reviews, favorite toggle, "Book"                                                                                                                                                                                                                                   |
| `/[locale]/s/[slug]/book` | services → staff (any / specific eligible) → date (`get_available_dates`) → time (`get_available_slots`, grouped with `groupSlotsByStart`) → note → confirm. Sign-in only at confirm, selection kept across the redirect. One idempotency key per attempt (`crypto.randomUUID()`), reused on retry. `SLOT_UNAVAILABLE` refreshes the times with a translated message. Result: confirmed vs. request sent (pending) wording from `effectiveBookingMode`. |
| `/[locale]/bookings`      | the customer's upcoming/past bookings (`my_bookings`), status badges, cancel (`transition_booking`, reason optional), review form for `can_review`                                                                                                                                                                                                                                                                                                      |
| `/[locale]/favorites`     | `my_favorites`                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/[locale]/notifications` | the customer's notifications (read/unread, mark as read); header bell with the unread count                                                                                                                                                                                                                                                                                                                                                             |

Images use the public Storage URL `${NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/salon-public/${path}` (helper `publicMediaUrl` in `@salonix/api`); missing images fall back to the brand artwork. Salon-side approval/rejection UI is Phase 4: Phase 3 E2E tests approve through the API.

## 6. Test fixtures

E2E and integration tests create published salons through **real owner sessions**: `create_salon` → staff, services, `staff_services`, `salon_hours` via PostgREST (RLS) → `publish_salon`; customers via the admin API. Never through `seed.sql`.

New test IDs: `INT-21` search filters/ordering/pagination, `INT-22` salon page shape and privacy (no `user_id`/`owner_id`), `INT-23` `my_bookings` scopes and flags, `INT-24` available dates, `DB-REV-01` reviews + rating aggregate, `DB-FAV-01` favorites RLS, `DB-MKT-01` marketplace RPC privileges, `U-DOM-05` search parameters.
