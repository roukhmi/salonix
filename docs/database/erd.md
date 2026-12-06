# Database design (ERD)

PostgreSQL (Supabase). This document is the contract for migrations, RLS and application code. The **Phase** column says when a table is created; later phases may add columns but must not change the meaning of existing ones.

## 1. Entity-relationship diagram

```mermaid
erDiagram
  auth_users ||--|| profiles : "1:1"
  auth_users ||--o| platform_roles : "may have"
  regions ||--o{ cities : contains
  cities ||--o{ neighborhoods : contains
  cities ||--o{ salons : "located in"
  neighborhoods |o--o{ salons : "located in"
  salons ||--o{ salon_category_links : ""
  salon_categories ||--o{ salon_category_links : ""
  salons ||--o{ salon_members : "members"
  auth_users ||--o{ salon_members : "belongs to"
  salons ||--o{ staff : "scheduling resources"
  salon_members |o--o| staff : "may log in as"
  salons ||--o{ services : offers
  service_categories |o--o{ services : classifies
  staff ||--o{ staff_services : performs
  services ||--o{ staff_services : "performed by"
  salons ||--o{ salon_hours : "opening hours"
  staff ||--o{ staff_hours : "working hours"
  salons ||--o{ availability_exceptions : ""
  staff |o--o{ availability_exceptions : ""
  salons ||--o{ client_salon_profiles : "salon CRM"
  auth_users |o--o{ client_salon_profiles : ""
  salons ||--o{ bookings : receives
  staff ||--o{ bookings : "assigned to"
  client_salon_profiles ||--o{ bookings : ""
  auth_users |o--o{ bookings : "customer"
  bookings ||--|{ booking_services : includes
  services |o--o{ booking_services : ""
  bookings ||--o{ booking_events : "status history"
  client_salon_profiles ||--o{ client_service_history : ""
  bookings |o--o{ client_service_history : ""
  salons |o--o{ media : ""
  bookings |o--o{ media : "reference photos"
  client_service_history |o--o{ media : ""
  media ||--o{ portfolio_consents : ""
  bookings ||--o| reviews : "reviewed in"
  auth_users ||--o{ favorites : ""
  salons ||--o{ favorites : ""
  auth_users ||--o{ notifications : receives
  notifications ||--o{ notification_deliveries : "outbox"
  auth_users ||--o{ notification_preferences : ""
  auth_users ||--o{ push_tokens : ""
  auth_users |o--o{ content_reports : files
```

`audit_logs` and `booking_status_transitions` stand alone (no foreign keys by design: audit rows outlive the entities they describe).

## 2. Conventions

| Topic       | Rule                                                                                                                                                                                                                                    |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keys        | `id uuid primary key default gen_random_uuid()` (logs use `bigint generated always as identity`).                                                                                                                                       |
| Timestamps  | `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()` maintained by trigger `private.set_updated_at()`.                                                                                      |
| Soft delete | `deleted_at timestamptz` on `salons`, `staff`, `services`, `media` (history must keep pointing at them). Everything else hard-deletes.                                                                                                  |
| Tenancy     | Every salon-owned row carries `salon_id`. Child tables reference parents with **composite foreign keys** `(salon_id, x_id) → parent(salon_id, id)` so a row can never link two salons. Parents expose `unique (salon_id, id)` for this. |
| Enums       | Postgres enums for closed sets (listed in §4). Extend with `alter type … add value` in a dedicated migration.                                                                                                                           |
| Text limits | `check (char_length(x) between a and b)` on user text.                                                                                                                                                                                  |
| Money       | `price_minor integer` (centimes) + `currency char(3) default 'MAD'`.                                                                                                                                                                    |
| Phone       | E.164. Profiles: `^\+212[5-8][0-9]{8}$` (Morocco). Salon contact numbers: generic E.164 `^\+[1-9][0-9]{6,14}$` (future international salons).                                                                                           |
| Local times | `time` columns + ISO weekday `smallint` (1 = Monday … 7 = Sunday) + the salon's IANA `timezone`.                                                                                                                                        |
| Schemas     | `public`: API-exposed tables and RPCs. `private`: helper functions and internal tables, never exposed by PostgREST.                                                                                                                     |
| Seed policy | Real reference data (regions, cities, categories, transition table) ships in **migrations** (all environments). Demo users/salons live only in `supabase/seed.sql` (local), with names prefixed `[DEV]`.                                |

## 3. Tables

### 3.1 Reference data (Phase 1)

**regions** — Morocco's 12 regions (2015 division).

| column                      | type        | rules                                   |
| --------------------------- | ----------- | --------------------------------------- |
| id                          | uuid PK     |                                         |
| code                        | text        | unique, ISO 3166-2:MA (`MA-01`…`MA-12`) |
| name_ar / name_fr / name_en | text        | not null                                |
| sort_order                  | smallint    | default 0                               |
| is_active                   | boolean     | default true                            |
| created_at / updated_at     | timestamptz |                                         |

**cities**

| column                      | type                        | rules                                                            |
| --------------------------- | --------------------------- | ---------------------------------------------------------------- |
| id                          | uuid PK                     |                                                                  |
| region_id                   | uuid                        | FK regions, not null, indexed                                    |
| slug                        | text                        | unique, kebab-case (`casablanca`, `ben-guerir`)                  |
| name_ar / name_fr / name_en | text                        | not null                                                         |
| latitude / longitude        | numeric(8,6) / numeric(9,6) | nullable, both or neither (filled when verified — never guessed) |
| is_featured                 | boolean                     | default false (homepage ordering)                                |
| is_active                   | boolean                     | default true                                                     |
| created_at / updated_at     | timestamptz                 |                                                                  |

Not hard-coded in the app: the list is data, and admins add cities (Phase 6). Phase 1 ships the 12 regions and the main cities of each region.

**neighborhoods**

| column                      | type    | rules                                    |
| --------------------------- | ------- | ---------------------------------------- |
| id                          | uuid PK |                                          |
| city_id                     | uuid    | FK cities, not null                      |
| slug                        | text    | unique per city                          |
| name_ar / name_fr / name_en | text    | not null                                 |
| is_active                   | boolean | default true                             |
| timestamps                  |         | `unique (city_id, id)` for composite FKs |

**salon_categories** (hair salon, barbershop, beauty institute, nails, makeup; spa & hammam is kept but inactive — product scope is hair and beauty) and **service_categories** (haircut, beard, shave, colouring, keratin, bridal hairstyle, henna, waxing, facial, manicure…; hammam and massage are inactive): `id`, `slug unique`, `name_ar/fr/en`, `sort_order`, `is_active`, timestamps. Service categories are global so customers can search "keratin" across salons; each salon's own service names stay free text.

### 3.2 Identity (Phase 1)

**profiles** — one row per auth user, created by trigger on `auth.users` insert from `raw_user_meta_data`.

| column       | type         | rules                                                                                |
| ------------ | ------------ | ------------------------------------------------------------------------------------ |
| id           | uuid PK      | FK `auth.users(id)` on delete cascade                                                |
| full_name    | text         | not null default `''`, ≤ 120 chars                                                   |
| phone        | text         | nullable, Moroccan E.164                                                             |
| locale       | app_locale   | not null default `fr`                                                                |
| account_type | account_type | not null default `customer` — onboarding hint only, **never** used for authorization |
| avatar_path  | text         | nullable (storage path)                                                              |
| timestamps   |              |                                                                                      |

Sign-up metadata contract (`supabase.auth.signUp({ options: { data } })`): `{ full_name: string, locale: 'ar'|'fr'|'en', account_type: 'customer'|'business' }`. The trigger ignores unknown keys and falls back to defaults for invalid values.

**platform_roles** — `user_id uuid PK FK auth.users cascade`, `role platform_role` (`admin`, `moderator`), `granted_by uuid null`, `created_at`. No API writes: granted by SQL (runbook) or a future audited admin RPC.

### 3.3 Salons (Phase 1)

**salons**

| column                           | type               | rules                                                                                        |
| -------------------------------- | ------------------ | -------------------------------------------------------------------------------------------- |
| id                               | uuid PK            |                                                                                              |
| slug                             | text               | unique, `^[a-z0-9]+(-[a-z0-9]+)*$`, generated by `create_salon` (name + short random suffix) |
| name                             | text               | 2–120 chars                                                                                  |
| description                      | text               | nullable, ≤ 2000                                                                             |
| audience                         | salon_audience     | `men` · `women` · `unisex`                                                                   |
| city_id                          | uuid               | FK cities, not null                                                                          |
| neighborhood_id                  | uuid               | nullable; composite FK `(city_id, neighborhood_id) → neighborhoods(city_id, id)`             |
| address_line                     | text               | nullable, ≤ 200                                                                              |
| latitude / longitude             | numeric            | nullable, both or neither, valid ranges                                                      |
| phone / whatsapp                 | text               | nullable, E.164                                                                              |
| email                            | text               | nullable                                                                                     |
| logo_path / cover_path           | text               | nullable (bucket `salon-public`)                                                             |
| status                           | salon_status       | `draft` (default) · `published` · `suspended`                                                |
| published_at                     | timestamptz        | nullable                                                                                     |
| is_verified                      | boolean            | default false — **admin only**                                                               |
| verified_at                      | timestamptz        | admin only                                                                                   |
| suspended_at / suspension_reason | timestamptz / text | admin only                                                                                   |
| booking_mode                     | booking_mode       | `automatic` · `manual` (default `manual`, decision D8)                                       |
| pending_expiry_minutes           | smallint           | default 15, 5–1440                                                                           |
| min_lead_time_minutes            | integer            | default 60, 0–10080                                                                          |
| max_advance_days                 | smallint           | default 60, 1–365                                                                            |
| cancellation_cutoff_minutes      | integer            | default 120, 0–10080                                                                         |
| slot_interval_minutes            | smallint           | default 15, one of 5/10/15/20/30/60                                                          |
| timezone                         | text               | default `Africa/Casablanca`, validated against `pg_timezone_names` by trigger                |
| created_by                       | uuid               | FK auth.users on delete set null                                                             |
| timestamps + deleted_at          |                    |                                                                                              |

Indexes: `(city_id) where status = 'published' and deleted_at is null`, `(neighborhood_id)`, `(status)`. Search vectors and rating aggregates arrive in Phase 3.

**salon_category_links** — `salon_id` (FK cascade), `category_id` (FK salon_categories), PK `(salon_id, category_id)`.

**salon_members** — `id`, `salon_id` (FK cascade), `user_id` (FK auth.users cascade), `role salon_member_role` (`owner` · `manager` · `staff`), timestamps; `unique (salon_id, user_id)`; **exactly one owner**: partial unique index `(salon_id) where role = 'owner'`. Owners are created only by `create_salon`.

### 3.4 Catalogue and schedules (Phase 1 tables, Phase 2 APIs)

**staff** — scheduling resources (a person or a chair).

| column                  | type     | rules                                                                                                        |
| ----------------------- | -------- | ------------------------------------------------------------------------------------------------------------ |
| id                      | uuid PK  | `unique (salon_id, id)`                                                                                      |
| salon_id                | uuid     | FK salons cascade                                                                                            |
| user_id                 | uuid     | nullable; composite FK `(salon_id, user_id) → salon_members(salon_id, user_id)` on delete set null (user_id) |
| display_name            | text     | 1–80                                                                                                         |
| bio                     | text     | nullable, ≤ 500                                                                                              |
| avatar_path             | text     | nullable                                                                                                     |
| is_bookable             | boolean  | default true                                                                                                 |
| is_active               | boolean  | default true                                                                                                 |
| sort_order              | smallint | default 0                                                                                                    |
| timestamps + deleted_at |          | partial unique `(salon_id, user_id) where user_id is not null`                                               |

**services**

| column                  | type         | rules                                              |
| ----------------------- | ------------ | -------------------------------------------------- |
| id                      | uuid PK      | `unique (salon_id, id)`                            |
| salon_id                | uuid         | FK salons cascade                                  |
| category_id             | uuid         | nullable FK service_categories                     |
| name                    | text         | 1–120                                              |
| description             | text         | nullable, ≤ 1000                                   |
| price_type              | price_type   | `fixed` (default) · `starting_at` · `on_request`   |
| price_minor             | integer      | ≥ 0; null **iff** `price_type = 'on_request'`      |
| currency                | char(3)      | default `MAD`                                      |
| duration_minutes        | smallint     | 5–720                                              |
| buffer_minutes          | smallint     | default 0, 0–240 (clean-up time after the service) |
| booking_mode_override   | booking_mode | nullable (null = salon default)                    |
| is_active               | boolean      | default true                                       |
| sort_order              | smallint     | default 0                                          |
| timestamps + deleted_at |              |                                                    |

**staff_services** — `salon_id`, `staff_id`, `service_id`; PK `(staff_id, service_id)`; composite FKs to `staff(salon_id, id)` and `services(salon_id, id)`, both cascade.

**salon_hours** — `id`, `salon_id` (FK cascade), `weekday smallint 1–7`, `opens_at time`, `closes_at time`, `check (closes_at > opens_at)`, timestamps. Several rows per day model split shifts (e.g. closed for lunch or Friday prayer). Overlaps forbidden by `exclude using gist (salon_id with =, weekday with =, private.timerange(opens_at, closes_at) with &&)`. Overnight opening is not supported in v1.

**staff_hours** — same shape keyed by `(salon_id, staff_id)` composite FK; columns `starts_at`, `ends_at`. A staff member with **no** rows inherits the salon's opening hours; effective availability is always intersected with salon hours.

**availability_exceptions** — `id`, `salon_id`, `staff_id` (nullable = whole salon; composite FK), `kind availability_exception_kind` (`closure` · `time_off` · `break` · `extra_hours`), `starts_at`/`ends_at timestamptz` (`ends_at > starts_at`), `note text` (private, ≤ 300), `created_by`, timestamps. `extra_hours` adds availability (e.g. late opening before Eid); every other kind removes it.

### 3.5 Bookings (Phase 2)

**bookings**

| column                 | type           | rules                                                                              |
| ---------------------- | -------------- | ---------------------------------------------------------------------------------- |
| id                     | uuid PK        |                                                                                    |
| salon_id               | uuid           | FK salons                                                                          |
| staff_id               | uuid           | **not null**; composite FK `(salon_id, staff_id) → staff`                          |
| client_profile_id      | uuid           | not null; composite FK `(salon_id, client_profile_id) → client_salon_profiles`     |
| customer_id            | uuid           | nullable FK auth.users on delete set null (null for walk-ins created by the salon) |
| start_at / end_at      | timestamptz    | `start_at < end_at`                                                                |
| blocked_until          | timestamptz    | `end_at + buffer`; `end_at <= blocked_until`                                       |
| status                 | booking_status | see [booking-engine.md](booking-engine.md)                                         |
| booking_mode           | booking_mode   | snapshot at creation                                                               |
| source                 | booking_source | `marketplace_web` · `marketplace_mobile` · `salon_dashboard`                       |
| customer_note          | text           | nullable, ≤ 500 (visible to the salon)                                             |
| total_price_minor      | integer        | snapshot; null if any service is `on_request`                                      |
| total_duration_minutes | smallint       | snapshot                                                                           |
| currency               | char(3)        | default `MAD`                                                                      |
| expires_at             | timestamptz    | required when `status = 'pending'`                                                 |
| idempotency_key        | uuid           | nullable                                                                           |
| request_hash           | text           | hash of the normalised request, to detect key reuse with a different payload       |
| created_by             | uuid           | the customer or salon member who created it                                        |
| cancellation_reason    | text           | nullable                                                                           |
| status_changed_at      | timestamptz    |                                                                                    |
| timestamps             |                |                                                                                    |

Constraints and indexes:

- `bookings_no_overlap`: `exclude using gist (staff_id with =, tstzrange(start_at, blocked_until, '[)') with &&) where (status in ('pending', 'confirmed'))` (requires `btree_gist`).
- `unique (created_by, idempotency_key) where idempotency_key is not null`.
- `(salon_id, start_at)`, `(customer_id, start_at desc)`, `(staff_id, start_at)`, `(expires_at) where status = 'pending'` — an immutable predicate. A predicate using `now()` is invalid and is never used.

**booking_services** — `booking_id` (FK cascade), `position smallint`, `service_id` (nullable FK, set null), snapshots `service_name`, `price_type`, `price_minor`, `duration_minutes`, `buffer_minutes`; PK `(booking_id, position)`.

**booking_events** — `id bigint identity`, `booking_id` (FK cascade), `from_status` (null on creation), `to_status`, `actor_id`, `actor_kind` (`customer` · `salon` · `system` · `admin`), `reason`, `created_at`.

**booking_status_transitions** — reference table `(from_status, to_status, actor_kind)` PK, seeded by migration, read-only. `transition_booking()` checks it, and a test asserts it matches `@salonix/domain`'s state machine.

**client_salon_profiles** — the salon's CRM record: `id`, `salon_id` (FK cascade), `customer_id` (nullable FK auth.users set null), `display_name`, `phone`, `email` (contact snapshot shared at booking time), `notes` and `preferences jsonb` (salon-private), `first_visit_at`, `last_visit_at`, timestamps; `unique (salon_id, customer_id) where customer_id is not null`; `unique (salon_id, id)`. No-show counts are computed from `bookings` (no denormalised counter to drift).

**client_service_history** — "what we did last time": `id`, `salon_id`, `client_profile_id` (composite FK cascade), `booking_id` (nullable FK set null), `staff_id` (nullable), `notes` (e.g. "fade #1 on the sides, 3 cm on top"), `shared_with_client boolean default false`, `created_by`, timestamps.

### 3.6 Media and privacy (Phase 2 / 4)

**media** — `id`, `bucket` (`salon-public` · `private-media`), `object_path` (unique per bucket), `owner_id` (uploader), `salon_id` (nullable), `purpose media_purpose` (`salon_logo` · `salon_cover` · `salon_gallery` · `staff_avatar` · `profile_avatar` · `booking_reference` · `client_history`), `booking_id` / `client_history_id` (nullable FKs), `mime_type` (`image/jpeg` · `image/png` · `image/webp`), `size_bytes` (≤ 5 MB), `width`, `height`, `created_at`, `deleted_at`.

**portfolio_consents** (Phase 4) — `id`, `media_id`, `customer_id`, `salon_id`, `granted_at`, `revoked_at`. A client photo can be copied to the public gallery only while an unrevoked consent exists; revoking removes the public copy.

### 3.7 Engagement (Phase 2–3)

- **reviews** (Phase 3) — `id`, `booking_id unique`, `salon_id`, `customer_id`, `rating smallint 1–5`, `comment ≤ 1000`, `status review_status` (`published` · `hidden` · `flagged`), `salon_reply`, `salon_replied_at`, timestamps. Created only by RPC for a **completed** booking by its customer.
- **favorites** (Phase 3) — `user_id`, `salon_id`, `created_at`, PK `(user_id, salon_id)`.
- **notifications** (Phase 2) — `id`, `user_id`, `type notification_type`, `booking_id` (nullable), `payload jsonb`, `read_at`, `created_at`.
- **notification_deliveries** (Phase 2, outbox) — `id bigint identity`, `notification_id`, `channel notification_channel` (`email` · `push`; `sms`/`whatsapp` reserved), `status delivery_status` (`pending` · `sending` · `sent` · `failed` · `skipped`), `attempts`, `next_attempt_at`, `last_error`, `provider_message_id`, timestamps; `unique (notification_id, channel)`.
- **notification_preferences** (Phase 2) — `user_id`, `channel`, `event_type`, `enabled`; PK `(user_id, channel, event_type)`. A missing row means the default (enabled).
- **push_tokens** (Phase 5) — `id`, `user_id`, `token unique`, `platform` (`ios` · `android`), `created_at`, `last_seen_at`.

### 3.8 Platform (Phase 1 / 6)

- **audit_logs** (Phase 1) — `id bigint identity`, `occurred_at`, `actor_id`, `action` (e.g. `salon.created`, `salon.verified`, `platform_role.granted`), `entity_type`, `entity_id`, `salon_id` (no FK), `metadata jsonb`. Append-only: a trigger rejects `update`/`delete` for every role.
- **content_reports** (Phase 6) — `id`, `reporter_id`, `target_type` (`salon` · `review` · `user` · `media`), `target_id`, `reason`, `details`, `status report_status` (`open` · `reviewing` · `resolved` · `dismissed`), `resolved_by`, `resolved_at`, `created_at`.
- **private.rate_limit_buckets** (Phase 2) — `key`, `window_start`, `count`; used by `private.check_rate_limit()`.

## 4. Enums

| Enum                        | Values                                                                                                                                        |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| app_locale                  | `ar`, `fr`, `en`                                                                                                                              |
| account_type                | `customer`, `business`                                                                                                                        |
| platform_role               | `admin`, `moderator`                                                                                                                          |
| salon_audience              | `men`, `women`, `unisex`                                                                                                                      |
| salon_status                | `draft`, `published`, `suspended`                                                                                                             |
| salon_member_role           | `owner`, `manager`, `staff`                                                                                                                   |
| booking_mode                | `automatic`, `manual`                                                                                                                         |
| price_type                  | `fixed`, `starting_at`, `on_request`                                                                                                          |
| availability_exception_kind | `closure`, `time_off`, `break`, `extra_hours`                                                                                                 |
| booking_status              | `pending`, `confirmed`, `rejected`, `cancelled`, `completed`, `no_show`, `expired`                                                            |
| booking_source              | `marketplace_web`, `marketplace_mobile`, `salon_dashboard`                                                                                    |
| media_purpose               | `salon_logo`, `salon_cover`, `salon_gallery`, `staff_avatar`, `profile_avatar`, `booking_reference`, `client_history`                         |
| notification_type           | `booking_requested`, `booking_confirmed`, `booking_rejected`, `booking_cancelled`, `booking_expired`, `booking_reminder`, `booking_completed` |
| notification_channel        | `in_app`, `email`, `push`, `sms`, `whatsapp`                                                                                                  |
| delivery_status             | `pending`, `sending`, `sent`, `failed`, `skipped`                                                                                             |
| review_status               | `published`, `hidden`, `flagged`                                                                                                              |
| report_status               | `open`, `reviewing`, `resolved`, `dismissed`                                                                                                  |

## 5. Functions (API surface)

| Function                                                                                        | Kind                          | Phase | Callable by         |
| ----------------------------------------------------------------------------------------------- | ----------------------------- | ----- | ------------------- |
| `private.set_updated_at()`                                                                      | trigger                       | 1     | —                   |
| `private.handle_new_user()`                                                                     | trigger on `auth.users`       | 1     | —                   |
| `private.is_platform_admin()`                                                                   | security definer, stable      | 1     | RLS policies        |
| `private.has_salon_role(salon_id, roles salon_member_role[])`                                   | security definer, stable      | 1     | RLS policies        |
| `private.is_salon_public(salon_id)`                                                             | security definer, stable      | 1     | RLS policies        |
| `private.write_audit_log(action, entity_type, entity_id, salon_id, metadata)`                   | security definer              | 1     | other functions     |
| `public.create_salon(name, audience, city_id, category_ids uuid[], neighborhood_id)` → `salons` | security definer RPC          | 1     | authenticated       |
| `public.get_available_slots(salon_id, service_ids uuid[], local_date date, staff_id)`           | security definer RPC, stable  | 2     | anon, authenticated |
| `public.create_booking(...)`                                                                    | security definer RPC          | 2     | authenticated       |
| `public.transition_booking(booking_id, to_status, reason)`                                      | security definer RPC          | 2     | authenticated       |
| `private.expire_due_bookings(limit)`                                                            | security definer, pg_cron     | 2     | cron                |
| `public.publish_salon(salon_id)` / `public.unpublish_salon(salon_id)`                           | security definer RPC          | 4     | salon owner/manager |
| `public.submit_review(booking_id, rating, comment)`                                             | security definer RPC          | 3     | authenticated       |
| `public.admin_set_salon_moderation(salon_id, …)`                                                | security definer RPC, audited | 6     | platform admin      |

Every `security definer` function sets `search_path = ''`, uses schema-qualified names, and has `execute` revoked from `public` and granted explicitly.
