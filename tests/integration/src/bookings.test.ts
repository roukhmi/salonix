import { describe, expect, it } from "vitest";
import {
  bookOk,
  createBooking,
  createSalonBooking,
  expectRpcError,
  getSlots,
  iso,
  salonBookOk,
  slotsOk,
  startsFor,
  transition,
  transitionOk,
  type BookingRow,
  type CreateBookingInput,
  type ErrorCode,
  type SalonBookingInput,
} from "./helpers/booking";
import { makePendingOverdue, moveBooking, sql } from "./helpers/db";
import {
  ALL_DAY_HOURS,
  addService,
  assign,
  createCustomer,
  loginOf,
  nth,
  publish,
  setupSalon,
  type ServiceRow,
} from "./helpers/salon";
import { anonClient } from "./helpers/supabase";
import {
  addMinutes,
  at,
  hhmm,
  localDate,
  nextGridStart,
  soonStart,
  wallClock,
} from "./helpers/time";
import { bookingState, eventsOf, notificationsOf } from "./helpers/verify";

const minutes = (n: number) => n * 60_000;

describe("INT-10 booking creation, automatic mode → confirmed", () => {
  it("INT-10 a customer books an offered slot: confirmed booking, snapshots, creation event, CRM profile; the slot is gone", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int10",
      staff: [{ name: "Amine", account: true }, { name: "Badr" }],
      services: [
        { name: "Coupe homme", durationMinutes: 30, bufferMinutes: 10, priceMinor: 8_000 },
        { name: "Barbe", durationMinutes: 15, bufferMinutes: 5, priceMinor: 5_000 },
      ],
      settings: { booking_mode: "automatic" },
    });
    const [amine, badr] = [nth(fixture.staff, 0), nth(fixture.staff, 1)];
    const [cut, beard] = [nth(fixture.services, 0), nth(fixture.services, 1)];
    const salonId = fixture.salon.id;
    const customer = await createCustomer("int10-customer", "Karim Benali");
    const phone = await customer.client
      .from("profiles")
      .update({ phone: "+212612345678" })
      .eq("id", customer.id);
    expect(phone.error).toBeNull();

    const start = at(day, "10:00");
    const offered = await slotsOk(anonClient(), {
      salonId,
      serviceIds: [cut.id, beard.id],
      localDate: day,
    });
    // end_at = start + Σ durations; the buffer is not part of the returned end.
    expect(offered).toContainEqual({
      staffId: amine.id,
      startAt: iso(start),
      endAt: iso(addMinutes(start, 45)),
    });

    const key = crypto.randomUUID();
    const booking = await bookOk(customer.client, {
      salonId,
      serviceIds: [cut.id, beard.id],
      startAt: start,
      staffId: amine.id,
      note: "Merci",
      idempotencyKey: key,
    });
    expect(booking).toMatchObject({
      salon_id: salonId,
      staff_id: amine.id,
      customer_id: customer.id,
      created_by: customer.id,
      status: "confirmed",
      booking_mode: "automatic",
      source: "marketplace_web",
      customer_note: "Merci",
      total_price_minor: 13_000,
      total_duration_minutes: 45,
      currency: "MAD",
      expires_at: null,
      idempotency_key: key,
      cancellation_reason: null,
    });
    expect(iso(booking.start_at)).toBe(iso(start));
    expect(iso(booking.end_at)).toBe(iso(addMinutes(start, 45)));
    // blocked_until = end + max(buffer) = end + 10 min.
    expect(iso(booking.blocked_until)).toBe(iso(addMinutes(start, 55)));
    expect(booking.request_hash).toBeTruthy();

    const lines = await customer.client
      .from("booking_services")
      .select(
        "position, service_id, service_name, price_type, price_minor, duration_minutes, buffer_minutes",
      )
      .eq("booking_id", booking.id);
    expect(lines.error).toBeNull();
    expect(new Set(lines.data?.map((line) => line.position)).size).toBe(2);
    const snapshot = (lines.data ?? [])
      .map((line) => ({
        service_id: line.service_id,
        service_name: line.service_name,
        price_type: line.price_type,
        price_minor: line.price_minor,
        duration_minutes: line.duration_minutes,
        buffer_minutes: line.buffer_minutes,
      }))
      .sort((a, b) => (a.service_name < b.service_name ? -1 : 1));
    expect(snapshot).toEqual([
      {
        service_id: beard.id,
        service_name: "Barbe",
        price_type: "fixed",
        price_minor: 5_000,
        duration_minutes: 15,
        buffer_minutes: 5,
      },
      {
        service_id: cut.id,
        service_name: "Coupe homme",
        price_type: "fixed",
        price_minor: 8_000,
        duration_minutes: 30,
        buffer_minutes: 10,
      },
    ]);

    expect(await eventsOf(booking.id)).toEqual([
      {
        from_status: null,
        to_status: "confirmed",
        actor_kind: "customer",
        actor_id: customer.id,
        reason: null,
      },
    ]);

    const profile = await fixture.owner.client
      .from("client_salon_profiles")
      .select(
        "id, salon_id, customer_id, display_name, phone, email, first_visit_at, last_visit_at",
      )
      .eq("id", booking.client_profile_id)
      .single();
    expect(profile.error).toBeNull();
    expect(profile.data).toEqual({
      id: booking.client_profile_id,
      salon_id: salonId,
      customer_id: customer.id,
      display_name: "Karim Benali",
      phone: "+212612345678",
      email: customer.email,
      first_visit_at: null,
      last_visit_at: null,
    });

    // The customer, the owner and the salon's staff see it.
    for (const [who, client] of [
      ["customer", customer.client],
      ["owner", fixture.owner.client],
      ["staff", loginOf(amine).client],
    ] as const) {
      const seen = await client.from("bookings").select("id").eq("id", booking.id);
      expect(seen.data, who).toEqual([{ id: booking.id }]);
    }

    // Amine is busy [10:00, 10:55): a 45-minute request (+10 buffer) fits until 09:00 and from 11:00.
    const after = await slotsOk(anonClient(), {
      salonId,
      serviceIds: [cut.id, beard.id],
      localDate: day,
    });
    const amineStarts = startsFor(after, amine.id);
    expect(amineStarts).toContain(iso(at(day, "09:00")));
    expect(amineStarts).toContain(iso(at(day, "11:00")));
    for (const time of ["09:15", "09:30", "09:45", "10:00", "10:15", "10:30", "10:45"]) {
      expect(amineStarts, time).not.toContain(iso(at(day, time)));
    }
    expect(startsFor(after, badr.id)).toContain(iso(start));
  });

  it("INT-10 'any staff' assigns an eligible free staff member: least booked that day first, then sort order", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int10-any",
      staff: [{ name: "Premier" }, { name: "Second" }],
      settings: { booking_mode: "automatic" },
    });
    const [first, second] = [nth(fixture.staff, 0), nth(fixture.staff, 1)];
    const book = async (label: string, time: string, staffId?: string) => {
      const customer = await createCustomer(`int10-any-${label}`);
      return createBooking(customer.client, {
        salonId: fixture.salon.id,
        serviceIds: [nth(fixture.services, 0).id],
        startAt: at(day, time),
        staffId: staffId ?? null,
      });
    };

    expect((await book("c1", "10:00", first.id)).data?.staff_id).toBe(first.id);
    // 10:00: only the second staff member is free.
    expect((await book("c2", "10:00")).data?.staff_id).toBe(second.id);
    // 11:00: one booking each that day → sort order decides.
    expect((await book("c3", "11:00")).data?.staff_id).toBe(first.id);
    // 12:00: the first has 2 bookings that day, the second 1.
    expect((await book("c4", "12:00")).data?.staff_id).toBe(second.id);
    expectRpcError(await book("c5", "10:00"), "SLOT_UNAVAILABLE", "everyone busy");
  });

  it("INT-10 get_available_slots: published salons, valid services and staff, customer limits, grid, no customer data", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int10-slots",
      staff: [{ name: "A" }, { name: "X" }],
      services: [
        { name: "Coupe", durationMinutes: 30 },
        { name: "Barbe", durationMinutes: 15 },
      ],
      assignments: [
        [0, 0],
        [0, 1],
        [1, 0],
      ],
      settings: { booking_mode: "automatic", min_lead_time_minutes: 60, max_advance_days: 30 },
    });
    const draft = await setupSalon({ label: "int10-slots-draft", publish: false });
    const [a, x] = [nth(fixture.staff, 0), nth(fixture.staff, 1)];
    const [cut, beard] = [nth(fixture.services, 0), nth(fixture.services, 1)];
    const extra: ServiceRow[] = [];
    for (const name of ["S3", "S4", "S5", "S6"]) {
      extra.push(await addService(fixture.owner.client, fixture.salon.id, { name }));
    }
    const anon = anonClient();
    const query = { salonId: fixture.salon.id, serviceIds: [cut.id], localDate: day };

    const raw = await getSlots(anon, query);
    expect(raw.error).toBeNull();
    expect(Object.keys(raw.data?.[0] ?? {}).sort()).toEqual(["end_at", "staff_id", "start_at"]);

    const rows = await slotsOk(anon, query);
    expect(rows.length).toBeGreaterThan(0);
    // Ordered by start_at, then staff sort_order; every start on the 15-minute local grid.
    const order = rows.map((row) => `${row.startAt}|${row.staffId === a.id ? 0 : 1}`);
    expect(order).toEqual([...order].sort());
    for (const row of rows) {
      expect(Number(wallClock(new Date(row.startAt)).slice(-2)) % 15, row.startAt).toBe(0);
    }
    expect(startsFor(rows, a.id)[0]).toBe(iso(at(day, "09:00")));
    expect(startsFor(rows, a.id).at(-1)).toBe(iso(at(day, "18:30")));

    // Duplicates are removed: same result as a single service.
    expect(await slotsOk(anon, { ...query, serviceIds: [cut.id, cut.id] })).toEqual(rows);
    // Several services: only staff assigned to every one; end = start + 45 min.
    const combo = await slotsOk(anon, { ...query, serviceIds: [cut.id, beard.id] });
    expect(new Set(combo.map((slot) => slot.staffId))).toEqual(new Set([a.id]));
    for (const slot of combo) {
      expect(Date.parse(slot.endAt) - Date.parse(slot.startAt)).toBe(minutes(45));
    }
    expect(await slotsOk(anon, { ...query, staffId: x.id })).toEqual(
      rows.filter((row) => row.staffId === x.id),
    );

    const errors: [string, Parameters<typeof getSlots>[1], ErrorCode][] = [
      [
        "draft salon",
        { salonId: draft.salon.id, serviceIds: [nth(draft.services, 0).id], localDate: day },
        "SALON_NOT_BOOKABLE",
      ],
      ["unknown salon", { ...query, salonId: crypto.randomUUID() }, "SALON_NOT_BOOKABLE"],
      ["no service", { ...query, serviceIds: [] }, "SERVICE_NOT_AVAILABLE"],
      [
        "six services",
        { ...query, serviceIds: [cut.id, beard.id, ...extra.map((s) => s.id)] },
        "SERVICE_NOT_AVAILABLE",
      ],
      [
        "another salon's service",
        { ...query, serviceIds: [nth(draft.services, 0).id] },
        "SERVICE_NOT_AVAILABLE",
      ],
      ["unknown service", { ...query, serviceIds: [crypto.randomUUID()] }, "SERVICE_NOT_AVAILABLE"],
      [
        "staff without every service",
        { ...query, serviceIds: [cut.id, beard.id], staffId: x.id },
        "STAFF_NOT_ELIGIBLE",
      ],
      [
        "another salon's staff",
        { ...query, staffId: nth(draft.staff, 0).id },
        "STAFF_NOT_ELIGIBLE",
      ],
      ["unknown staff", { ...query, staffId: crypto.randomUUID() }, "STAFF_NOT_ELIGIBLE"],
    ];
    for (const [label, input, code] of errors) {
      expectRpcError(await getSlots(anon, input), code, label);
    }
    // Five distinct services is the maximum, not an error (nobody performs all five: no slots).
    const five = await getSlots(anon, {
      ...query,
      serviceIds: [cut.id, beard.id, ...extra.slice(0, 3).map((service) => service.id)],
    });
    expect(five.error).toBeNull();
    expect(five.data).toEqual([]);

    // Customer limits: past dates and dates beyond the horizon are empty; the horizon day is not.
    expect(await slotsOk(anon, { ...query, localDate: localDate(-1) })).toEqual([]);
    expect(await slotsOk(anon, { ...query, localDate: localDate(31) })).toEqual([]);
    expect((await slotsOk(anon, { ...query, localDate: localDate(30) })).length).toBeGreaterThan(0);
    // Today: nothing earlier than now + lead time.
    const before = Date.now();
    const today = await slotsOk(anon, { ...query, localDate: localDate(0) });
    for (const slot of today) {
      expect(Date.parse(slot.startAt), slot.startAt).toBeGreaterThanOrEqual(before + minutes(60));
    }
  });

  it("INT-10 create_booking validation: every error code, and the first failing check wins", async () => {
    const day = localDate(3);
    const fixture = await setupSalon({
      label: "int10-errors",
      staff: [{ name: "A" }, { name: "X" }, { name: "Inactif" }, { name: "Indisponible" }],
      services: [
        { name: "Coupe", durationMinutes: 30 },
        { name: "Barbe", durationMinutes: 15 },
        { name: "S3" },
        { name: "S4" },
        { name: "S5" },
        { name: "S6" },
      ],
      assignments: [
        [0, 0],
        [0, 1],
        [1, 0],
        [2, 0],
        [3, 0],
      ],
      settings: { booking_mode: "automatic", max_advance_days: 60, min_lead_time_minutes: 60 },
    });
    const owner = fixture.owner.client;
    const salonId = fixture.salon.id;
    const [a, x, inactiveStaff, notBookable] = fixture.staff;
    const [cut, beard] = fixture.services;
    if (!a || !x || !inactiveStaff || !notBookable || !cut || !beard) throw new Error("fixture");
    await owner.from("staff").update({ is_active: false }).eq("id", inactiveStaff.id);
    await owner.from("staff").update({ is_bookable: false }).eq("id", notBookable.id);
    const inactive = await addService(owner, salonId, { name: "Ancienne" });
    await owner.from("services").update({ is_active: false }).eq("id", inactive.id);
    const deleted = await addService(owner, salonId, { name: "Supprimée" });
    await owner
      .from("services")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", deleted.id);
    // 30 minutes + 15 minutes of clean-up: the buffer must fit in the working window too (§9.3).
    const colour = await addService(owner, salonId, {
      name: "Couleur",
      durationMinutes: 30,
      bufferMinutes: 15,
    });
    await assign(owner, salonId, a.id, colour.id);
    const closure = await owner.from("availability_exceptions").insert({
      salon_id: salonId,
      kind: "closure",
      starts_at: at(day, "14:00").toISOString(),
      ends_at: at(day, "16:00").toISOString(),
    });
    expect(closure.error).toBeNull();

    const other = await setupSalon({ label: "int10-errors-other" });
    const draft = await setupSalon({ label: "int10-errors-draft", publish: false });
    const suspended = await setupSalon({ label: "int10-errors-suspended" });
    const removed = await setupSalon({ label: "int10-errors-deleted" });
    // Trusted setup: moderation and deletion RPCs do not exist yet.
    await sql(`update public.salons set status = 'suspended', suspended_at = now() where id = $1`, [
      suspended.salon.id,
    ]);
    await sql(`update public.salons set deleted_at = now() where id = $1`, [removed.salon.id]);

    const customer = await createCustomer("int10-errors-customer");
    const long = "x".repeat(501);
    const base: CreateBookingInput = {
      salonId,
      serviceIds: [cut.id],
      startAt: at(day, "10:00"),
      staffId: a.id,
    };
    const elsewhere = (salon: typeof draft): CreateBookingInput => ({
      salonId: salon.salon.id,
      serviceIds: [nth(salon.services, 0).id],
      startAt: at(day, "10:00"),
      staffId: nth(salon.staff, 0).id,
    });
    const six = fixture.services.map((service) => service.id);
    expect(six).toHaveLength(6);

    const cases: [string, CreateBookingInput, ErrorCode][] = [
      ["source salon_dashboard", { ...base, source: "salon_dashboard" }, "NOT_AUTHORIZED"],
      ["draft salon", elsewhere(draft), "SALON_NOT_BOOKABLE"],
      ["suspended salon", elsewhere(suspended), "SALON_NOT_BOOKABLE"],
      ["deleted salon", elsewhere(removed), "SALON_NOT_BOOKABLE"],
      ["unknown salon", { ...base, salonId: crypto.randomUUID() }, "SALON_NOT_BOOKABLE"],
      ["no service", { ...base, serviceIds: [] }, "SERVICE_NOT_AVAILABLE"],
      ["six services", { ...base, serviceIds: six, staffId: null }, "SERVICE_NOT_AVAILABLE"],
      ["inactive service", { ...base, serviceIds: [inactive.id] }, "SERVICE_NOT_AVAILABLE"],
      ["deleted service", { ...base, serviceIds: [deleted.id] }, "SERVICE_NOT_AVAILABLE"],
      [
        "another salon's service",
        { ...base, serviceIds: [nth(other.services, 0).id] },
        "SERVICE_NOT_AVAILABLE",
      ],
      ["unknown service", { ...base, serviceIds: [crypto.randomUUID()] }, "SERVICE_NOT_AVAILABLE"],
      ["note over 500 characters", { ...base, note: long }, "INVALID_NOTE"],
      ["start off the 15-minute grid", { ...base, startAt: at(day, "10:07") }, "INVALID_START"],
      [
        "start with seconds",
        { ...base, startAt: new Date(at(day, "10:00").getTime() + 30_000) },
        "INVALID_START",
      ],
      [
        "start in the past",
        { ...base, startAt: at(localDate(-1), "10:00") },
        "LEAD_TIME_VIOLATION",
      ],
      [
        "start inside the lead time",
        { ...base, startAt: nextGridStart(15, 15) },
        "LEAD_TIME_VIOLATION",
      ],
      [
        "date beyond the horizon",
        { ...base, startAt: at(localDate(61), "10:00") },
        "BEYOND_BOOKING_HORIZON",
      ],
      [
        "staff without every service",
        { ...base, serviceIds: [cut.id, beard.id], staffId: x.id },
        "STAFF_NOT_ELIGIBLE",
      ],
      ["inactive staff", { ...base, staffId: inactiveStaff.id }, "STAFF_NOT_ELIGIBLE"],
      ["staff not bookable", { ...base, staffId: notBookable.id }, "STAFF_NOT_ELIGIBLE"],
      ["another salon's staff", { ...base, staffId: nth(other.staff, 0).id }, "STAFF_NOT_ELIGIBLE"],
      ["unknown staff", { ...base, staffId: crypto.randomUUID() }, "STAFF_NOT_ELIGIBLE"],
      ["before opening", { ...base, startAt: at(day, "08:00") }, "OUTSIDE_WORKING_HOURS"],
      ["ending after closing", { ...base, startAt: at(day, "18:45") }, "OUTSIDE_WORKING_HOURS"],
      [
        "clean-up buffer past closing",
        { ...base, serviceIds: [colour.id], startAt: at(day, "18:30") },
        "OUTSIDE_WORKING_HOURS",
      ],
      ["during a closure", { ...base, startAt: at(day, "14:30") }, "OUTSIDE_WORKING_HOURS"],
      [
        "any staff, before opening",
        { ...base, staffId: null, startAt: at(day, "08:00") },
        "OUTSIDE_WORKING_HOURS",
      ],
      // The first failing check wins (phase-2-contracts.md §4.3 order).
      [
        "NOT_AUTHORIZED before SALON_NOT_BOOKABLE",
        { ...elsewhere(draft), source: "salon_dashboard" },
        "NOT_AUTHORIZED",
      ],
      [
        "SALON_NOT_BOOKABLE before SERVICE_NOT_AVAILABLE",
        { ...elsewhere(draft), serviceIds: [crypto.randomUUID()] },
        "SALON_NOT_BOOKABLE",
      ],
      [
        "SERVICE_NOT_AVAILABLE before INVALID_NOTE",
        { ...base, serviceIds: [inactive.id], note: long },
        "SERVICE_NOT_AVAILABLE",
      ],
      [
        "INVALID_NOTE before INVALID_START",
        { ...base, note: long, startAt: at(day, "10:07") },
        "INVALID_NOTE",
      ],
      [
        "INVALID_START before LEAD_TIME_VIOLATION",
        { ...base, startAt: at(localDate(-1), "10:07") },
        "INVALID_START",
      ],
      [
        "LEAD_TIME_VIOLATION before STAFF_NOT_ELIGIBLE",
        { ...base, startAt: at(localDate(-1), "10:00"), staffId: nth(other.staff, 0).id },
        "LEAD_TIME_VIOLATION",
      ],
      [
        "BEYOND_BOOKING_HORIZON before STAFF_NOT_ELIGIBLE",
        { ...base, startAt: at(localDate(61), "10:00"), staffId: nth(other.staff, 0).id },
        "BEYOND_BOOKING_HORIZON",
      ],
      [
        "STAFF_NOT_ELIGIBLE before OUTSIDE_WORKING_HOURS",
        { ...base, startAt: at(day, "08:00"), staffId: nth(other.staff, 0).id },
        "STAFF_NOT_ELIGIBLE",
      ],
    ];
    for (const [label, input, code] of cases) {
      expectRpcError(await createBooking(customer.client, input), code, label);
    }
    // None of the refused requests created anything.
    const { count } = await fixture.owner.client
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("salon_id", salonId);
    expect(count).toBe(0);

    // Anon cannot call it at all.
    const anon = await anonClient().rpc("create_booking", {
      p_salon_id: salonId,
      p_service_ids: [cut.id],
      p_start_at: at(day, "10:00").toISOString(),
    });
    expect(anon.error?.code).toBe("42501");

    // The horizon day itself is bookable; SLOT_UNAVAILABLE once every candidate is taken.
    await bookOk(customer.client, { ...base, startAt: at(localDate(60), "10:00") });
    const second = await createCustomer("int10-errors-second");
    const third = await createCustomer("int10-errors-third");
    await bookOk(second.client, base);
    expectRpcError(
      await createBooking(third.client, { ...base, startAt: at(day, "10:15") }),
      "SLOT_UNAVAILABLE",
      "overlapping the same staff",
    );
    // "Any staff" for Coupe: A is taken, X is free; then nobody is left.
    expect((await bookOk(third.client, { ...base, staffId: null })).staff_id).toBe(x.id);
    const fourth = await createCustomer("int10-errors-fourth");
    expectRpcError(
      await createBooking(fourth.client, { ...base, staffId: null }),
      "SLOT_UNAVAILABLE",
      "every candidate taken",
    );
  });

  it("INT-10 TOO_MANY_PENDING: at most 3 active future bookings per customer and salon", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int10-limit",
      settings: { booking_mode: "automatic" },
    });
    const other = await setupSalon({
      label: "int10-limit-other",
      settings: { booking_mode: "automatic" },
    });
    const customer = await createCustomer("int10-limit");
    const request = (
      time: string,
      extra: Partial<CreateBookingInput> = {},
    ): CreateBookingInput => ({
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(day, time),
      ...extra,
    });

    const key = crypto.randomUUID();
    const first = await bookOk(customer.client, request("10:00", { idempotencyKey: key }));
    const second = await bookOk(customer.client, request("11:00"));
    await bookOk(customer.client, request("12:00"));
    expectRpcError(await createBooking(customer.client, request("13:00")), "TOO_MANY_PENDING");
    // The limit is checked before the salon and service checks…
    expectRpcError(
      await createBooking(customer.client, request("13:00", { serviceIds: [crypto.randomUUID()] })),
      "TOO_MANY_PENDING",
      "before SERVICE_NOT_AVAILABLE",
    );
    // …and after the idempotent replay, which is not a new booking.
    const replay = await createBooking(customer.client, request("10:00", { idempotencyKey: key }));
    expect(replay.error).toBeNull();
    expect(replay.data?.id).toBe(first.id);

    // Per salon: another salon still accepts the customer (at a time that overlaps nothing).
    await bookOk(customer.client, {
      salonId: other.salon.id,
      serviceIds: [nth(other.services, 0).id],
      startAt: at(day, "16:00"),
    });

    // A cancelled booking frees a place; so does an appointment that is no longer in the future.
    await transitionOk(customer.client, first.id, "cancelled");
    await bookOk(customer.client, request("13:00"));
    expectRpcError(await createBooking(customer.client, request("14:00")), "TOO_MANY_PENDING");
    await moveBooking(second.id, at(localDate(-1), "11:00")); // trusted setup: now in the past
    await bookOk(customer.client, request("14:00"));
  });

  it("INT-10 OVERLAPPING_BOOKING: one customer never holds two overlapping active bookings, at any salon", async () => {
    const day = localDate(3);
    const home = await setupSalon({
      label: "int10-overlap-home",
      services: [{ name: "Coupe", durationMinutes: 30, bufferMinutes: 15 }],
      hours: ALL_DAY_HOURS,
      settings: { booking_mode: "automatic" },
    });
    const away = await setupSalon({
      label: "int10-overlap-away",
      staff: [{ name: "B1" }, { name: "B2" }],
      services: [
        { name: "Brushing", durationMinutes: 30 },
        { name: "Sur demande", durationMinutes: 30, bookingModeOverride: "manual" },
      ],
      settings: { booking_mode: "automatic" },
    });
    const customer = await createCustomer("int10-overlap");
    const homeRequest = (time: string, extra: Partial<CreateBookingInput> = {}) => ({
      salonId: home.salon.id,
      serviceIds: [nth(home.services, 0).id],
      startAt: at(day, time),
      ...extra,
    });
    const awayRequest = (time: string, extra: Partial<CreateBookingInput> = {}) => ({
      salonId: away.salon.id,
      serviceIds: [nth(away.services, 0).id],
      startAt: at(day, time),
      ...extra,
    });

    const key = crypto.randomUUID();
    // [10:00, 10:30) with a 15-minute clean-up buffer (blocked until 10:45).
    const held = await bookOk(customer.client, homeRequest("10:00", { idempotencyKey: key }));
    const early = await bookOk(customer.client, homeRequest("08:00")); // home opens around the clock

    const refused: [string, CreateBookingInput][] = [
      ["same time at another salon", awayRequest("10:00")],
      ["partial overlap", awayRequest("09:45")],
      ["same salon (before SLOT_UNAVAILABLE)", homeRequest("10:15")],
      ["before STAFF_NOT_ELIGIBLE", awayRequest("10:15", { staffId: nth(home.staff, 0).id })],
      ["before OUTSIDE_WORKING_HOURS (away opens at 09:00)", awayRequest("08:00")],
    ];
    for (const [label, input] of refused) {
      expectRpcError(await createBooking(customer.client, input), "OVERLAPPING_BOOKING", label);
    }

    // An idempotent replay answers with the stored booking, not with an overlap error.
    const replay = await createBooking(
      customer.client,
      homeRequest("10:00", { idempotencyKey: key }),
    );
    expect(replay.error).toBeNull();
    expect(replay.data?.id).toBe(held.id);

    // BEYOND_BOOKING_HORIZON is checked first (booking moved past the horizon: trusted setup).
    const farDay = localDate(61);
    await moveBooking(early.id, at(farDay, "10:00"));
    expectRpcError(
      await createBooking(customer.client, {
        ...awayRequest("10:00"),
        startAt: at(farDay, "10:00"),
      }),
      "BEYOND_BOOKING_HORIZON",
      "BEYOND_BOOKING_HORIZON before OVERLAPPING_BOOKING",
    );

    // Back-to-back is not an overlap, and the salon's clean-up buffer is not the customer's time.
    expect((await bookOk(customer.client, awayRequest("10:30"))).status).toBe("confirmed");
    // Inactive bookings do not count: a cancelled one…
    await transitionOk(customer.client, held.id, "cancelled");
    expect((await bookOk(customer.client, awayRequest("10:00"))).status).toBe("confirmed");
    // …and a pending request past its expiry; a live one does count.
    const pending = await bookOk(
      customer.client,
      awayRequest("13:00", { serviceIds: [nth(away.services, 1).id] }),
    );
    expect(pending.status).toBe("pending");
    expectRpcError(
      await createBooking(customer.client, homeRequest("13:00")),
      "OVERLAPPING_BOOKING",
      "live pending request",
    );
    await makePendingOverdue(pending.id);
    expect((await bookOk(customer.client, homeRequest("13:00"))).status).toBe("confirmed");

    // Other customers are not affected by this customer's bookings.
    const someoneElse = await createCustomer("int10-overlap-other");
    expect((await bookOk(someoneElse.client, awayRequest("10:00"))).status).toBe("confirmed");
  });

  it("INT-10 RATE_LIMITED: an 11th creation within an hour is refused; replays still answer", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int10-rate",
      settings: { booking_mode: "automatic", slot_interval_minutes: 30 },
    });
    const customer = await createCustomer("int10-rate");
    const request = (n: number, key?: string): CreateBookingInput => ({
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(day, hhmm(9 * 60 + n * 30)),
      idempotencyKey: key ?? null,
    });

    const firstKey = crypto.randomUUID();
    const created: BookingRow[] = [];
    for (let n = 0; n < 10; n += 1) {
      const booking = await bookOk(customer.client, request(n, n === 0 ? firstKey : undefined));
      created.push(booking);
      // Stay under TOO_MANY_PENDING: cancellations still count as creations.
      await transitionOk(customer.client, booking.id, "cancelled");
    }
    expectRpcError(await createBooking(customer.client, request(12)), "RATE_LIMITED");

    const replay = await createBooking(customer.client, request(0, firstKey));
    expect(replay.error).toBeNull();
    expect(replay.data?.id).toBe(nth(created, 0).id);
    expect(replay.data?.status).toBe("cancelled");

    const someoneElse = await createCustomer("int10-rate-other");
    await bookOk(someoneElse.client, request(12));
  });

  it("INT-10 idempotency: same key + same request replays the stored booking; a different request is refused", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int10-idem",
      staff: [{ name: "A" }, { name: "B" }],
      services: [{ name: "Coupe" }, { name: "Barbe", durationMinutes: 15 }],
      settings: { booking_mode: "automatic" },
      managers: 1,
    });
    const [a, b] = [nth(fixture.staff, 0), nth(fixture.staff, 1)];
    const [cut, beard] = [nth(fixture.services, 0), nth(fixture.services, 1)];
    const customer = await createCustomer("int10-idem");
    const key = crypto.randomUUID();
    const start = at(day, "10:00");
    const args: CreateBookingInput = {
      salonId: fixture.salon.id,
      serviceIds: [cut.id, beard.id],
      startAt: start,
      staffId: a.id,
      note: "Première visite",
      idempotencyKey: key,
    };
    const first = await bookOk(customer.client, args);
    const notificationsBefore = (await notificationsOf(first.id)).length;

    // Same request: services in another order (the hash sorts them), the same instant written
    // with an explicit +01:00 offset.
    const sameInstant = new Date(start.getTime() + minutes(60))
      .toISOString()
      .replace(".000Z", "+01:00");
    const again = await createBooking(customer.client, {
      ...args,
      serviceIds: [beard.id, cut.id],
      startAt: sameInstant,
    });
    expect(again.error).toBeNull();
    expect(again.data).toEqual(first);
    expect(await eventsOf(first.id)).toHaveLength(1);
    expect(await notificationsOf(first.id)).toHaveLength(notificationsBefore);
    const keyed = await sql<{ n: number }>(
      `select count(*)::int as n from public.bookings where created_by = $1 and idempotency_key = $2`,
      [customer.id, key],
    );
    expect(keyed[0]?.n).toBe(1);

    const variants: [string, CreateBookingInput][] = [
      ["start", { ...args, startAt: at(day, "11:00") }],
      ["note", { ...args, note: "Autre chose" }],
      ["no note", { ...args, note: null }],
      ["staff", { ...args, staffId: b.id }],
      ["any staff", { ...args, staffId: null }],
      ["services", { ...args, serviceIds: [cut.id] }],
      ["source", { ...args, source: "marketplace_mobile" }],
    ];
    for (const [label, variant] of variants) {
      expectRpcError(
        await createBooking(customer.client, variant),
        "IDEMPOTENCY_KEY_REUSED",
        label,
      );
    }

    // Keys are scoped to their creator: another customer may use the same key.
    const other = await createCustomer("int10-idem-other");
    const theirs = await bookOk(other.client, { ...args, startAt: at(day, "11:00") });
    expect(theirs.id).not.toBe(first.id);
    expect(theirs.created_by).toBe(other.id);
  });

  it("INT-10 create_salon_booking (walk-in / phone): owner or manager only, always confirmed, no lead time or horizon; grid, hours and overlap still apply", async () => {
    const yesterday = localDate(-1);
    const fixture = await setupSalon({
      label: "int10-walkin",
      staff: [{ name: "A", account: true }],
      managers: 1,
      settings: { booking_mode: "manual" },
    });
    const draft = await setupSalon({ label: "int10-walkin-draft", publish: false });
    const suspended = await setupSalon({ label: "int10-walkin-suspended" });
    await sql(`update public.salons set status = 'suspended', suspended_at = now() where id = $1`, [
      suspended.salon.id,
    ]);
    const staff = nth(fixture.staff, 0);
    const owner = fixture.owner.client;
    const manager = nth(fixture.managers, 0);
    const customer = await createCustomer("int10-walkin-customer");
    const free = at(yesterday, "13:00");
    const input = (extra: Partial<SalonBookingInput> = {}): SalonBookingInput => ({
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: free,
      staffId: staff.id,
      clientName: "Ahmed",
      ...extra,
    });

    // In the past (no lead time) and in a manual salon: still confirmed, never pending.
    const past = await salonBookOk(owner, input({ startAt: at(yesterday, "10:00") }));
    expect(past).toMatchObject({
      status: "confirmed",
      source: "salon_dashboard",
      customer_id: null,
      created_by: fixture.owner.id,
      expires_at: null,
      staff_id: staff.id,
    });
    expect(await eventsOf(past.id)).toEqual([
      {
        from_status: null,
        to_status: "confirmed",
        actor_kind: "salon",
        actor_id: fixture.owner.id,
        reason: null,
      },
    ]);
    // Beyond the customer horizon (60 days): allowed for the salon.
    const far = await salonBookOk(manager.client, input({ startAt: at(localDate(90), "10:00") }));
    expect(far).toMatchObject({ status: "confirmed", created_by: manager.id });

    // Draft salons accept salon bookings; suspended ones do not.
    const draftBooking = await salonBookOk(draft.owner.client, {
      salonId: draft.salon.id,
      serviceIds: [nth(draft.services, 0).id],
      startAt: at(localDate(2), "10:00"),
      staffId: nth(draft.staff, 0).id,
      clientName: "Premier client",
    });
    expect(draftBooking.status).toBe("confirmed");
    expectRpcError(
      await createSalonBooking(suspended.owner.client, {
        salonId: suspended.salon.id,
        serviceIds: [nth(suspended.services, 0).id],
        startAt: at(yesterday, "10:00"),
        staffId: nth(suspended.staff, 0).id,
        clientName: "Client",
      }),
      "SALON_NOT_BOOKABLE",
      "suspended salon",
    );

    for (const [who, client] of [
      ["staff role", loginOf(staff).client],
      ["customer", customer.client],
      ["another salon's owner", draft.owner.client],
    ] as const) {
      expectRpcError(await createSalonBooking(client, input()), "NOT_AUTHORIZED", who);
    }

    const invalid: [string, SalonBookingInput, ErrorCode][] = [
      ["before opening", input({ startAt: at(yesterday, "08:00") }), "OUTSIDE_WORKING_HOURS"],
      ["off the grid", input({ startAt: at(yesterday, "13:10") }), "INVALID_START"],
      ["overlap", input({ startAt: at(yesterday, "10:15") }), "SLOT_UNAVAILABLE"],
      ["another salon's staff", input({ staffId: nth(draft.staff, 0).id }), "STAFF_NOT_ELIGIBLE"],
      ["no service", input({ serviceIds: [] }), "SERVICE_NOT_AVAILABLE"],
      ["empty client name", input({ clientName: "" }), "INVALID_CLIENT"],
      ["client name over 120", input({ clientName: "x".repeat(121) }), "INVALID_CLIENT"],
      ["local phone format", input({ clientPhone: "0612345678" }), "INVALID_CLIENT"],
      ["not a phone", input({ clientPhone: "not-a-phone" }), "INVALID_CLIENT"],
      ["note over 500", input({ note: "x".repeat(501) }), "INVALID_NOTE"],
    ];
    for (const [label, request, code] of invalid) {
      expectRpcError(await createSalonBooking(owner, request), code, label);
    }

    const key = crypto.randomUUID();
    const keyed = await salonBookOk(owner, input({ idempotencyKey: key }));
    const replay = await createSalonBooking(owner, input({ idempotencyKey: key }));
    expect(replay.error).toBeNull();
    expect(replay.data?.id).toBe(keyed.id);
    expectRpcError(
      await createSalonBooking(
        owner,
        input({ startAt: at(yesterday, "15:00"), idempotencyKey: key }),
      ),
      "IDEMPOTENCY_KEY_REUSED",
      "same key, other request",
    );
  });
  it("INT-10 a salon outside Morocco (Asia/Kolkata, UTC+05:30) books on its own clock: grid, hours and slots are local", async () => {
    const timeZone = "Asia/Kolkata";
    const day = localDate(2, timeZone);
    const fixture = await setupSalon({
      label: "int10-tz",
      services: [{ name: "Coupe", durationMinutes: 60 }],
      settings: { booking_mode: "automatic", slot_interval_minutes: 60 },
      publish: false,
    });
    // Trusted setup: the time zone is not an owner-editable column.
    await sql(`update public.salons set timezone = $2 where id = $1`, [fixture.salon.id, timeZone]);
    await publish(fixture.owner.client, fixture.salon.id);
    const staff = nth(fixture.staff, 0);
    const service = nth(fixture.services, 0);
    const local = (time: string) => iso(at(day, time, timeZone));

    const slots = await slotsOk(anonClient(), {
      salonId: fixture.salon.id,
      serviceIds: [service.id],
      localDate: day,
    });
    // Hours 09:00–19:00 Kolkata time on a 60-minute local grid: every start is hh:30 in UTC.
    expect(startsFor(slots, staff.id)).toEqual(
      [
        "09:00",
        "10:00",
        "11:00",
        "12:00",
        "13:00",
        "14:00",
        "15:00",
        "16:00",
        "17:00",
        "18:00",
      ].map(local),
    );
    expect(new Date(local("09:00")).getUTCMinutes()).toBe(30);

    const customer = await createCustomer("int10-tz");
    const request = (time: string): CreateBookingInput => ({
      salonId: fixture.salon.id,
      serviceIds: [service.id],
      startAt: at(day, time, timeZone),
      staffId: staff.id,
    });
    const booking = await bookOk(customer.client, request("10:00"));
    expect(iso(booking.start_at)).toBe(local("10:00"));
    // A whole UTC hour is hh:30 in Kolkata: off the salon's grid.
    expectRpcError(
      await createBooking(customer.client, request("11:30")),
      "INVALID_START",
      "11:30 IST",
    );
    // 08:00 Kolkata time (02:30 UTC) is before the salon opens.
    expectRpcError(
      await createBooking(customer.client, request("08:00")),
      "OUTSIDE_WORKING_HOURS",
      "08:00 IST",
    );
  });
});

describe("INT-11 booking creation, manual mode → pending → approval", () => {
  it("INT-11 a manual-mode request is pending, expires after pending_expiry_minutes, holds the slot, and the salon approves it", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int11",
      staff: [{ name: "Salma", account: true }],
      managers: 1,
      settings: { booking_mode: "manual", pending_expiry_minutes: 15 },
    });
    const staff = nth(fixture.staff, 0);
    const manager = nth(fixture.managers, 0);
    const customer = await createCustomer("int11-customer");
    const outsider = await createCustomer("int11-outsider");
    const start = at(day, "10:00");

    const booking = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: start,
      staffId: staff.id,
    });
    expect(booking).toMatchObject({ status: "pending", booking_mode: "manual" });
    expect(booking.expires_at).not.toBeNull();
    const expiresAt = Date.parse(booking.expires_at ?? "");
    const createdAt = Date.parse(booking.created_at);
    expect(Math.abs(expiresAt - (createdAt + minutes(15)))).toBeLessThan(2_000);

    // The pending request holds the slot.
    const slots = await slotsOk(anonClient(), {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      localDate: day,
    });
    expect(startsFor(slots, staff.id)).not.toContain(iso(start));

    expectRpcError(
      await transition(customer.client, booking.id, "confirmed"),
      "INVALID_TRANSITION",
      "customer approving",
    );
    expectRpcError(
      await transition(loginOf(staff).client, booking.id, "confirmed"),
      "NOT_AUTHORIZED",
      "plain staff approving",
    );
    expectRpcError(
      await transition(outsider.client, booking.id, "confirmed"),
      "NOT_FOUND",
      "outsider approving",
    );
    expect((await bookingState(booking.id)).status).toBe("pending");

    const approved = await transitionOk(fixture.owner.client, booking.id, "confirmed");
    expect(approved.status).toBe("confirmed");
    expect(Date.parse(approved.status_changed_at ?? "")).toBeGreaterThanOrEqual(createdAt);
    expect(await eventsOf(booking.id)).toEqual([
      {
        from_status: null,
        to_status: "pending",
        actor_kind: "customer",
        actor_id: customer.id,
        reason: null,
      },
      {
        from_status: "pending",
        to_status: "confirmed",
        actor_kind: "salon",
        actor_id: fixture.owner.id,
        reason: null,
      },
    ]);

    // Approving again (another manager) returns the booking unchanged: no event.
    const again = await transition(manager.client, booking.id, "confirmed");
    expect(again.error).toBeNull();
    expect(again.data).toEqual(approved);
    expect(await eventsOf(booking.id)).toHaveLength(2);
  });

  it("INT-11 effective mode: each service's override else the salon's mode; manual if any selected service is manual", async () => {
    const day = localDate(2);
    const book = async (
      fixture: Awaited<ReturnType<typeof setupSalon>>,
      label: string,
      serviceIds: string[],
      time: string,
    ) => {
      const customer = await createCustomer(`int11-mode-${label}`);
      return bookOk(customer.client, {
        salonId: fixture.salon.id,
        serviceIds,
        startAt: at(day, time),
      });
    };

    // Automatic salon: a manual override makes the booking a request.
    const auto = await setupSalon({
      label: "int11-mode-auto",
      services: [{ name: "Coupe" }, { name: "Mariée", bookingModeOverride: "manual" }],
      settings: { booking_mode: "automatic" },
    });
    const [plain, manualService] = [nth(auto.services, 0), nth(auto.services, 1)];
    expect(await book(auto, "auto-plain", [plain.id], "10:00")).toMatchObject({
      status: "confirmed",
      booking_mode: "automatic",
    });
    expect(await book(auto, "auto-manual", [manualService.id], "11:00")).toMatchObject({
      status: "pending",
      booking_mode: "manual",
    });
    expect((await book(auto, "auto-mixed", [plain.id, manualService.id], "13:00")).status).toBe(
      "pending",
    );

    // Manual salon (lead decision 2026-11-22): an automatic override works on its own, but a
    // service without override follows the salon, so mixing it with one makes a request.
    const manual = await setupSalon({
      label: "int11-mode-manual",
      services: [{ name: "Express", bookingModeOverride: "automatic" }, { name: "Coupe" }],
      settings: { booking_mode: "manual" },
    });
    const [express, followsSalon] = [nth(manual.services, 0), nth(manual.services, 1)];
    expect(await book(manual, "manual-auto", [express.id], "10:00")).toMatchObject({
      status: "confirmed",
      booking_mode: "automatic",
      expires_at: null,
    });
    expect(await book(manual, "manual-plain", [followsSalon.id], "11:00")).toMatchObject({
      status: "pending",
      booking_mode: "manual",
    });
    expect(
      (await book(manual, "manual-mixed", [express.id, followsSalon.id], "13:00")).status,
    ).toBe("pending");
  });

  it("INT-11 the pending expiry is capped at the appointment start", async () => {
    const fixture = await setupSalon({
      label: "int11-cap",
      services: [{ name: "Express", durationMinutes: 15 }],
      hours: ALL_DAY_HOURS,
      settings: {
        booking_mode: "manual",
        pending_expiry_minutes: 1440,
        min_lead_time_minutes: 0,
        slot_interval_minutes: 15,
      },
    });
    const customer = await createCustomer("int11-cap");
    const start = soonStart(60, 15, 15);
    const booking = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: start,
    });
    expect(booking.status).toBe("pending");
    expect(iso(booking.expires_at ?? "")).toBe(iso(start));
  });

  it("INT-11 approving after expires_at fails with BOOKING_EXPIRED and never confirms", async () => {
    const fixture = await setupSalon({ label: "int11-late", settings: { booking_mode: "manual" } });
    const customer = await createCustomer("int11-late");
    const booking = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(localDate(2), "10:00"),
    });
    await makePendingOverdue(booking.id);
    expectRpcError(
      await transition(fixture.owner.client, booking.id, "confirmed"),
      "BOOKING_EXPIRED",
      "late approval",
    );
    expect(["pending", "expired"]).toContain((await bookingState(booking.id)).status);
    expect((await eventsOf(booking.id)).map((event) => event.to_status)).not.toContain("confirmed");
  });
});

describe("INT-12 rejection", () => {
  it("INT-12 owner or manager rejects a pending request (optional reason); the slot is released", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int12",
      staff: [{ name: "Hind", account: true }],
      managers: 1,
      settings: { booking_mode: "manual" },
    });
    const other = await setupSalon({ label: "int12-other" });
    const staff = nth(fixture.staff, 0);
    const manager = nth(fixture.managers, 0);
    const service = nth(fixture.services, 0);
    const customer = await createCustomer("int12-customer");
    const start = at(day, "10:00");
    const booking = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [service.id],
      startAt: start,
      staffId: staff.id,
    });

    expectRpcError(
      await transition(loginOf(staff).client, booking.id, "rejected"),
      "NOT_AUTHORIZED",
      "plain staff",
    );
    expectRpcError(
      await transition(customer.client, booking.id, "rejected"),
      "INVALID_TRANSITION",
      "customer",
    );
    expectRpcError(
      await transition(other.owner.client, booking.id, "rejected"),
      "NOT_FOUND",
      "another salon's owner",
    );
    expectRpcError(
      await transition(fixture.owner.client, booking.id, "rejected", "x".repeat(301)),
      "INVALID_REASON",
      "reason over 300 characters",
    );

    const reason = "Fermé exceptionnellement";
    const rejected = await transitionOk(manager.client, booking.id, "rejected", reason);
    expect(rejected).toMatchObject({ status: "rejected", cancellation_reason: reason });
    expect((await eventsOf(booking.id)).at(-1)).toEqual({
      from_status: "pending",
      to_status: "rejected",
      actor_kind: "salon",
      actor_id: manager.id,
      reason,
    });

    // Same status again: unchanged, no event. Rejected is terminal.
    const again = await transition(fixture.owner.client, booking.id, "rejected", reason);
    expect(again.error).toBeNull();
    expect(again.data).toEqual(rejected);
    expect(await eventsOf(booking.id)).toHaveLength(2);
    expectRpcError(
      await transition(fixture.owner.client, booking.id, "confirmed"),
      "INVALID_TRANSITION",
      "rejected → confirmed",
    );

    // The slot is free again and can be booked by someone else.
    const slots = await slotsOk(anonClient(), {
      salonId: fixture.salon.id,
      serviceIds: [service.id],
      localDate: day,
    });
    expect(startsFor(slots, staff.id)).toContain(iso(start));
    const next = await createCustomer("int12-next");
    await bookOk(next.client, {
      salonId: fixture.salon.id,
      serviceIds: [service.id],
      startAt: start,
      staffId: staff.id,
    });
  });

  it("INT-12 rejection without a reason is allowed; a confirmed booking cannot be rejected", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int12-plain",
      settings: { booking_mode: "manual" },
    });
    const customer = await createCustomer("int12-plain");
    const request = (time: string) => ({
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(day, time),
    });
    const silent = await bookOk(customer.client, request("10:00"));
    const rejected = await transitionOk(fixture.owner.client, silent.id, "rejected");
    expect(rejected.status).toBe("rejected");
    expect(rejected.cancellation_reason).toBeNull();

    const approved = await bookOk(customer.client, request("11:00"));
    await transitionOk(fixture.owner.client, approved.id, "confirmed");
    expectRpcError(
      await transition(fixture.owner.client, approved.id, "rejected", "Trop tard"),
      "INVALID_TRANSITION",
      "confirmed → rejected",
    );
    expect((await bookingState(approved.id)).status).toBe("confirmed");
  });
});
