import { describe, expect, it } from "vitest";
import {
  ACTOR_KINDS,
  BOOKING_STATUSES,
  BOOKING_TRANSITIONS,
  canTransition,
  isActiveStatus,
  isTerminalStatus,
  nextStatuses,
  type ActorKind,
  type BookingStatus,
} from "./booking-status";

/** The table from docs/database/booking-engine.md §1.1, written out independently. */
const DOCUMENTED: ReadonlyArray<[BookingStatus, BookingStatus, ActorKind]> = [
  ["pending", "confirmed", "salon"],
  ["pending", "rejected", "salon"],
  ["pending", "cancelled", "customer"],
  ["pending", "cancelled", "admin"],
  ["pending", "expired", "system"],
  ["confirmed", "cancelled", "customer"],
  ["confirmed", "cancelled", "salon"],
  ["confirmed", "cancelled", "admin"],
  ["confirmed", "completed", "salon"],
  ["confirmed", "no_show", "salon"],
];

describe("U-DOM-01 booking state machine", () => {
  it("matches the documented transition table exactly", () => {
    const key = ([from, to, actor]: readonly [string, string, string]) => `${from}>${to}:${actor}`;
    const actual = BOOKING_TRANSITIONS.map((t) => key([t.from, t.to, t.actor])).sort();
    expect(actual).toEqual(DOCUMENTED.map(key).sort());
  });

  it("allows every documented transition", () => {
    for (const [from, to, actor] of DOCUMENTED) {
      expect(canTransition(from, to, actor), `${from}→${to} by ${actor}`).toBe(true);
    }
  });

  it("forbids every other combination", () => {
    const allowed = new Set(DOCUMENTED.map(([f, t, a]) => `${f}>${t}:${a}`));
    for (const from of BOOKING_STATUSES) {
      for (const to of BOOKING_STATUSES) {
        for (const actor of ACTOR_KINDS) {
          const expected = allowed.has(`${from}>${to}:${actor}`);
          expect(canTransition(from, to, actor), `${from}→${to} by ${actor}`).toBe(expected);
        }
      }
    }
  });

  it.each([
    ["customer cannot confirm their own request", "pending", "confirmed", "customer"],
    ["salon cannot revive a rejected booking", "rejected", "confirmed", "salon"],
    ["completed is final", "completed", "cancelled", "salon"],
    ["no-show cannot become completed in v1", "no_show", "completed", "salon"],
    ["expired cannot be approved", "expired", "confirmed", "salon"],
    ["system only expires pending requests", "confirmed", "expired", "system"],
  ] as const)("%s", (_label, from, to, actor) => {
    expect(canTransition(from, to, actor)).toBe(false);
  });

  it("terminal statuses have no outgoing transitions for any actor", () => {
    for (const status of BOOKING_STATUSES.filter(isTerminalStatus)) {
      for (const actor of ACTOR_KINDS) expect(nextStatuses(status, actor)).toEqual([]);
    }
  });

  it("classifies active and terminal statuses", () => {
    expect(BOOKING_STATUSES.filter(isActiveStatus)).toEqual(["pending", "confirmed"]);
    expect(BOOKING_STATUSES.filter(isTerminalStatus)).toEqual([
      "rejected",
      "cancelled",
      "completed",
      "no_show",
      "expired",
    ]);
  });

  it("lists the actions available to each actor", () => {
    expect(nextStatuses("pending", "salon")).toEqual(["confirmed", "rejected"]);
    expect(nextStatuses("pending", "customer")).toEqual(["cancelled"]);
    expect(nextStatuses("confirmed", "salon")).toEqual(["cancelled", "completed", "no_show"]);
  });
});
