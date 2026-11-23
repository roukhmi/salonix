"use server";

import {
  createBooking,
  getAvailableSlots,
  transitionBooking,
  type ApiFailureCode,
} from "@salonix/api";
import { DEFAULT_TIME_ZONE, groupSlotsByStart, utcToZoned } from "@salonix/domain";
import { DEFAULT_LOCALE, isLocale } from "@salonix/validation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MAX_NOTE_LENGTH, MAX_SERVICES_PER_BOOKING } from "@/lib/booking-selection";
import { callRpc } from "@/lib/rpc";
import { createClient } from "@/lib/supabase/server";
import { currentUserId } from "@/lib/viewer";

/**
 * Booking flow (phase-3-contracts.md §5): availability reads and the customer's booking writes.
 * Slot times are converted to the salon's wall clock here, on the server, whose time zone data
 * is current (U-DOM-02); browsers may still have pre-2026 data for Morocco.
 */

const uuid = z.string().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i);
const localDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const serviceIds = z.array(uuid).min(1).max(MAX_SERVICES_PER_BOOKING);

const availabilitySchema = z.object({
  salonId: uuid,
  serviceIds,
  staffId: uuid.nullable(),
});

export type ActionFailure = { ok: false; code: ApiFailureCode };

export type DatesResult = { ok: true; dates: string[] } | ActionFailure;

/** Salon-local dates with at least one slot in `[from, from + days)` (`get_available_dates`). */
export async function loadAvailableDatesAction(input: unknown): Promise<DatesResult> {
  const parsed = availabilitySchema
    .extend({ from: localDate, days: z.number().int().min(1).max(31) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID_FILTER" };
  const supabase = await createClient();
  const result = await callRpc<string[]>(supabase, "get_available_dates", {
    p_salon_id: parsed.data.salonId,
    p_service_ids: parsed.data.serviceIds,
    p_from: parsed.data.from,
    p_days: parsed.data.days,
    p_staff_id: parsed.data.staffId,
  });
  if (!result.ok) return result;
  const dates = Array.isArray(result.data)
    ? result.data.filter((d): d is string => typeof d === "string").map((d) => d.slice(0, 10))
    : [];
  return { ok: true, dates };
}

export interface TimeChoice {
  /** `start_at` exactly as returned by `get_available_slots`. */
  startAt: string;
  endAt: string;
  /** Salon wall-clock `HH:MM`. */
  time: string;
  endTime: string;
  staffIds: string[];
}

export type TimesResult = { ok: true; times: TimeChoice[] } | ActionFailure;

function validTimeZone(value: string): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return value;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** Bookable times on a salon-local date, grouped by start (`groupSlotsByStart`). */
export async function loadTimesAction(input: unknown): Promise<TimesResult> {
  const parsed = availabilitySchema
    .extend({ date: localDate, timezone: z.string().min(1).max(64) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, code: "INVALID_FILTER" };
  const timeZone = validTimeZone(parsed.data.timezone);
  const supabase = await createClient();
  const result = await getAvailableSlots(supabase, {
    salonId: parsed.data.salonId,
    serviceIds: parsed.data.serviceIds,
    localDate: parsed.data.date,
    staffId: parsed.data.staffId,
  });
  if (!result.ok) return result;
  try {
    const times = groupSlotsByStart(result.data).map((option) => ({
      startAt: option.startAt,
      endAt: option.endAt,
      time: utcToZoned(new Date(option.startAt), timeZone).time,
      endTime: utcToZoned(new Date(option.endAt), timeZone).time,
      staffIds: option.staffIds,
    }));
    return { ok: true, times };
  } catch (error) {
    console.error("[booking] invalid slot rows", error);
    return { ok: false, code: "UNKNOWN" };
  }
}

const createSchema = z.object({
  salonId: uuid,
  serviceIds,
  staffId: uuid.nullable(),
  startAt: z
    .string()
    .min(1)
    .max(40)
    .refine((value) => !Number.isNaN(Date.parse(value))),
  note: z.string().max(MAX_NOTE_LENGTH * 2),
  idempotencyKey: uuid,
});

export type CreateBookingResult =
  { ok: true; booking: { id: string; status: "pending" | "confirmed" } } | ActionFailure;

/**
 * `create_booking` as the signed-in customer. The idempotency key comes from the browser and is
 * reused on retries; identity, prices, staff assignment and status are decided by the database.
 */
export async function createBookingAction(input: unknown): Promise<CreateBookingResult> {
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, code: "UNKNOWN" };
  const note = parsed.data.note.trim();
  if (note.length > MAX_NOTE_LENGTH) return { ok: false, code: "INVALID_NOTE" };

  const supabase = await createClient();
  if (!(await currentUserId(supabase))) return { ok: false, code: "NOT_AUTHORIZED" };

  const result = await createBooking(supabase, {
    salonId: parsed.data.salonId,
    serviceIds: parsed.data.serviceIds,
    startAt: parsed.data.startAt,
    staffId: parsed.data.staffId,
    customerNote: note === "" ? null : note,
    idempotencyKey: parsed.data.idempotencyKey,
    source: "marketplace_web",
  });
  if (!result.ok) {
    if (result.code === "UNKNOWN") console.error("[booking] create_booking failed");
    return result;
  }
  const status = result.data.status === "confirmed" ? "confirmed" : "pending";
  return { ok: true, booking: { id: result.data.id, status } };
}

function record(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
}

export type SimpleResult = { ok: true } | ActionFailure;

/** The customer cancels their booking (`transition_booking` → cancelled, reason optional). */
export async function cancelBookingAction(input: unknown): Promise<SimpleResult> {
  const raw = record(input);
  const locale = isLocale(raw.locale) ? raw.locale : DEFAULT_LOCALE;
  const parsed = z
    .object({ bookingId: uuid, reason: z.string().max(1000) })
    .safeParse({ bookingId: raw.bookingId, reason: raw.reason ?? "" });
  if (!parsed.success) return { ok: false, code: "UNKNOWN" };
  const reason = parsed.data.reason.trim();
  if (reason.length > 300) return { ok: false, code: "INVALID_REASON" };

  const supabase = await createClient();
  if (!(await currentUserId(supabase))) return { ok: false, code: "NOT_AUTHORIZED" };
  const result = await transitionBooking(supabase, {
    bookingId: parsed.data.bookingId,
    toStatus: "cancelled",
    reason: reason === "" ? null : reason,
  });
  if (!result.ok) return result;
  revalidatePath(`/${locale}/bookings`);
  return { ok: true };
}

/** A review of a completed booking (`submit_review`, phase-3-contracts.md §2). */
export async function submitReviewAction(input: unknown): Promise<SimpleResult> {
  const raw = record(input);
  const locale = isLocale(raw.locale) ? raw.locale : DEFAULT_LOCALE;
  const parsed = z
    .object({ bookingId: uuid, rating: z.number().int(), comment: z.string().max(4000) })
    .safeParse({ bookingId: raw.bookingId, rating: raw.rating, comment: raw.comment ?? "" });
  if (!parsed.success) return { ok: false, code: "INVALID_RATING" };
  if (parsed.data.rating < 1 || parsed.data.rating > 5)
    return { ok: false, code: "INVALID_RATING" };
  const comment = parsed.data.comment.trim();
  if (comment.length > 1000) return { ok: false, code: "INVALID_COMMENT" };

  const supabase = await createClient();
  if (!(await currentUserId(supabase))) return { ok: false, code: "NOT_AUTHORIZED" };
  const result = await callRpc<unknown>(supabase, "submit_review", {
    p_booking_id: parsed.data.bookingId,
    p_rating: parsed.data.rating,
    p_comment: comment === "" ? null : comment,
  });
  if (!result.ok) return result;
  revalidatePath(`/${locale}/bookings`);
  return { ok: true };
}
