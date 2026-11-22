import type { Database } from "@salonix/types";
import type { PostgrestError } from "@supabase/supabase-js";
import { expect } from "vitest";
import type { Client } from "./supabase";

type Tables = Database["public"]["Tables"];
type Enums = Database["public"]["Enums"];
export type BookingRow = Tables["bookings"]["Row"];
export type BookingStatus = Enums["booking_status"];
export type BookingSource = Enums["booking_source"];

/** HTTP status of every stable RPC error code (phase-2-contracts.md §4/§7, booking-engine.md §5). */
export const ERROR_STATUS = {
  NOT_AUTHORIZED: 403,
  NOT_FOUND: 404,
  SALON_NOT_BOOKABLE: 422,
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
  SALON_INCOMPLETE: 422,
  SLOT_UNAVAILABLE: 409,
  OVERLAPPING_BOOKING: 409,
  INVALID_TRANSITION: 409,
  BOOKING_EXPIRED: 409,
  CANCELLATION_WINDOW_CLOSED: 409,
  IDEMPOTENCY_KEY_REUSED: 409,
  APPOINTMENT_NOT_STARTED: 409,
  SALON_SUSPENDED: 409,
  TOO_MANY_PENDING: 429,
  RATE_LIMITED: 429,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

interface RpcLike {
  error: PostgrestError | null;
  status: number;
}

/** Asserts the documented error: `message = CODE`, `code = PTxxx`, HTTP status `xxx`. */
export function expectRpcError(result: RpcLike, code: ErrorCode, label?: string): void {
  const status = ERROR_STATUS[code];
  const where = label ? `${label}: ` : "";
  expect(result.error?.message, `${where}message`).toBe(code);
  expect(result.error?.code, `${where}sqlstate`).toBe(`PT${status}`);
  expect(result.status, `${where}HTTP status`).toBe(status);
}

/** `"ok"` or the error message (the stable code), for tallying concurrent outcomes. */
export function outcome(result: RpcLike): string {
  return result.error ? result.error.message : "ok";
}

export function tally(outcomes: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of outcomes) counts[item] = (counts[item] ?? 0) + 1;
  return counts;
}

export const iso = (instant: Date | string) => new Date(instant).toISOString();

/** Dates are sent as UTC ISO strings; strings are sent verbatim (e.g. an explicit `+01:00` form). */
const instantArg = (instant: Date | string) =>
  typeof instant === "string" ? instant : instant.toISOString();

export interface CreateBookingInput {
  salonId: string;
  serviceIds: string[];
  startAt: Date | string;
  staffId?: string | null;
  note?: string | null;
  idempotencyKey?: string | null;
  source?: BookingSource;
}

export function createBookingArgs(input: CreateBookingInput) {
  return {
    p_salon_id: input.salonId,
    p_service_ids: input.serviceIds,
    p_start_at: instantArg(input.startAt),
    ...(input.staffId !== undefined && input.staffId !== null ? { p_staff_id: input.staffId } : {}),
    ...(input.note !== undefined && input.note !== null ? { p_customer_note: input.note } : {}),
    ...(input.idempotencyKey ? { p_idempotency_key: input.idempotencyKey } : {}),
    ...(input.source ? { p_source: input.source } : {}),
  };
}

/** `create_booking` as the signed-in customer (the operation under test; never throws). */
export function createBooking(client: Client, input: CreateBookingInput) {
  return client.rpc("create_booking", createBookingArgs(input));
}

/** `create_booking` that must succeed. */
export async function bookOk(client: Client, input: CreateBookingInput): Promise<BookingRow> {
  const { data, error } = await createBooking(client, input);
  if (error || !data) {
    throw new Error(`create_booking failed: ${error?.code ?? ""} ${error?.message ?? "no data"}`);
  }
  return data;
}

export interface SalonBookingInput {
  salonId: string;
  serviceIds: string[];
  startAt: Date | string;
  staffId: string;
  clientName: string;
  clientPhone?: string | null;
  note?: string | null;
  idempotencyKey?: string | null;
}

export function createSalonBooking(client: Client, input: SalonBookingInput) {
  return client.rpc("create_salon_booking", {
    p_salon_id: input.salonId,
    p_service_ids: input.serviceIds,
    p_start_at: instantArg(input.startAt),
    p_staff_id: input.staffId,
    p_client_name: input.clientName,
    ...(input.clientPhone ? { p_client_phone: input.clientPhone } : {}),
    ...(input.note ? { p_note: input.note } : {}),
    ...(input.idempotencyKey ? { p_idempotency_key: input.idempotencyKey } : {}),
  });
}

export async function salonBookOk(client: Client, input: SalonBookingInput): Promise<BookingRow> {
  const { data, error } = await createSalonBooking(client, input);
  if (error || !data) {
    throw new Error(
      `create_salon_booking failed: ${error?.code ?? ""} ${error?.message ?? "no data"}`,
    );
  }
  return data;
}

export function transition(
  client: Client,
  bookingId: string,
  toStatus: BookingStatus,
  reason?: string,
) {
  return client.rpc("transition_booking", {
    p_booking_id: bookingId,
    p_to_status: toStatus,
    ...(reason !== undefined ? { p_reason: reason } : {}),
  });
}

export async function transitionOk(
  client: Client,
  bookingId: string,
  toStatus: BookingStatus,
  reason?: string,
): Promise<BookingRow> {
  const { data, error } = await transition(client, bookingId, toStatus, reason);
  if (error || !data) {
    throw new Error(
      `transition_booking(${toStatus}) failed: ${error?.code ?? ""} ${error?.message ?? "no data"}`,
    );
  }
  return data;
}

export interface Slot {
  staffId: string;
  startAt: string;
  endAt: string;
}

export function getSlots(
  client: Client,
  input: { salonId: string; serviceIds: string[]; localDate: string; staffId?: string },
) {
  return client.rpc("get_available_slots", {
    p_salon_id: input.salonId,
    p_service_ids: input.serviceIds,
    p_local_date: input.localDate,
    ...(input.staffId ? { p_staff_id: input.staffId } : {}),
  });
}

/** Available slots normalised to ISO instants; fails the test on an RPC error. */
export async function slotsOk(
  client: Client,
  input: { salonId: string; serviceIds: string[]; localDate: string; staffId?: string },
): Promise<Slot[]> {
  const { data, error } = await getSlots(client, input);
  if (error || !data) {
    throw new Error(`get_available_slots failed: ${error?.code ?? ""} ${error?.message ?? ""}`);
  }
  return data.map((row) => ({
    staffId: row.staff_id,
    startAt: iso(row.start_at),
    endAt: iso(row.end_at),
  }));
}

/** Start instants (ISO) offered for one staff member. */
export function startsFor(slots: Slot[], staffId: string): string[] {
  return slots.filter((slot) => slot.staffId === staffId).map((slot) => slot.startAt);
}
