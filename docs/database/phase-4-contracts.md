# Phase 4 contracts — Salon dashboard

Binding contract for Phase 4. The Lead owns this document. Backend owns SQL/RPCs/integration. Web owns `apps/web/**` dashboard UI.

## 1. Scope

Phase 4 adds the private salon operating dashboard:

- salon business settings and profile uploads;
- category, city and neighbourhood management;
- staff, services, working hours and availability exceptions;
- day/week/month appointment calendar;
- approve/reject/cancel/complete/no-show actions;
- client CRM, preferences and service history;
- publication controls and dashboard statistics.

## 2. Authorization

Every dashboard RPC verifies a real session and a salon role. Owners and managers may manage profile, staff, services and schedules. Staff may view their assigned salon and appointments and may complete/no-show only appointments assigned to them. Direct writes remain prohibited for bookings.

Salon settings update only owner/manager-updatable salon columns. `status`, `slug`, `timezone`, `is_verified`, `suspended_at`, `suspension_reason`, `created_by`, `deleted_at` and audit fields remain protected.

## 3. Dashboard RPC read model

### 3.1 `get_salon_dashboard(p_salon_id uuid)`

Returns a JSON object containing:

- salon profile and publication status;
- categories and reference IDs;
- staff summary;
- active services;
- salon hours;
- staff hours;
- availability exceptions;
- upcoming appointment counts;
- last 30-day appointment statistics.

Anonymous, customer-only and cross-salon callers receive `NOT_AUTHORIZED` or `NOT_FOUND`. It is callable only by salon members.

### 3.2 `list_salon_bookings(p_salon_id uuid, p_from timestamptz, p_to timestamptz, p_status booking_status[] default null, p_limit integer default 100, p_offset integer default 0)`

Returns timezone-safe appointment rows:

- booking id, status, start/end, local start/end text, staff, customer name/phone snapshot, services, total price and notes.

Cross-salon callers receive `NOT_FOUND`. Owners/managers see every salon appointment. Staff see only appointments assigned to them or where no staff assignment exists.

### 3.3 `get_salon_stats(p_salon_id uuid, p_from timestamptz, p_to timestamptz)`

Returns:

- total, pending, confirmed, completed, cancelled, rejected, no_show, expired;
- new customers;
- top requested services;
- appointment trend buckets.

No payment or revenue values are computed or displayed.

## 4. Management RPCs

Phase 4 uses explicit, validated RPCs rather than broad direct table writes:

- `update_salon_profile(p_salon_id, p_name, p_description, p_audience, p_city_id, p_neighborhood_id, p_address_line, p_phone, p_whatsapp, p_email, p_booking_mode, p_pending_expiry_minutes, p_min_lead_time_minutes, p_max_advance_days, p_cancellation_cutoff_minutes, p_slot_interval_minutes, p_category_ids[])`;
- `upsert_staff(p_salon_id, p_staff_id default null, p_display_name, p_bio, p_is_bookable, p_is_active, p_sort_order, p_service_ids[])`;
- `delete_staff(p_salon_id, p_staff_id)`;
- `upsert_service(p_salon_id, p_service_id default null, p_category_id, p_name, p_description, p_price_type, p_price_minor, p_currency, p_duration_minutes, p_buffer_minutes, p_booking_mode_override, p_is_active, p_sort_order, p_staff_ids[])`;
- `delete_service(p_salon_id, p_service_id)`;
- `replace_salon_hours(p_salon_id, p_rows jsonb[])`;
- `replace_staff_hours(p_salon_id, p_staff_id, p_rows jsonb[])`;
- `upsert_availability_exception(p_salon_id, p_exception_id default null, p_staff_id, p_kind, p_starts_at, p_ends_at, p_note)`;
- `delete_availability_exception(...)`;
- `invite_salon_member(p_salon_id, p_email, p_role)`;
- `update_salon_member_role(p_salon_id, p_member_id, p_role)`;
- `remove_salon_member(p_salon_id, p_member_id)`;
- `upsert_client_profile(p_salon_id, p_customer_id default null, p_full_name, p_phone, p_notes, p_preferences)`;
- `share_client_history(p_salon_id, p_history_id, p_shared_with_client boolean)`;
- `get_salon_customer(p_salon_id, p_customer_id)`;
- `list_salon_customers(p_salon_id, p_query, p_limit default 50, p_offset default 0)`;
- `create_salon_booking` and `transition_booking` already exist and remain the booking mutation APIs.

Direct PostgREST inserts/updates/deletes for sensitive tenant tables remain restricted by RLS and column grants.

## 5. Profile and media

`salon-public` supports logo, cover and gallery uploads. The web app uploads directly to Storage only after server-side authorization and uses a server action to insert or remove the corresponding `media` row.

Limits:

- formats: JPEG, PNG, WebP;
- max size: 5 MB;
- max 20 gallery images per salon;
- logo/cover one active image per purpose;
- no orphaned public objects.

Customer private media remains private-media and signed URLs. Portfolio publication requires `portfolio_consents` with an unrevoked customer consent. A consent table is mandatory before public copying.

## 6. CRM and statistics

Customer directory entries are scoped by `salon_id`. Phone/contact details use the booking snapshot and explicit CRM fields, never the customer's full profile.

`client_service_history` supports previous services, notes and optional sharing with the customer. Public customer-facing history must require `shared_with_client = true`.

## 7. Phase 4 error codes

Add stable RPC errors:

- `INVALID_PROFILE` (422)
- `INVALID_HOURS` (422)
- `INVALID_EXCEPTION` (422)
- `INVALID_STAFF` (422)
- `INVALID_SERVICE` (422)
- `STAFF_LIMIT_REACHED` (429)
- `SERVICE_LIMIT_REACHED` (429)
- `MEMBER_NOT_FOUND` (404)
- `INVALID_MEMBER_ROLE` (422)
- `OWNER_PROTECTED` (409)
- `INVALID_MEDIA` (422)
- `CONSENT_REQUIRED` (409)

Existing booking and authorization codes remain unchanged.

## 8. Web routes

- `/[locale]/dashboard/[salonId]` — salon overview and publishing status;
- `/[locale]/dashboard/[salonId]/profile` — business information and uploads;
- `/[locale]/dashboard/[salonId]/services` — service CRUD and staff assignments;
- `/[locale]/dashboard/[salonId]/staff` — staff CRUD and assignments;
- `/[locale]/dashboard/[salonId]/hours` — split shifts and exceptions;
- `/[locale]/dashboard/[salonId]/calendar` — day/week/month appointment views;
- `/[locale]/dashboard/[salonId]/customers` — CRM directory and history;
- `/[locale]/dashboard/[salonId]/statistics` — appointment trends and service totals;
- `/[locale]/dashboard/[salonId]/settings` — booking rules and publication.

The existing `/[locale]/dashboard` remains the salon chooser/create-salon entry.

## 9. Phase 4 test IDs

Database/integration:

- ONB-02 to ONB-13
- BKM-02 to BKM-06
- BKL-01 to BKL-07
- MED-01 to MED-07
- SEC-E2E-01/02/04
- RESP-07/08/09
- A11Y-06
- ERR-05/06/07/10

Database:

- `DB-DASH-01` dashboard RPC privileges and privacy;
- `DB-DASH-02` profile update protected columns;
- `DB-DASH-03` staff/services/hours/exceptions validation and composite FKs;
- `DB-DASH-04` member invitation role protections;
- `DB-CRM-01` CRM tenancy and history sharing;
- `DB-MED-01` storage and portfolio consent.

## 10. Definition of done

Every feature has server-side authorization, RLS/grant coverage, trilingual UI copy, RTL behavior, loading/error/empty states, unit tests where appropriate, integration tests for database behavior, and Playwright E2E for critical salon workflows.
