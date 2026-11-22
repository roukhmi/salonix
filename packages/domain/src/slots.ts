/**
 * Booking helpers that mirror the database rules (docs/database/phase-2-contracts.md §4) so the
 * UI can describe a booking before asking the server. The server stays authoritative: it
 * recomputes every value and rejects anything that does not match.
 */

/** A row returned by the `get_available_slots` RPC. */
export interface SlotRow {
  staff_id: string;
  start_at: string;
  end_at: string;
}

/** One selectable time, with every staff member free at that time (sorted as returned). */
export interface TimeOption {
  startAt: string;
  endAt: string;
  staffIds: string[];
}

/**
 * Groups slots by start instant, keeping the server's order. The customer picks a time once;
 * for "any staff" the server chooses among `staffIds` when the booking is created.
 */
export function groupSlotsByStart(slots: readonly SlotRow[]): TimeOption[] {
  const byStart = new Map<number, TimeOption>();
  for (const slot of slots) {
    const key = Date.parse(slot.start_at);
    if (Number.isNaN(key)) throw new RangeError(`Invalid slot start: ${slot.start_at}`);
    const option = byStart.get(key);
    if (option) {
      if (!option.staffIds.includes(slot.staff_id)) option.staffIds.push(slot.staff_id);
    } else {
      byStart.set(key, { startAt: slot.start_at, endAt: slot.end_at, staffIds: [slot.staff_id] });
    }
  }
  return [...byStart.entries()].sort(([a], [b]) => a - b).map(([, option]) => option);
}

export interface ServiceTiming {
  durationMinutes: number;
  bufferMinutes: number;
}

/**
 * Same rules as the database: the appointment lasts the sum of the service durations; the
 * clean-up time after it is the largest buffer among the services (not their sum).
 */
export function bookingTiming(services: readonly ServiceTiming[]): ServiceTiming {
  if (services.length === 0) throw new RangeError("A booking needs at least one service");
  let durationMinutes = 0;
  let bufferMinutes = 0;
  for (const service of services) {
    if (!Number.isInteger(service.durationMinutes) || service.durationMinutes <= 0) {
      throw new RangeError(`Invalid service duration: ${service.durationMinutes}`);
    }
    if (!Number.isInteger(service.bufferMinutes) || service.bufferMinutes < 0) {
      throw new RangeError(`Invalid service buffer: ${service.bufferMinutes}`);
    }
    durationMinutes += service.durationMinutes;
    bufferMinutes = Math.max(bufferMinutes, service.bufferMinutes);
  }
  return { durationMinutes, bufferMinutes };
}

export type BookingMode = "automatic" | "manual";

/**
 * The salon's mode unless a selected service overrides it; when services disagree, `manual`
 * wins (the salon keeps control). Decides "request" vs "book" wording in the UI.
 */
export function effectiveBookingMode(
  salonMode: BookingMode,
  serviceOverrides: readonly (BookingMode | null | undefined)[],
): BookingMode {
  const overrides = serviceOverrides.filter((mode): mode is BookingMode => Boolean(mode));
  if (overrides.length === 0) return salonMode;
  return overrides.includes("manual") ? "manual" : "automatic";
}

const LOCAL_TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** True when a local `HH:MM` time is on the salon's slot grid (minutes since midnight). */
export function isOnSlotGrid(localTime: string, intervalMinutes: number): boolean {
  const match = LOCAL_TIME.exec(localTime);
  if (!match) throw new RangeError(`Invalid local time: ${localTime}`);
  if (!Number.isInteger(intervalMinutes) || intervalMinutes <= 0) {
    throw new RangeError(`Invalid slot interval: ${intervalMinutes}`);
  }
  const minutes = Number(match[1]) * 60 + Number(match[2]);
  return minutes % intervalMinutes === 0;
}
