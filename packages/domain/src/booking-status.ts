/**
 * Mirror of the booking state machine enforced by PostgreSQL (`transition_booking`,
 * `booking_status_transitions`). The database is authoritative; this copy lets the UI show
 * only the actions that will succeed. A database test asserts both stay identical.
 * Spec: docs/database/booking-engine.md §1.1.
 */
export const BOOKING_STATUSES = [
  "pending",
  "confirmed",
  "rejected",
  "cancelled",
  "completed",
  "no_show",
  "expired",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const ACTOR_KINDS = ["customer", "salon", "system", "admin"] as const;
export type ActorKind = (typeof ACTOR_KINDS)[number];

/** Statuses that hold the time slot (subject to `expires_at` for pending). */
export const ACTIVE_STATUSES = ["pending", "confirmed"] as const satisfies readonly BookingStatus[];

export const TERMINAL_STATUSES = [
  "rejected",
  "cancelled",
  "completed",
  "no_show",
  "expired",
] as const satisfies readonly BookingStatus[];

export interface Transition {
  from: BookingStatus;
  to: BookingStatus;
  actor: ActorKind;
}

/** Every permitted status change. Anything else is `INVALID_TRANSITION`. */
export const BOOKING_TRANSITIONS: readonly Transition[] = [
  { from: "pending", to: "confirmed", actor: "salon" },
  { from: "pending", to: "rejected", actor: "salon" },
  { from: "pending", to: "cancelled", actor: "customer" },
  { from: "pending", to: "cancelled", actor: "admin" },
  { from: "pending", to: "expired", actor: "system" },
  { from: "confirmed", to: "cancelled", actor: "customer" },
  { from: "confirmed", to: "cancelled", actor: "salon" },
  { from: "confirmed", to: "cancelled", actor: "admin" },
  { from: "confirmed", to: "completed", actor: "salon" },
  { from: "confirmed", to: "no_show", actor: "salon" },
];

/** Initial statuses a booking may be created with, per actor. */
export const INITIAL_STATUSES: Readonly<Record<"customer" | "salon", readonly BookingStatus[]>> = {
  customer: ["pending", "confirmed"],
  salon: ["confirmed"],
};

export function isActiveStatus(status: BookingStatus): boolean {
  return (ACTIVE_STATUSES as readonly BookingStatus[]).includes(status);
}

export function isTerminalStatus(status: BookingStatus): boolean {
  return (TERMINAL_STATUSES as readonly BookingStatus[]).includes(status);
}

export function canTransition(from: BookingStatus, to: BookingStatus, actor: ActorKind): boolean {
  return BOOKING_TRANSITIONS.some((t) => t.from === from && t.to === to && t.actor === actor);
}

/** Target statuses `actor` may move a booking to from `from` (time guards not included). */
export function nextStatuses(from: BookingStatus, actor: ActorKind): BookingStatus[] {
  return BOOKING_TRANSITIONS.filter((t) => t.from === from && t.actor === actor).map((t) => t.to);
}
