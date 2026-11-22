import { effectiveBookingMode, type BookingMode } from "@salonix/domain";
import type { Locale } from "@salonix/validation";

/**
 * The booking flow's selection (services → staff → date → time) and the rules the UI applies
 * before asking the server, which stays authoritative (phase-2-contracts.md §4.2–4.3).
 */
export const MAX_SERVICES_PER_BOOKING = 5;
export const MAX_NOTE_LENGTH = 500;

export const BOOKING_STEPS = ["services", "staff", "datetime", "confirm"] as const;
export type BookingStep = (typeof BOOKING_STEPS)[number];

export interface SelectableService {
  id: string;
  priceType: "fixed" | "starting_at" | "on_request";
  priceMinor: number | null;
  currency: string;
  durationMinutes: number;
  bookingMode: BookingMode;
  staffIds: readonly string[];
}

export interface Selection {
  serviceIds: string[];
  /** null = any eligible team member. */
  staffId: string | null;
  /** Salon-local `YYYY-MM-DD`. */
  date: string | null;
  /** The chosen slot's `start_at` exactly as returned by the server. */
  startAt: string | null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_RE.test(value);
}

/** Staff members who perform every selected service (the server's eligibility rule). */
export function eligibleStaffIds(
  services: readonly SelectableService[],
  selectedIds: readonly string[],
): string[] {
  const selected = services.filter((service) => selectedIds.includes(service.id));
  if (selected.length === 0) return [];
  const [first, ...rest] = selected;
  return first!.staffIds.filter((staffId) => rest.every((s) => s.staffIds.includes(staffId)));
}

export interface BookingTotals {
  durationMinutes: number;
  /** Sum of the known prices (fixed and starting-at), in minor units. */
  priceMinor: number;
  /** True when a starting-at or on-request price makes the total a minimum. */
  isMinimum: boolean;
  /** True when no selected service has a price (all on request). */
  onRequestOnly: boolean;
  currency: string;
  mode: BookingMode;
}

/**
 * Duration, indicative price and booking mode of a selection. The mode follows
 * `effectiveBookingMode`: each service's `bookingMode` from `get_salon_page` is already its own
 * effective mode, so the booking is manual as soon as one of them is.
 */
export function bookingTotals(
  services: readonly SelectableService[],
  selectedIds: readonly string[],
  salonMode: BookingMode,
): BookingTotals {
  const selected = services.filter((service) => selectedIds.includes(service.id));
  let durationMinutes = 0;
  let priceMinor = 0;
  let isMinimum = false;
  let priced = 0;
  for (const service of selected) {
    durationMinutes += service.durationMinutes;
    if (service.priceType === "on_request" || service.priceMinor === null) {
      isMinimum = true;
      continue;
    }
    priced += 1;
    priceMinor += service.priceMinor;
    if (service.priceType === "starting_at") isMinimum = true;
  }
  return {
    durationMinutes,
    priceMinor,
    isMinimum,
    onRequestOnly: selected.length > 0 && priced === 0,
    currency: selected[0]?.currency ?? "MAD",
    mode: effectiveBookingMode(
      salonMode,
      selected.map((service) => service.bookingMode),
    ),
  };
}

/**
 * One booking attempt = one exact request. A change of services, staff, time or note is a new
 * attempt (new idempotency key); retrying the same request reuses the key, so a lost response
 * never creates a second booking.
 */
export function selectionFingerprint(selection: Selection, note: string): string {
  return JSON.stringify([
    [...selection.serviceIds].sort(),
    selection.staffId ?? "",
    selection.startAt ? Date.parse(selection.startAt) : "",
    note.trim(),
  ]);
}

/** A random UUID v4 (`crypto.randomUUID` where available, else from random bytes). */
export function newIdempotencyKey(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

type RawParams = Record<string, string | string[] | undefined>;

function first(params: RawParams, name: string): string | undefined {
  const value = params[name];
  return Array.isArray(value) ? value[0] : value;
}

export interface ParsedBookParams {
  selection: Selection;
  step: BookingStep;
}

/**
 * The selection carried in the booking URL (`?services=a,b&staff=…&date=…&start=…`), e.g. after
 * signing in at the confirmation step. Unknown or inconsistent values are dropped; the step is
 * the furthest one the remaining selection allows. The chosen time is re-checked against fresh
 * slots by the page before it is shown as selected.
 */
export function parseBookParams(
  params: RawParams,
  services: readonly SelectableService[],
): ParsedBookParams {
  const known = new Set(services.map((service) => service.id));
  const serviceIds = [
    ...new Set(
      (first(params, "services") ?? "")
        .split(",")
        .map((id) => id.trim().toLowerCase())
        .filter((id) => isUuid(id) && known.has(id)),
    ),
  ].slice(0, MAX_SERVICES_PER_BOOKING);

  const selection: Selection = { serviceIds, staffId: null, date: null, startAt: null };
  if (serviceIds.length === 0) return { selection, step: "services" };

  const staffParam = first(params, "staff")?.trim().toLowerCase();
  const eligible = eligibleStaffIds(services, serviceIds);
  if (staffParam && staffParam !== "any") {
    if (!eligible.includes(staffParam)) return { selection, step: "staff" };
    selection.staffId = staffParam;
  } else if (staffParam !== "any") {
    return { selection, step: "staff" };
  }
  if (eligible.length === 0) return { selection, step: "services" };

  const date = first(params, "date")?.trim();
  if (!date || !DATE_RE.test(date)) return { selection, step: "datetime" };
  selection.date = date;

  const start = first(params, "start")?.trim();
  if (!start || Number.isNaN(Date.parse(start))) return { selection, step: "datetime" };
  selection.startAt = start;
  return { selection, step: "confirm" };
}

/** The booking URL for a selection (locale-prefixed path + query). */
export function bookPath(locale: Locale, slug: string, selection: Selection): string {
  const params = new URLSearchParams();
  if (selection.serviceIds.length > 0) params.set("services", selection.serviceIds.join(","));
  if (selection.serviceIds.length > 0) params.set("staff", selection.staffId ?? "any");
  if (selection.date) params.set("date", selection.date);
  if (selection.date && selection.startAt) params.set("start", selection.startAt);
  const query = params.toString();
  return `/${locale}/s/${slug}/book${query ? `?${query}` : ""}`;
}
