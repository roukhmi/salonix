import { describe, expect, it } from "vitest";
import { bookOk, salonBookOk, transition, transitionOk } from "./helpers/booking";
import { backdateBookingCreation, makePendingOverdue, moveBooking, sql } from "./helpers/db";
import { createCustomer, loginOf, nth, publish, setupSalon } from "./helpers/salon";
import {
  accessToken,
  anonClient,
  errorCode,
  rest,
  type SalonRow,
  type TestUser,
} from "./helpers/supabase";
import { SALON_TZ, addMinutes, at, localDate, sleep, wallClock } from "./helpers/time";
import { bookingState, notificationsOf, type NotificationRow } from "./helpers/verify";

/**
 * INT-19: the engine writes one `notifications` row per recipient and one `notification_deliveries`
 * row (channel `email`) per e-mail recipient, in the same transaction as the state change
 * (phase-2-contracts.md §5, booking-engine.md §6). Payloads carry only what the recipient may see.
 */

type Audience = "customer" | "salon";

interface Recipient {
  user: TestUser;
  audience: Audience;
}

interface BookingContext {
  bookingId: string;
  salon: SalonRow;
  start: Date;
  end: Date;
  services: string[];
  clientName: string;
  /** The salon's IANA zone (default Africa/Casablanca). */
  timeZone?: string;
}

interface ExpectedEvent {
  type: string;
  status: string;
  recipients: Recipient[];
  /** E-mail outbox row per recipient (in-app only events: false). */
  email: boolean;
  /** Recipients whose e-mail preference for this event is disabled: no outbox row. */
  noEmailFor?: string[];
  /** `undefined`: not a cancel/reject event; `null`: cancel/reject without a reason. */
  reason?: string | null;
  reminder?: "24h" | "2h";
}

const BASE_KEYS = [
  "audience",
  "booking_id",
  "end_at",
  "salon_name",
  "salon_slug",
  "services",
  "start_at",
  "start_local",
  "status",
  "timezone",
];

function checkPayload(
  payload: Record<string, unknown>,
  ctx: BookingContext,
  expected: ExpectedEvent,
  audience: Audience,
  label: string,
): void {
  const required = [...BASE_KEYS];
  if (audience === "salon") required.push("client_name");
  if (expected.reminder) required.push("reminder");
  if (typeof expected.reason === "string") required.push("reason");
  const optional = expected.reason === null ? ["reason"] : [];
  expect(
    Object.keys(payload)
      .filter((key) => !optional.includes(key))
      .sort(),
    `${label}: payload keys`,
  ).toEqual(required.sort());
  if (expected.reason === null && "reason" in payload) {
    expect(payload.reason, `${label}: reason`).toBeNull();
  }

  expect(payload, label).toMatchObject({
    audience,
    booking_id: ctx.bookingId,
    status: expected.status,
    salon_name: ctx.salon.name,
    salon_slug: ctx.salon.slug,
    timezone: ctx.timeZone ?? SALON_TZ,
    // Salon wall-clock start from the tz database (Casablanca is UTC+0 since 2026-09-20).
    start_local: wallClock(ctx.start, ctx.timeZone ?? SALON_TZ),
    ...(audience === "salon" ? { client_name: ctx.clientName } : {}),
    ...(typeof expected.reason === "string" ? { reason: expected.reason } : {}),
    ...(expected.reminder ? { reminder: expected.reminder } : {}),
  });
  expect([...(payload.services as string[])].sort(), `${label}: services`).toEqual(
    [...ctx.services].sort(),
  );
  for (const [key, instant] of [
    ["start_at", ctx.start],
    ["end_at", ctx.end],
  ] as const) {
    const value = String(payload[key]);
    expect(Date.parse(value), `${label}: ${key} instant`).toBe(instant.getTime());
    expect(value, `${label}: ${key} is UTC`).toMatch(/(Z|[+-]00(:?00)?)$/);
  }
}

function checkDeliveries(row: NotificationRow, withEmail: boolean, label: string): void {
  if (!withEmail) {
    expect(row.deliveries, `${label}: no outbox row`).toEqual([]);
    return;
  }
  expect(row.deliveries, `${label}: one e-mail outbox row`).toHaveLength(1);
  const [delivery] = row.deliveries;
  expect(delivery, label).toMatchObject({ channel: "email", status: "pending", attempts: 0 });
  // Due now (claimable): next_attempt_at is set and not in the future.
  const due = new Date(delivery?.next_attempt_at ?? "invalid").getTime();
  expect(Number.isNaN(due), `${label}: next_attempt_at`).toBe(false);
  expect(due, `${label}: due`).toBeLessThanOrEqual(Date.now() + 5_000);
}

async function expectEvent(ctx: BookingContext, expected: ExpectedEvent): Promise<void> {
  const rows = (await notificationsOf(ctx.bookingId)).filter(
    (row) =>
      row.type === expected.type &&
      (expected.reminder === undefined || row.payload.reminder === expected.reminder),
  );
  const label = expected.reminder ? `${expected.type} ${expected.reminder}` : expected.type;
  expect(rows.map((row) => row.user_id).sort(), `${label}: recipients`).toEqual(
    expected.recipients.map((recipient) => recipient.user.id).sort(),
  );
  for (const row of rows) {
    const recipient = expected.recipients.find((candidate) => candidate.user.id === row.user_id);
    if (!recipient) continue;
    const who = `${label} → ${recipient.audience} ${recipient.user.email}`;
    checkPayload(row.payload, ctx, expected, recipient.audience, who);
    checkDeliveries(row, expected.email && !expected.noEmailFor?.includes(row.user_id), who);
  }
}

const typesOf = async (bookingId: string) =>
  (await notificationsOf(bookingId)).map((row) => row.type).sort();

async function waitForStatus(bookingId: string, status: string, timeoutMs = 10_000) {
  const deadline = Date.now() + timeoutMs;
  while ((await bookingState(bookingId)).status !== status && Date.now() < deadline) {
    await sleep(250);
  }
  expect((await bookingState(bookingId)).status).toBe(status);
}

/** The next whole minute at or after `minutesFromNow`. */
const wholeMinute = (minutesFromNow: number) =>
  new Date(Math.ceil((Date.now() + minutesFromNow * 60_000) / 60_000) * 60_000);

describe("INT-19 notification rows + outbox rows per event", () => {
  it("INT-19 manual salon: requested → approved → cancelled by the customer; rejected; expired (in-app only)", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int19-manual",
      staff: [
        { name: "Assignée", account: true },
        { name: "Collègue", account: true },
      ],
      services: [
        { name: "Coupe femme", durationMinutes: 45 },
        { name: "Brushing", durationMinutes: 30 },
      ],
      managers: 1,
      settings: { booking_mode: "manual" },
    });
    const [assigned, colleague] = [nth(fixture.staff, 0), nth(fixture.staff, 1)];
    const manager = nth(fixture.managers, 0);
    const salonSide: Recipient[] = [fixture.owner, manager, loginOf(assigned)].map((user) => ({
      user,
      audience: "salon",
    }));
    const serviceIds = fixture.services.map((service) => service.id);
    const book = async (label: string, name: string, time: string) => {
      const customer = await createCustomer(`int19-${label}`, name);
      const start = at(day, time);
      const booking = await bookOk(customer.client, {
        salonId: fixture.salon.id,
        serviceIds,
        startAt: start,
        staffId: assigned.id,
      });
      const ctx: BookingContext = {
        bookingId: booking.id,
        salon: fixture.salon,
        start,
        end: addMinutes(start, 75),
        services: ["Coupe femme", "Brushing"],
        clientName: name,
      };
      return { customer, booking, ctx, me: [{ user: customer, audience: "customer" as const }] };
    };

    // 1. Requested → customer and salon (owner, manager, the assigned staff member), e-mail.
    const first = await book("requested", "Yasmine Client", "10:00");
    await expectEvent(first.ctx, {
      type: "booking_requested",
      status: "pending",
      recipients: [...first.me, ...salonSide],
      email: true,
    });
    const everyone = (await notificationsOf(first.booking.id)).map((row) => row.user_id);
    expect(everyone).not.toContain(loginOf(colleague).id);

    // 2. Approved → only the customer. A repeated approval writes nothing.
    await transitionOk(fixture.owner.client, first.booking.id, "confirmed");
    expect((await transition(manager.client, first.booking.id, "confirmed")).error).toBeNull();
    await expectEvent(first.ctx, {
      type: "booking_confirmed",
      status: "confirmed",
      recipients: first.me,
      email: true,
    });

    // 3. Cancelled by the customer → only the salon.
    await transitionOk(first.customer.client, first.booking.id, "cancelled");
    await expectEvent(first.ctx, {
      type: "booking_cancelled",
      status: "cancelled",
      recipients: salonSide,
      email: true,
      reason: null,
    });
    expect(await typesOf(first.booking.id)).toHaveLength(4 + 1 + 3);

    // 4. Rejected with a reason → only the customer.
    const second = await book("rejected", "Imane Client", "12:00");
    await transitionOk(fixture.owner.client, second.booking.id, "rejected", "Complet ce jour-là");
    await expectEvent(second.ctx, {
      type: "booking_rejected",
      status: "rejected",
      recipients: second.me,
      email: true,
      reason: "Complet ce jour-là",
    });

    // 5. Expired (the scheduler's function, as pg_cron runs it) → customer and salon, in-app only.
    const third = await book("expired", "Salma Client", "15:00");
    await makePendingOverdue(third.booking.id);
    await sql(`select private.expire_due_bookings()`);
    await waitForStatus(third.booking.id, "expired");
    await expectEvent(third.ctx, {
      type: "booking_expired",
      status: "expired",
      recipients: [...third.me, ...salonSide],
      email: false,
    });
  });

  it("INT-19 automatic salon: confirmed → customer and salon; salon cancellation → customer; completed in-app only; no-show silent", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int19-auto",
      staff: [{ name: "Assigné", account: true }],
      services: [{ name: "Coupe homme", durationMinutes: 30 }],
      managers: 1,
      settings: { booking_mode: "automatic" },
    });
    const assigned = nth(fixture.staff, 0);
    const manager = nth(fixture.managers, 0);
    const salonSide: Recipient[] = [fixture.owner, manager, loginOf(assigned)].map((user) => ({
      user,
      audience: "salon",
    }));
    const book = async (label: string, name: string, time: string) => {
      const customer = await createCustomer(`int19-auto-${label}`, name);
      const start = at(day, time);
      const booking = await bookOk(customer.client, {
        salonId: fixture.salon.id,
        serviceIds: [nth(fixture.services, 0).id],
        startAt: start,
        staffId: assigned.id,
      });
      const ctx: BookingContext = {
        bookingId: booking.id,
        salon: fixture.salon,
        start,
        end: addMinutes(start, 30),
        services: ["Coupe homme"],
        clientName: name,
      };
      return { customer, booking, ctx, me: [{ user: customer, audience: "customer" as const }] };
    };

    const confirmed = await book("confirmed", "Omar Client", "10:00");
    expect(await typesOf(confirmed.booking.id)).not.toContain("booking_requested");
    await expectEvent(confirmed.ctx, {
      type: "booking_confirmed",
      status: "confirmed",
      recipients: [...confirmed.me, ...salonSide],
      email: true,
    });
    await transitionOk(fixture.owner.client, confirmed.booking.id, "cancelled", "Coiffeur malade");
    await expectEvent(confirmed.ctx, {
      type: "booking_cancelled",
      status: "cancelled",
      recipients: confirmed.me,
      email: true,
      reason: "Coiffeur malade",
    });

    // Completed → the customer only, in-app (invite to review).
    const visit = await book("completed", "Hamza Client", "11:00");
    const past = at(localDate(-1), "11:00");
    await moveBooking(visit.booking.id, past); // trusted setup: the appointment took place
    await transitionOk(loginOf(assigned).client, visit.booking.id, "completed");
    await expectEvent(
      { ...visit.ctx, start: past, end: addMinutes(past, 30) },
      { type: "booking_completed", status: "completed", recipients: visit.me, email: false },
    );

    // No-show: no notification event exists for it.
    const missed = await book("no-show", "Absent Client", "12:00");
    const beforeNoShow = await typesOf(missed.booking.id);
    await moveBooking(missed.booking.id, at(localDate(-1), "12:00"));
    await transitionOk(fixture.owner.client, missed.booking.id, "no_show");
    expect(await typesOf(missed.booking.id)).toEqual(beforeNoShow);

    // A booking entered by the salon notifies nobody (contract §9.5), customer or salon.
    const walkIn = await salonBookOk(fixture.owner.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(day, "15:00"),
      staffId: assigned.id,
      clientName: "Client au comptoir",
    });
    expect(await notificationsOf(walkIn.id)).toEqual([]);
  });

  it("INT-19 reminders: 2 h before and 24 h before (only for bookings made earlier), once per kind, confirmed bookings only", async () => {
    const day = localDate(3);
    const fixture = await setupSalon({
      label: "int19-reminders",
      staff: [{ name: "Un" }, { name: "Deux" }],
      services: [
        { name: "Coupe", durationMinutes: 30 },
        { name: "Sur demande", bookingModeOverride: "manual" },
      ],
      settings: { booking_mode: "automatic" },
    });
    const [one, two] = [nth(fixture.staff, 0), nth(fixture.staff, 1)];
    const book = async (label: string, time: string, serviceIndex: number, staffId: string) => {
      const customer = await createCustomer(`int19-rem-${label}`, `Client ${label}`);
      const booking = await bookOk(customer.client, {
        salonId: fixture.salon.id,
        serviceIds: [nth(fixture.services, serviceIndex).id],
        startAt: at(day, time),
        staffId,
      });
      return { customer, booking };
    };

    // Trusted setup: move the appointments close to now (no API creates them there).
    const soon = await book("2h", "10:00", 0, one.id);
    const soonStart = wholeMinute(90);
    await moveBooking(soon.booking.id, soonStart);

    const tomorrow = await book("24h", "11:00", 0, one.id);
    const tomorrowStart = wholeMinute(20 * 60);
    await moveBooking(tomorrow.booking.id, tomorrowStart);
    await backdateBookingCreation(tomorrow.booking.id, addMinutes(new Date(), -2 * 24 * 60));

    const lastMinute = await book("recent", "12:00", 0, one.id);
    await moveBooking(lastMinute.booking.id, wholeMinute(21 * 60)); // created < 24 h before start

    const pending = await book("pending", "13:00", 1, two.id);
    expect(pending.booking.status).toBe("pending");
    await moveBooking(pending.booking.id, wholeMinute(60));

    // What the salonix-booking-reminders job runs; a second run changes nothing.
    await sql(`select private.enqueue_due_reminders()`);
    await sql(`select private.enqueue_due_reminders()`);

    const ctx = (bookingId: string, start: Date, clientName: string): BookingContext => ({
      bookingId,
      salon: fixture.salon,
      start,
      end: addMinutes(start, 30),
      services: ["Coupe"],
      clientName,
    });
    const reminders = async (bookingId: string) =>
      (await notificationsOf(bookingId)).filter((row) => row.type === "booking_reminder");

    await expectEvent(ctx(soon.booking.id, soonStart, "Client 2h"), {
      type: "booking_reminder",
      status: "confirmed",
      recipients: [{ user: soon.customer, audience: "customer" }],
      email: true,
      reminder: "2h",
    });
    expect(await reminders(soon.booking.id)).toHaveLength(1);

    await expectEvent(ctx(tomorrow.booking.id, tomorrowStart, "Client 24h"), {
      type: "booking_reminder",
      status: "confirmed",
      recipients: [{ user: tomorrow.customer, audience: "customer" }],
      email: true,
      reminder: "24h",
    });
    expect(await reminders(tomorrow.booking.id)).toHaveLength(1);

    expect(await reminders(lastMinute.booking.id)).toEqual([]);
    expect(await reminders(pending.booking.id)).toEqual([]);
  });

  it("INT-19 a disabled e-mail preference keeps the in-app row but writes no outbox row", async () => {
    const fixture = await setupSalon({
      label: "int19-prefs",
      staff: [{ name: "Assigné", account: true }],
      settings: { booking_mode: "automatic" },
    });
    const assigned = nth(fixture.staff, 0);
    const customer = await createCustomer("int19-prefs", "Discrète Client");
    const pref = await customer.client.from("notification_preferences").insert({
      user_id: customer.id,
      channel: "email",
      event_type: "booking_confirmed",
      enabled: false,
    });
    expect(pref.error).toBeNull();
    // Nobody sets preferences for someone else.
    const forOwner = await customer.client.from("notification_preferences").insert({
      user_id: fixture.owner.id,
      channel: "email",
      event_type: "booking_confirmed",
      enabled: false,
    });
    expect(forOwner.error?.code).toBe("42501");

    const start = at(localDate(2), "10:00");
    const booking = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: start,
      staffId: assigned.id,
    });
    await expectEvent(
      {
        bookingId: booking.id,
        salon: fixture.salon,
        start,
        end: addMinutes(start, 30),
        services: [nth(fixture.services, 0).name],
        clientName: "Discrète Client",
      },
      {
        type: "booking_confirmed",
        status: "confirmed",
        recipients: [
          { user: customer, audience: "customer" },
          { user: fixture.owner, audience: "salon" },
          { user: loginOf(assigned), audience: "salon" },
        ],
        email: true,
        noEmailFor: [customer.id],
      },
    );
  });

  it("INT-19 start_local is the salon wall clock from the tz database (UTC+05:30 salon); start_at stays UTC", async () => {
    const timeZone = "Asia/Kolkata";
    const fixture = await setupSalon({
      label: "int19-tz",
      staff: [{ name: "Assigné", account: true }],
      services: [{ name: "Coupe", durationMinutes: 60 }],
      settings: { booking_mode: "automatic", slot_interval_minutes: 30 },
      publish: false,
    });
    // Trusted setup: the time zone is not an owner-editable column. A non-zero offset makes the
    // wall-clock conversion observable (Casablanca and UTC currently coincide).
    await sql(`update public.salons set timezone = $2 where id = $1`, [fixture.salon.id, timeZone]);
    const salon = await publish(fixture.owner.client, fixture.salon.id);
    expect(salon.timezone).toBe(timeZone);
    const customer = await createCustomer("int19-tz", "Client Kolkata");
    const day = localDate(2, timeZone);
    const start = at(day, "17:30", timeZone);
    expect(start.getUTCHours() * 60 + start.getUTCMinutes()).toBe(12 * 60); // 17:30 IST = 12:00Z

    const booking = await bookOk(customer.client, {
      salonId: salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: start,
    });
    const mine = (await notificationsOf(booking.id)).find((row) => row.user_id === customer.id);
    expect(mine?.payload.start_local).toBe(`${day}T17:30`);
    await expectEvent(
      {
        bookingId: booking.id,
        salon,
        start,
        end: addMinutes(start, 60),
        services: ["Coupe"],
        clientName: "Client Kolkata",
        timeZone,
      },
      {
        type: "booking_confirmed",
        status: "confirmed",
        recipients: [
          { user: customer, audience: "customer" },
          { user: fixture.owner, audience: "salon" },
          { user: loginOf(nth(fixture.staff, 0)), audience: "salon" },
        ],
        email: true,
      },
    );
  });

  it("INT-19 recipients read and mark only their own notifications; the outbox is service-role only", async () => {
    const fixture = await setupSalon({
      label: "int19-rls",
      settings: { booking_mode: "automatic" },
    });
    const customer = await createCustomer("int19-rls");
    const booking = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(localDate(2), "10:00"),
    });
    const all = await notificationsOf(booking.id);
    const mine = all.filter((row) => row.user_id === customer.id);
    const ownerRow = all.find((row) => row.user_id === fixture.owner.id);
    expect(mine).toHaveLength(1);
    expect(ownerRow).toBeDefined();
    const myId = nth(mine, 0).id;

    const read = await customer.client
      .from("notifications")
      .select("id, type, booking_id, read_at");
    expect(read.error).toBeNull();
    expect(read.data).toEqual([
      { id: myId, type: "booking_confirmed", booking_id: booking.id, read_at: null },
    ]);
    const theirs = await customer.client
      .from("notifications")
      .select("id")
      .eq("id", ownerRow?.id ?? "");
    expect(theirs.data).toEqual([]);

    const markRead = await customer.client
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", myId)
      .select("read_at")
      .single();
    expect(markRead.error).toBeNull();
    expect(markRead.data?.read_at).not.toBeNull();
    const markTheirs = await customer.client
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("id", ownerRow?.id ?? "")
      .select("id");
    expect(markTheirs.data).toEqual([]);

    for (const patch of [
      { payload: { status: "cancelled" } },
      { user_id: fixture.owner.id },
      { type: "booking_cancelled" as const },
    ]) {
      const result = await customer.client.from("notifications").update(patch).eq("id", myId);
      expect(result.error?.code, JSON.stringify(patch)).toBe("42501");
    }
    const token = await accessToken(customer.client);
    const forged = await rest("notifications", {
      method: "POST",
      token,
      body: { user_id: customer.id, type: "booking_confirmed", payload: {} },
    });
    expect(errorCode(forged.body)).toBe("42501");
    const removed = await rest(`notifications?id=eq.${myId}`, { method: "DELETE", token });
    expect(errorCode(removed.body)).toBe("42501");

    for (const [who, auth] of [
      ["customer", token],
      ["anon", undefined],
    ] as const) {
      const outbox = await rest("notification_deliveries?select=id", { token: auth });
      expect(errorCode(outbox.body), who).toBe("42501");
    }
    const anonNotifications = await anonClient().from("notifications").select("id");
    expect(anonNotifications.error?.code).toBe("42501");
  });
});
