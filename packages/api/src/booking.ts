import type { Database } from "@salonix/types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { apiErrorCode, type ApiResult, type RpcErrorLike } from "./errors";

/**
 * Typed calls to the booking-engine RPCs (docs/database/phase-2-contracts.md §4), shared by the
 * web app and the mobile app. Each call runs as the client's user (RLS applies) and returns an
 * `ApiResult`: data, or one stable error code — RPC errors are never thrown.
 */
export type SalonixClient = SupabaseClient<Database>;

type Tables = Database["public"]["Tables"];
type Enums = Database["public"]["Enums"];

export type Booking = Tables["bookings"]["Row"];
export type Salon = Tables["salons"]["Row"];
export type BookingStatus = Enums["booking_status"];

export interface AvailableSlot {
  staff_id: string;
  start_at: string;
  end_at: string;
}

async function call<T>(
  request: PromiseLike<{ data: T | null; error: RpcErrorLike | null }>,
): Promise<ApiResult<T>> {
  const { data, error } = await request;
  if (error) return { ok: false, code: apiErrorCode(error) };
  if (data === null) return { ok: false, code: "UNKNOWN" };
  return { ok: true, data };
}

/** Optional RPC arguments are omitted rather than sent as null (SQL defaults apply). */
function optional<K extends string, V>(key: K, value: V | null | undefined): Partial<Record<K, V>> {
  return value === null || value === undefined ? {} : ({ [key]: value } as Record<K, V>);
}

export interface SlotQuery {
  salonId: string;
  serviceIds: string[];
  /** Salon-local calendar date, `YYYY-MM-DD`. */
  localDate: string;
  /** A specific staff member, or omitted for "any staff". */
  staffId?: string | null;
}

export function getAvailableSlots(
  client: SalonixClient,
  query: SlotQuery,
): Promise<ApiResult<AvailableSlot[]>> {
  return call(
    client.rpc("get_available_slots", {
      p_salon_id: query.salonId,
      p_service_ids: query.serviceIds,
      p_local_date: query.localDate,
      ...optional("p_staff_id", query.staffId),
    }),
  );
}

export interface BookingRequest {
  salonId: string;
  serviceIds: string[];
  /** The chosen slot's `start_at`, unchanged. */
  startAt: string;
  staffId?: string | null;
  customerNote?: string | null;
  /**
   * Required here (optional in SQL): one key per booking attempt, reused on every retry, so a
   * double submit or a retry after a timeout never creates two bookings (CON-04…06).
   */
  idempotencyKey: string;
  source?: "marketplace_web" | "marketplace_mobile";
}

export function createBooking(
  client: SalonixClient,
  request: BookingRequest,
): Promise<ApiResult<Booking>> {
  return call(
    client.rpc("create_booking", {
      p_salon_id: request.salonId,
      p_service_ids: request.serviceIds,
      p_start_at: request.startAt,
      p_idempotency_key: request.idempotencyKey,
      ...optional("p_staff_id", request.staffId),
      ...optional("p_customer_note", request.customerNote),
      ...optional("p_source", request.source),
    }),
  );
}

export interface SalonBookingRequest {
  salonId: string;
  serviceIds: string[];
  startAt: string;
  staffId: string;
  clientName: string;
  /** E.164 (`+212…`), normalised with `@salonix/validation` before calling. */
  clientPhone?: string | null;
  note?: string | null;
  idempotencyKey: string;
}

export function createSalonBooking(
  client: SalonixClient,
  request: SalonBookingRequest,
): Promise<ApiResult<Booking>> {
  return call(
    client.rpc("create_salon_booking", {
      p_salon_id: request.salonId,
      p_service_ids: request.serviceIds,
      p_start_at: request.startAt,
      p_staff_id: request.staffId,
      p_client_name: request.clientName,
      p_idempotency_key: request.idempotencyKey,
      ...optional("p_client_phone", request.clientPhone),
      ...optional("p_note", request.note),
    }),
  );
}

export interface TransitionRequest {
  bookingId: string;
  toStatus: BookingStatus;
  /** Required when a salon or an admin cancels; shown to the customer. */
  reason?: string | null;
}

export function transitionBooking(
  client: SalonixClient,
  request: TransitionRequest,
): Promise<ApiResult<Booking>> {
  return call(
    client.rpc("transition_booking", {
      p_booking_id: request.bookingId,
      p_to_status: request.toStatus,
      ...optional("p_reason", request.reason),
    }),
  );
}

export function publishSalon(client: SalonixClient, salonId: string): Promise<ApiResult<Salon>> {
  return call(client.rpc("publish_salon", { p_salon_id: salonId }));
}

export function unpublishSalon(client: SalonixClient, salonId: string): Promise<ApiResult<Salon>> {
  return call(client.rpc("unpublish_salon", { p_salon_id: salonId }));
}
