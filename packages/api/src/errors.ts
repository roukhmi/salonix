/**
 * Stable error codes raised by Salonix RPCs (`raise sqlstate 'PTxxx' using message = '<CODE>'`).
 * PostgREST answers with HTTP `xxx` and supabase-js exposes the code as `error.message`.
 * Sources: docs/database/booking-engine.md §5, docs/database/phase-2-contracts.md §7.
 * Every code is translated in each web catalogue under `apiErrors.<CODE>` (test U-ERR-01).
 */
export const API_ERROR_STATUS = {
  // Salon creation (Phase 1)
  NOT_AUTHORIZED: 403,
  INVALID_NAME: 422,
  INVALID_CITY: 422,
  INVALID_CATEGORY: 422,
  INVALID_NEIGHBORHOOD: 422,
  SALON_LIMIT_REACHED: 429,
  // Salon invitations (Phase 4)
  INVALID_INVITATION: 422,
  EMAIL_NOT_VERIFIED: 403,
  INVITATION_UNAVAILABLE: 404,
  MEMBER_EXISTS: 409,
  INVITATION_LIMIT_REACHED: 429,
  // Portfolio consent and salon calendar (Phase 4)
  PORTFOLIO_CONSENT_REQUIRED: 403,
  INVALID_CALENDAR_RANGE: 422,
  INVALID_CLIENT_QUERY: 422,
  INVALID_STATS_RANGE: 422,
  // Booking engine (Phase 2)
  NOT_FOUND: 404,
  SALON_NOT_BOOKABLE: 422,
  SALON_SUSPENDED: 409,
  SALON_INCOMPLETE: 422,
  SERVICE_NOT_AVAILABLE: 422,
  STAFF_NOT_ELIGIBLE: 422,
  OUTSIDE_WORKING_HOURS: 422,
  LEAD_TIME_VIOLATION: 422,
  BEYOND_BOOKING_HORIZON: 422,
  INVALID_START: 422,
  INVALID_NOTE: 422,
  INVALID_CLIENT: 422,
  INVALID_REASON: 422,
  REASON_REQUIRED: 422,
  SLOT_UNAVAILABLE: 409,
  OVERLAPPING_BOOKING: 409,
  INVALID_TRANSITION: 409,
  BOOKING_EXPIRED: 409,
  CANCELLATION_WINDOW_CLOSED: 409,
  APPOINTMENT_NOT_STARTED: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  TOO_MANY_PENDING: 429,
  RATE_LIMITED: 429,
  // Marketplace, reviews (Phase 3 — docs/database/phase-3-contracts.md §4)
  INVALID_FILTER: 422,
  INVALID_RATING: 422,
  INVALID_COMMENT: 422,
  REVIEW_NOT_ALLOWED: 409,
  ALREADY_REVIEWED: 409,
  // Administration and moderation (Phase 6 — docs/database/phase-6-contracts.md)
  ALREADY_REPORTED: 409,
  CANNOT_CHANGE_OWN_ROLE: 409,
} as const satisfies Record<string, number>;

export type ApiErrorCode = keyof typeof API_ERROR_STATUS;
export type ApiFailureCode = ApiErrorCode | "UNKNOWN";

export const API_ERROR_CODES = Object.keys(API_ERROR_STATUS) as ApiErrorCode[];

export function isApiErrorCode(value: unknown): value is ApiErrorCode {
  return typeof value === "string" && Object.hasOwn(API_ERROR_STATUS, value);
}

/** The shape of supabase-js / PostgREST errors this module needs. */
export interface RpcErrorLike {
  message?: string | null;
  code?: string | null;
}

/**
 * Maps an RPC error to a stable code. A Postgres permission error (`42501`: missing grant, e.g.
 * an anonymous caller on an authenticated-only RPC) counts as `NOT_AUTHORIZED`; anything else
 * unrecognised is `UNKNOWN`, so callers show a generic message and log the details.
 */
export function apiErrorCode(error: RpcErrorLike | null | undefined): ApiFailureCode {
  if (!error) return "UNKNOWN";
  const message = (error.message ?? "").trim();
  if (isApiErrorCode(message)) return message;
  if (error.code === "42501") return "NOT_AUTHORIZED";
  return "UNKNOWN";
}

/** Result of every `@salonix/api` call: data, or a stable code (never a thrown RPC error). */
export type ApiResult<T> = { ok: true; data: T } | { ok: false; code: ApiFailureCode };
