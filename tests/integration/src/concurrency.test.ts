import { describe, expect, it } from "vitest";
import {
  bookOk,
  createBooking,
  createSalonBooking,
  expectRpcError,
  iso,
  outcome,
  tally,
  transition,
  type BookingRow,
  type CreateBookingInput,
} from "./helpers/booking";
import { dedicatedConnection, makePendingOverdue, overlappingActivePairs, sql } from "./helpers/db";
import { createCustomer, nth, setupSalon, type SalonFixture } from "./helpers/salon";
import type { TestUser } from "./helpers/supabase";
import { addMinutes, at, localDate } from "./helpers/time";
import { activeBookings, bookingState, eventsOf, notificationsOf } from "./helpers/verify";

/**
 * Group G: independent clients, each with its own real session, fired at the same time
 * (`Promise.all` starts every HTTP request before any answer arrives). PostgREST runs them in
 * parallel transactions; the invariants are then checked in SQL.
 */

const customers = (label: string, count: number): Promise<TestUser[]> =>
  Promise.all(
    Array.from({ length: count }, (_, n) => createCustomer(`${label}-${n + 1}`, `Client ${n + 1}`)),
  );

function request(
  fixture: SalonFixture,
  startAt: Date,
  extra: Partial<CreateBookingInput> = {},
): CreateBookingInput {
  return {
    salonId: fixture.salon.id,
    serviceIds: [nth(fixture.services, 0).id],
    startAt,
    ...extra,
  };
}

/** Events must form one chain: null → s1 → s2 …, ending at the booking's status. */
async function expectEventChain(bookingId: string): Promise<void> {
  const events = await eventsOf(bookingId);
  const state = await bookingState(bookingId);
  expect(events[0]?.from_status ?? null).toBeNull();
  for (let n = 1; n < events.length; n += 1) {
    expect(events[n]?.from_status, `event ${n} of ${bookingId}`).toBe(events[n - 1]?.to_status);
  }
  expect(events.at(-1)?.to_status).toBe(state.status);
}

describe("CON-01 two customers, same staff and slot, simultaneously", () => {
  it("CON-01 exactly one success and one SLOT_UNAVAILABLE per slot (5 slots raced at once)", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({ label: "con01", settings: { booking_mode: "automatic" } });
    const staff = nth(fixture.staff, 0);
    const people = await customers("con01", 10);
    const slots = ["10:00", "11:00", "12:00", "13:00", "14:00"].map((time) => at(day, time));

    const results = await Promise.all(
      people.map((person, n) =>
        createBooking(
          person.client,
          request(fixture, nth(slots, Math.floor(n / 2)), { staffId: staff.id }),
        ),
      ),
    );
    for (const [index, start] of slots.entries()) {
      const pair = [nth(results, 2 * index), nth(results, 2 * index + 1)];
      expect(tally(pair.map(outcome)), iso(start)).toEqual({ ok: 1, SLOT_UNAVAILABLE: 1 });
      for (const result of pair) if (result.error) expectRpcError(result, "SLOT_UNAVAILABLE");
      const active = await activeBookings([staff.id], start, addMinutes(start, 30));
      expect(active.map((row) => row.id)).toEqual(
        pair.filter((result) => result.data).map((result) => result.data?.id),
      );
    }
    expect(await overlappingActivePairs([staff.id])).toBe(0);
  });
});

describe("CON-02 ten customers, same staff and slot", () => {
  it("CON-02 exactly one success; nine SLOT_UNAVAILABLE", async () => {
    const start = at(localDate(2), "10:00");
    const fixture = await setupSalon({ label: "con02", settings: { booking_mode: "automatic" } });
    const staff = nth(fixture.staff, 0);
    const people = await customers("con02", 10);

    const results = await Promise.all(
      people.map((person) =>
        createBooking(person.client, request(fixture, start, { staffId: staff.id })),
      ),
    );
    expect(tally(results.map(outcome))).toEqual({ ok: 1, SLOT_UNAVAILABLE: 9 });
    for (const result of results) if (result.error) expectRpcError(result, "SLOT_UNAVAILABLE");
    const active = await activeBookings([staff.id], start, addMinutes(start, 30));
    expect(active).toHaveLength(1);
    expect(await overlappingActivePairs([staff.id])).toBe(0);
  });

  it("CON-02 a walk-in entered by the salon races nine customers: exactly one success across both RPCs", async () => {
    const start = at(localDate(2), "11:00");
    const fixture = await setupSalon({
      label: "con02-walkin",
      settings: { booking_mode: "automatic" },
    });
    const staff = nth(fixture.staff, 0);
    const people = await customers("con02-walkin", 9);

    const results = await Promise.all([
      createSalonBooking(fixture.owner.client, {
        salonId: fixture.salon.id,
        serviceIds: [nth(fixture.services, 0).id],
        startAt: start,
        staffId: staff.id,
        clientName: "Client au comptoir",
      }),
      ...people.map((person) =>
        createBooking(person.client, request(fixture, start, { staffId: staff.id })),
      ),
    ]);
    expect(tally(results.map(outcome))).toEqual({ ok: 1, SLOT_UNAVAILABLE: 9 });
    for (const result of results) if (result.error) expectRpcError(result, "SLOT_UNAVAILABLE");
    const active = await activeBookings([staff.id], start, addMinutes(start, 30));
    expect(active).toHaveLength(1);
    expect(await overlappingActivePairs([staff.id])).toBe(0);
  });
});

describe("CON-03 ten customers, 'any staff', three eligible staff", () => {
  it("CON-03 exactly three successes on three different staff members; no overlap", async () => {
    const start = at(localDate(2), "10:00");
    const fixture = await setupSalon({
      label: "con03",
      staff: [{ name: "Un" }, { name: "Deux" }, { name: "Trois" }, { name: "Autre service" }],
      services: [{ name: "Coupe" }, { name: "Ongles" }],
      assignments: [
        [0, 0],
        [1, 0],
        [2, 0],
        [3, 1],
      ],
      settings: { booking_mode: "automatic" },
    });
    const eligible = fixture.staff.slice(0, 3).map((member) => member.id);
    const people = await customers("con03", 10);

    const results = await Promise.all(
      people.map((person) => createBooking(person.client, request(fixture, start))),
    );
    expect(tally(results.map(outcome))).toEqual({ ok: 3, SLOT_UNAVAILABLE: 7 });
    for (const result of results) if (result.error) expectRpcError(result, "SLOT_UNAVAILABLE");
    const winners = results.flatMap((result) => (result.data ? [result.data.staff_id] : []));
    expect([...winners].sort()).toEqual([...eligible].sort());

    const allStaff = fixture.staff.map((member) => member.id);
    const active = await activeBookings(allStaff, start, addMinutes(start, 30));
    expect(active.map((row) => row.staff_id).sort()).toEqual([...eligible].sort());
    expect(await overlappingActivePairs(allStaff)).toBe(0);
  });
});

describe("CON-04 the same request ×5 with the same idempotency key", () => {
  it("CON-04 one booking; every response returns the same id; one event and one set of notifications", async () => {
    const start = at(localDate(2), "10:00");
    const fixture = await setupSalon({
      label: "con04",
      staff: [{ name: "Assigné", account: true }],
      settings: { booking_mode: "automatic" },
    });
    const customer = await createCustomer("con04");
    const key = crypto.randomUUID();
    const same = request(fixture, start, { idempotencyKey: key, note: "Double clic" });

    const results = await Promise.all(
      Array.from({ length: 5 }, () => createBooking(customer.client, same)),
    );
    expect(tally(results.map(outcome))).toEqual({ ok: 5 });
    const ids = new Set(results.map((result) => result.data?.id));
    expect(ids.size).toBe(1);
    const bookingId = nth(results, 0).data?.id ?? "";

    const rows = await sql<{ n: number }>(
      `select count(*)::int as n from public.bookings where created_by = $1`,
      [customer.id],
    );
    expect(rows[0]?.n).toBe(1);
    expect(await eventsOf(bookingId)).toHaveLength(1);
    // booking_confirmed to the customer, the owner and the assigned staff member: once each.
    const notified = (await notificationsOf(bookingId)).map((row) => row.user_id);
    expect(notified).toHaveLength(new Set(notified).size);
    expect(notified).toHaveLength(3);

    // Five different requests racing on one key: one wins, the others are refused.
    const otherKey = crypto.randomUUID();
    const raced = await Promise.all(
      ["11:00", "12:00", "13:00", "14:00", "15:00"].map((time) =>
        createBooking(
          customer.client,
          request(fixture, at(localDate(2), time), { idempotencyKey: otherKey }),
        ),
      ),
    );
    expect(tally(raced.map(outcome))).toEqual({ ok: 1, IDEMPOTENCY_KEY_REUSED: 4 });
  });
});

/** Active (confirmed, or pending not expired) bookings of a customer, any salon. */
async function activeOfCustomer(customerId: string) {
  return sql<{ id: string; staff_id: string; start_at: Date }>(
    `select id::text as id, staff_id::text as staff_id, start_at
       from public.bookings
      where customer_id = $1
        and (status = 'confirmed' or (status = 'pending' and expires_at > now()))
      order by start_at`,
    [customerId],
  );
}

describe("CON-05 double submit without a key", () => {
  it("CON-05 the per-customer lock: one booking, the duplicate gets OVERLAPPING_BOOKING; the active limit stays exact", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({ label: "con05", settings: { booking_mode: "automatic" } });
    const staff = nth(fixture.staff, 0);
    const customer = await createCustomer("con05");

    const twice = await Promise.all(
      [1, 2].map(() =>
        createBooking(customer.client, request(fixture, at(day, "10:00"), { staffId: staff.id })),
      ),
    );
    expect(tally(twice.map(outcome))).toEqual({ ok: 1, OVERLAPPING_BOOKING: 1 });
    for (const result of twice) if (result.error) expectRpcError(result, "OVERLAPPING_BOOKING");
    expect(await activeOfCustomer(customer.id)).toHaveLength(1);

    // Five different slots at once: the limit of 3 active future bookings holds exactly.
    const other = await createCustomer("con05-burst");
    const burst = await Promise.all(
      ["11:00", "12:00", "13:00", "14:00", "15:00"].map((time) =>
        createBooking(other.client, request(fixture, at(day, time), { staffId: staff.id })),
      ),
    );
    expect(tally(burst.map(outcome))).toEqual({ ok: 3, TOO_MANY_PENDING: 2 });
    for (const result of burst) if (result.error) expectRpcError(result, "TOO_MANY_PENDING");

    const active = await sql<{ n: number }>(
      `select count(*)::int as n from public.bookings
        where customer_id = $1 and status in ('pending', 'confirmed') and start_at > now()`,
      [other.id],
    );
    expect(active[0]?.n).toBe(3);
    expect(await overlappingActivePairs([staff.id])).toBe(0);
  });

  it("CON-05 'any staff' double submit: exactly one booking, the other OVERLAPPING_BOOKING (never two overlapping bookings for one customer)", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "con05-any",
      staff: [{ name: "Un" }, { name: "Deux" }],
      settings: { booking_mode: "automatic" },
    });
    const customer = await createCustomer("con05-any");
    // Two rounds (a third would meet TOO_MANY_PENDING first: 3 active bookings at this salon).
    for (const time of ["10:00", "12:00"]) {
      const twice = await Promise.all(
        [1, 2].map(() => createBooking(customer.client, request(fixture, at(day, time)))),
      );
      expect(tally(twice.map(outcome)), time).toEqual({ ok: 1, OVERLAPPING_BOOKING: 1 });
      for (const result of twice) if (result.error) expectRpcError(result, "OVERLAPPING_BOOKING");
    }
    const mine = await activeOfCustomer(customer.id);
    expect(mine.map((row) => row.start_at.toISOString())).toEqual(
      ["10:00", "12:00"].map((time) => at(day, time).toISOString()),
    );
    expect(await overlappingActivePairs(fixture.staff.map((member) => member.id))).toBe(0);
  });
});

describe("CON-06 retry after a client timeout (same key)", () => {
  it("CON-06 a retry returns the original booking whether the first response was lost or aborted in flight", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({ label: "con06", settings: { booking_mode: "automatic" } });
    const customer = await createCustomer("con06");

    // a) The first call completed but its response never reached the client.
    const lostKey = crypto.randomUUID();
    const lostRequest = request(fixture, at(day, "10:00"), { idempotencyKey: lostKey });
    await createBooking(customer.client, lostRequest); // response ignored on purpose
    const retry = await createBooking(customer.client, lostRequest);
    expect(retry.error).toBeNull();
    const original = await sql<{ id: string }>(
      `select id::text as id from public.bookings where created_by = $1 and idempotency_key = $2`,
      [customer.id, lostKey],
    );
    expect(original).toHaveLength(1);
    expect(retry.data?.id).toBe(original[0]?.id);
    expect(await eventsOf(retry.data?.id ?? "")).toHaveLength(1);

    // b) The first call is aborted while in flight; the retry races whatever the server is doing.
    const abortKey = crypto.randomUUID();
    const abortRequest = request(fixture, at(day, "11:00"), { idempotencyKey: abortKey });
    const controller = new AbortController();
    const inFlight = createBooking(customer.client, abortRequest).abortSignal(controller.signal);
    const first = Promise.resolve(inFlight).catch(() => undefined);
    setTimeout(() => controller.abort(), 5);
    const second = await createBooking(customer.client, abortRequest);
    await first;
    expect(second.error).toBeNull();
    const third = await createBooking(customer.client, abortRequest);
    expect(third.data?.id).toBe(second.data?.id);
    const stored = await sql<{ id: string }>(
      `select id::text as id from public.bookings where created_by = $1 and idempotency_key = $2`,
      [customer.id, abortKey],
    );
    expect(stored.map((row) => row.id)).toEqual([second.data?.id]);

    // A "retry" that changed the request is not a retry.
    expectRpcError(
      await createBooking(customer.client, { ...abortRequest, startAt: at(day, "12:00") }),
      "IDEMPOTENCY_KEY_REUSED",
      "changed retry",
    );
  });
});

describe("CON-07 two managers approve the same pending booking", () => {
  it("CON-07 concurrent approvals: one confirmed event, the other calls idempotent; approve vs reject: one wins", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "con07",
      staff: [{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }],
      managers: 2,
      settings: { booking_mode: "manual" },
    });
    const [m1, m2] = [nth(fixture.managers, 0), nth(fixture.managers, 1)];
    const customer = await createCustomer("con07");
    const pending = await bookOk(
      customer.client,
      request(fixture, at(day, "10:00"), { staffId: nth(fixture.staff, 0).id }),
    );

    const approvals = await Promise.all(
      [fixture.owner, m1, m2].map((user) => transition(user.client, pending.id, "confirmed")),
    );
    expect(tally(approvals.map(outcome))).toEqual({ ok: 3 });
    for (const result of approvals) expect(result.data?.status).toBe("confirmed");
    const confirmations = (await eventsOf(pending.id)).filter((e) => e.to_status === "confirmed");
    expect(confirmations).toHaveLength(1);
    const notified = (await notificationsOf(pending.id)).filter(
      (row) => row.type === "booking_confirmed",
    );
    expect(notified.map((row) => row.user_id)).toEqual([customer.id]);
    await expectEventChain(pending.id);

    // Approve and reject at the same moment, three times: exactly one status change each time.
    for (const [index, member] of fixture.staff.slice(1).entries()) {
      const someone = await createCustomer(`con07-race-${index}`);
      const booking = await bookOk(
        someone.client,
        request(fixture, at(day, "12:00"), { staffId: member.id }),
      );
      const race = await Promise.all([
        transition(m1.client, booking.id, "confirmed"),
        transition(m2.client, booking.id, "rejected", "Complet"),
      ]);
      expect(tally(race.map(outcome)), `round ${index}`).toEqual({ ok: 1, INVALID_TRANSITION: 1 });
      for (const result of race) if (result.error) expectRpcError(result, "INVALID_TRANSITION");
      expect(await eventsOf(booking.id)).toHaveLength(2);
      await expectEventChain(booking.id);
    }
  });
});

describe("CON-08 cancellation racing a new booking for the same slot", () => {
  it("CON-08 serialised: the cancellation always succeeds and at most one booking is active", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({ label: "con08", settings: { booking_mode: "automatic" } });
    const staff = nth(fixture.staff, 0);
    const holders = await customers("con08-holder", 5);
    const newcomers = await customers("con08-new", 5);
    const slots = ["10:00", "11:00", "12:00", "13:00", "14:00"].map((time) => at(day, time));
    const held: BookingRow[] = [];
    for (const [n, start] of slots.entries()) {
      held.push(
        await bookOk(nth(holders, n).client, request(fixture, start, { staffId: staff.id })),
      );
    }

    const race = await Promise.all(
      slots.flatMap((start, n) => [
        transition(nth(holders, n).client, nth(held, n).id, "cancelled"),
        createBooking(nth(newcomers, n).client, request(fixture, start, { staffId: staff.id })),
      ]),
    );
    for (const [n, start] of slots.entries()) {
      const cancel = nth(race, 2 * n);
      const booking = nth(race, 2 * n + 1);
      expect(cancel.error, `cancel ${n}`).toBeNull();
      expect(["ok", "SLOT_UNAVAILABLE"], `booking ${n}`).toContain(outcome(booking));
      const active = await activeBookings([staff.id], start, addMinutes(start, 30));
      expect(active.length, iso(start)).toBeLessThanOrEqual(1);
      if (booking.error) {
        expect(active).toEqual([]);
        // The slot was released: a retry now succeeds.
        await bookOk(nth(newcomers, n).client, request(fixture, start, { staffId: staff.id }));
      } else {
        expect(active.map((row) => row.id)).toEqual([booking.data?.id]);
      }
    }
    expect(await overlappingActivePairs([staff.id])).toBe(0);
  });
});

describe("CON-09 pending expiry racing a new booking", () => {
  it("CON-09 a new booking succeeds only once the pending request is expired; the expiry happens exactly once", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "con09",
      staff: [{ name: "A" }],
      settings: { booking_mode: "manual" },
    });
    const staff = nth(fixture.staff, 0);
    const scheduler = await dedicatedConnection();
    try {
      for (const [round, time] of ["10:00", "12:00", "14:00"].entries()) {
        const start = at(day, time);
        const [holder, b, c] = await customers(`con09-${round}`, 3);
        if (!holder || !b || !c) throw new Error("customers");
        const pending = await bookOk(holder.client, request(fixture, start, { staffId: staff.id }));
        expectRpcError(
          await createBooking(b.client, request(fixture, start, { staffId: staff.id })),
          "SLOT_UNAVAILABLE",
          `round ${round}: still held`,
        );

        await makePendingOverdue(pending.id);
        const [, first, second] = await Promise.all([
          scheduler.query("select private.expire_due_bookings()"),
          createBooking(b.client, request(fixture, start, { staffId: staff.id })),
          createBooking(c.client, request(fixture, start, { staffId: staff.id })),
        ]);
        expect(tally([first, second].map(outcome)), `round ${round}`).toEqual({
          ok: 1,
          SLOT_UNAVAILABLE: 1,
        });
        expect((await bookingState(pending.id)).status).toBe("expired");
        const expiries = (await eventsOf(pending.id)).filter((e) => e.to_status === "expired");
        expect(expiries, `round ${round}: one expiry event`).toHaveLength(1);
        const expiredNotices = (await notificationsOf(pending.id)).filter(
          (row) => row.type === "booking_expired",
        );
        const recipients = expiredNotices.map((row) => row.user_id);
        expect(recipients).toHaveLength(new Set(recipients).size);
        expect(recipients).toContain(holder.id);
        const active = await activeBookings([staff.id], start, addMinutes(start, 30));
        expect(active).toHaveLength(1);
      }
    } finally {
      await scheduler.end();
    }
    expect(await overlappingActivePairs([staff.id])).toBe(0);
  });

  it("CON-09 an approval racing the expiry never confirms an overdue request", async () => {
    const fixture = await setupSalon({
      label: "con09-approve",
      settings: { booking_mode: "manual" },
    });
    const customer = await createCustomer("con09-approve");
    const pending = await bookOk(customer.client, request(fixture, at(localDate(2), "10:00")));
    await makePendingOverdue(pending.id);
    const scheduler = await dedicatedConnection();
    try {
      const [approval] = await Promise.all([
        transition(fixture.owner.client, pending.id, "confirmed"),
        scheduler.query("select private.expire_due_bookings()"),
      ]);
      expect(["BOOKING_EXPIRED", "INVALID_TRANSITION"]).toContain(outcome(approval));
      expect(["pending", "expired"]).toContain((await bookingState(pending.id)).status);
      // Whatever the order, a later scheduler run leaves it expired exactly once.
      await scheduler.query("select private.expire_due_bookings()");
    } finally {
      await scheduler.end();
    }
    expect((await bookingState(pending.id)).status).toBe("expired");
    const statuses = (await eventsOf(pending.id)).map((event) => event.to_status);
    expect(statuses).toEqual(["pending", "expired"]);
  });

  it("CON-09 an approval racing a new booking on an overdue request: the new booking wins, the request ends expired", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "con09-approve-vs-book",
      settings: { booking_mode: "manual" },
    });
    const staff = nth(fixture.staff, 0);
    for (const [round, time] of ["10:00", "12:00", "14:00"].entries()) {
      const start = at(day, time);
      const [holder, newcomer] = await customers(`con09-avb-${round}`, 2);
      if (!holder || !newcomer) throw new Error("customers");
      const pending = await bookOk(holder.client, request(fixture, start, { staffId: staff.id }));
      await makePendingOverdue(pending.id);

      const [approval, booking] = await Promise.all([
        transition(fixture.owner.client, pending.id, "confirmed"),
        createBooking(newcomer.client, request(fixture, start, { staffId: staff.id })),
      ]);
      expect(["BOOKING_EXPIRED", "INVALID_TRANSITION"], `round ${round}`).toContain(
        outcome(approval),
      );
      expect(booking.error, `round ${round}: new booking`).toBeNull();
      expect((await bookingState(pending.id)).status).toBe("expired");
      expect((await eventsOf(pending.id)).map((event) => event.to_status)).toEqual([
        "pending",
        "expired",
      ]);
      const active = await activeBookings([staff.id], start, addMinutes(start, 30));
      expect(active.map((row) => row.id)).toEqual([booking.data?.id]);
    }
    expect(await overlappingActivePairs([staff.id])).toBe(0);
  });
});

describe("CON-10 partial overlaps and exact boundaries under concurrency", () => {
  it("CON-10 overlapping starts race: winners never overlap, every loser overlaps a winner, back-to-back is allowed", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "con10",
      staff: [{ name: "Sans tampon" }, { name: "Avec tampon" }, { name: "Bord à bord" }],
      services: [
        { name: "Trente", durationMinutes: 30 },
        { name: "Trente + tampon", durationMinutes: 30, bufferMinutes: 15 },
      ],
      assignments: [
        [0, 0],
        [1, 1],
        [2, 0],
      ],
      settings: { booking_mode: "automatic", slot_interval_minutes: 15 },
    });
    const [plain, buffered, edge] = [
      nth(fixture.staff, 0),
      nth(fixture.staff, 1),
      nth(fixture.staff, 2),
    ];
    const [thirty, withBuffer] = [nth(fixture.services, 0), nth(fixture.services, 1)];

    const plainStarts = [
      "10:00",
      "10:15",
      "10:30",
      "10:45",
      "11:00",
      "11:15",
      "11:30",
      "11:45",
      "12:00",
    ];
    const bufferedStarts = ["10:00", "10:30", "10:45", "11:30"];
    const edgeStarts = ["10:00", "10:30", "11:00"];
    const people = await customers(
      "con10",
      plainStarts.length + bufferedStarts.length + edgeStarts.length,
    );
    const jobs = [
      ...plainStarts.map((time) => ({ staff: plain.id, service: thirty.id, time, blocked: 30 })),
      ...bufferedStarts.map((time) => ({
        staff: buffered.id,
        service: withBuffer.id,
        time,
        blocked: 45,
      })),
      ...edgeStarts.map((time) => ({ staff: edge.id, service: thirty.id, time, blocked: 30 })),
    ];

    const results = await Promise.all(
      jobs.map((job, n) =>
        createBooking(nth(people, n).client, {
          salonId: fixture.salon.id,
          serviceIds: [job.service],
          startAt: at(day, job.time),
          staffId: job.staff,
        }),
      ),
    );
    for (const result of results) if (result.error) expectRpcError(result, "SLOT_UNAVAILABLE");

    const range = (job: (typeof jobs)[number]) => {
      const start = at(day, job.time).getTime();
      return [start, start + job.blocked * 60_000] as const;
    };
    const overlaps = (a: (typeof jobs)[number], b: (typeof jobs)[number]) => {
      const [aStart, aEnd] = range(a);
      const [bStart, bEnd] = range(b);
      return a.staff === b.staff && aStart < bEnd && bStart < aEnd;
    };
    const winners = jobs.filter((_, n) => !nth(results, n).error);
    const losers = jobs.filter((_, n) => nth(results, n).error);
    for (const [i, a] of winners.entries()) {
      for (const b of winners.slice(i + 1)) {
        expect(overlaps(a, b), `${a.time} vs ${b.time}`).toBe(false);
      }
    }
    for (const loser of losers) {
      expect(
        winners.some((winner) => overlaps(winner, loser)),
        `${loser.time} lost without a conflicting winner`,
      ).toBe(true);
    }
    // Back-to-back (half-open ranges): 10:00–10:30, 10:30–11:00, 11:00–11:30 all succeed.
    expect(winners.filter((job) => job.staff === edge.id).map((job) => job.time)).toEqual(
      edgeStarts,
    );
    expect(await overlappingActivePairs(fixture.staff.map((member) => member.id))).toBe(0);

    const rows = await sql<{ start_local: string; blocked_minutes: number }>(
      `select to_char(start_at at time zone 'Africa/Casablanca', 'HH24:MI') as start_local,
              (extract(epoch from blocked_until - start_at) / 60)::int as blocked_minutes
         from public.bookings
        where staff_id = $1 and status in ('pending', 'confirmed')
        order by start_at`,
      [buffered.id],
    );
    for (const row of rows) expect(row.blocked_minutes).toBe(45);
    expect(rows.map((row) => row.start_local)).toEqual(
      winners.filter((job) => job.staff === buffered.id).map((job) => job.time),
    );
  });

  it("CON-10 no two active bookings of one staff member overlap anywhere in the database", async () => {
    expect(await overlappingActivePairs()).toBe(0);
    const unsafe = await sql<{ n: number }>(
      `select count(*)::int as n from public.bookings
        where not (start_at < end_at and end_at <= blocked_until)`,
    );
    expect(unsafe[0]?.n).toBe(0);
    // Every booking's status equals its last event (no lost update under concurrency).
    expect(await statusEventMismatches()).toBe(0);
  });
});

/** Bookings whose status disagrees with their last event (a lost update would show here). */
async function statusEventMismatches(): Promise<number> {
  const rows = await sql<{ n: number }>(
    `select count(*)::int as n
       from public.bookings b
       join lateral (
         select e.to_status from public.booking_events e
          where e.booking_id = b.id order by e.id desc limit 1
       ) last on true
      where last.to_status <> b.status`,
  );
  return rows[0]?.n ?? -1;
}
