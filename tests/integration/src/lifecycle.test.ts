import { describe, expect, it } from "vitest";
import {
  bookOk,
  createBooking,
  expectRpcError,
  iso,
  salonBookOk,
  slotsOk,
  startsFor,
  transition,
  transitionOk,
} from "./helpers/booking";
import { makePendingOverdue, moveBooking, sql } from "./helpers/db";
import { ALL_DAY_HOURS, createCustomer, loginOf, nth, setupSalon } from "./helpers/salon";
import { adminClient, anonClient, createConfirmedUser } from "./helpers/supabase";
import { addMinutes, at, localDate, sleep, soonStart } from "./helpers/time";
import { bookingState, clientProfile, eventsOf } from "./helpers/verify";

describe("INT-13 cancellation (customer before/after cutoff; salon with reason)", () => {
  it("INT-13 the customer withdraws a pending request or cancels a confirmed booking before the cutoff; the slot is released", async () => {
    const day = localDate(2);
    const manualSalon = await setupSalon({
      label: "int13-manual",
      settings: { booking_mode: "manual" },
    });
    const autoSalon = await setupSalon({
      label: "int13-auto",
      settings: { booking_mode: "automatic", cancellation_cutoff_minutes: 120 },
    });
    const customer = await createCustomer("int13-customer");

    const pending = await bookOk(customer.client, {
      salonId: manualSalon.salon.id,
      serviceIds: [nth(manualSalon.services, 0).id],
      startAt: at(day, "10:00"),
    });
    const withdrawn = await transitionOk(customer.client, pending.id, "cancelled");
    expect(withdrawn).toMatchObject({ status: "cancelled", cancellation_reason: null });
    expect((await eventsOf(pending.id)).at(-1)).toEqual({
      from_status: "pending",
      to_status: "cancelled",
      actor_kind: "customer",
      actor_id: customer.id,
      reason: null,
    });

    const staff = nth(autoSalon.staff, 0);
    const service = nth(autoSalon.services, 0);
    const start = at(day, "10:00");
    const confirmed = await bookOk(customer.client, {
      salonId: autoSalon.salon.id,
      serviceIds: [service.id],
      startAt: start,
      staffId: staff.id,
    });
    expect(confirmed.status).toBe("confirmed");
    const cancelled = await transitionOk(customer.client, confirmed.id, "cancelled");
    expect(cancelled.status).toBe("cancelled");

    // Same status again: unchanged and no event; cancelled is terminal.
    const again = await transition(customer.client, confirmed.id, "cancelled");
    expect(again.error).toBeNull();
    expect(again.data).toEqual(cancelled);
    expect(await eventsOf(confirmed.id)).toHaveLength(2);
    expectRpcError(
      await transition(customer.client, confirmed.id, "confirmed"),
      "INVALID_TRANSITION",
      "cancelled → confirmed",
    );

    const slots = await slotsOk(anonClient(), {
      salonId: autoSalon.salon.id,
      serviceIds: [service.id],
      localDate: day,
    });
    expect(startsFor(slots, staff.id)).toContain(iso(start));
    const next = await createCustomer("int13-next");
    await bookOk(next.client, {
      salonId: autoSalon.salon.id,
      serviceIds: [service.id],
      startAt: start,
      staffId: staff.id,
    });
  });

  it("INT-13 inside start − cancellation_cutoff_minutes a customer can no longer cancel a confirmed booking", async () => {
    // Lead time 0 so a booking can sit inside the 120-minute cutoff window, whatever time CI runs.
    const fixture = await setupSalon({
      label: "int13-cutoff",
      staff: [{ name: "A" }, { name: "B" }],
      services: [
        { name: "Coupe", durationMinutes: 30 },
        { name: "Sur demande", durationMinutes: 30, bookingModeOverride: "manual" },
      ],
      hours: ALL_DAY_HOURS,
      settings: {
        booking_mode: "automatic",
        min_lead_time_minutes: 0,
        cancellation_cutoff_minutes: 120,
        slot_interval_minutes: 15,
      },
    });
    const [staffA, staffB] = [nth(fixture.staff, 0), nth(fixture.staff, 1)];
    const customer = await createCustomer("int13-cutoff");
    // At most ~75 minutes ahead: inside the 120-minute cutoff.
    const soon = soonStart(30, 15, 30);
    const confirmed = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: soon,
      staffId: staffA.id,
    });
    expect(confirmed.status).toBe("confirmed");
    expectRpcError(
      await transition(customer.client, confirmed.id, "cancelled"),
      "CANCELLATION_WINDOW_CLOSED",
      "inside the cutoff",
    );
    expect((await bookingState(confirmed.id)).status).toBe("confirmed");
    expect(await eventsOf(confirmed.id)).toHaveLength(1);

    // Far enough ahead, the same customer may cancel.
    const later = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(localDate(2), "10:00"),
      staffId: staffA.id,
    });
    expect((await transitionOk(customer.client, later.id, "cancelled")).status).toBe("cancelled");

    // A pending request inside the window can always be withdrawn (another customer: one customer
    // never holds two overlapping bookings).
    const requester = await createCustomer("int13-cutoff-pending");
    const pending = await bookOk(requester.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 1).id],
      startAt: soon,
      staffId: staffB.id,
    });
    expect(pending.status).toBe("pending");
    expect((await transitionOk(requester.client, pending.id, "cancelled")).status).toBe(
      "cancelled",
    );

    // The salon still cancels inside the window (with a reason).
    const bySalon = await transitionOk(
      fixture.owner.client,
      confirmed.id,
      "cancelled",
      "Client prévenu par téléphone",
    );
    expect(bySalon).toMatchObject({
      status: "cancelled",
      cancellation_reason: "Client prévenu par téléphone",
    });
  });

  it("INT-13 the salon cancels a confirmed booking only with a reason and not after it ended; pending requests are rejected, not cancelled", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int13-salon",
      staff: [{ name: "Rania", account: true }],
      services: [{ name: "Coupe" }, { name: "Mariée", bookingModeOverride: "manual" }],
      managers: 1,
      settings: { booking_mode: "automatic" },
    });
    const staff = nth(fixture.staff, 0);
    const manager = nth(fixture.managers, 0);
    const [cut, bridal] = [nth(fixture.services, 0), nth(fixture.services, 1)];
    const owner = fixture.owner.client;
    const customer = await createCustomer("int13-salon-customer");
    const book = (serviceId: string, time: string) =>
      bookOk(customer.client, {
        salonId: fixture.salon.id,
        serviceIds: [serviceId],
        startAt: at(day, time),
        staffId: staff.id,
      });
    const first = await book(cut.id, "10:00");
    const second = await book(cut.id, "11:00");

    expectRpcError(await transition(owner, first.id, "cancelled"), "REASON_REQUIRED", "no reason");
    expectRpcError(
      await transition(owner, first.id, "cancelled", "x".repeat(301)),
      "INVALID_REASON",
      "reason over 300 characters",
    );
    expectRpcError(
      await transition(loginOf(staff).client, first.id, "cancelled", "Malade"),
      "NOT_AUTHORIZED",
      "plain staff",
    );

    const reason = "Coiffeuse absente";
    const cancelled = await transitionOk(owner, first.id, "cancelled", reason);
    expect(cancelled).toMatchObject({ status: "cancelled", cancellation_reason: reason });
    expect((await eventsOf(first.id)).at(-1)).toEqual({
      from_status: "confirmed",
      to_status: "cancelled",
      actor_kind: "salon",
      actor_id: fixture.owner.id,
      reason,
    });
    expect((await transitionOk(manager.client, second.id, "cancelled", "Panne")).status).toBe(
      "cancelled",
    );

    const pending = await book(bridal.id, "14:00");
    expect(pending.status).toBe("pending");
    expectRpcError(
      await transition(owner, pending.id, "cancelled", "Indisponible"),
      "INVALID_TRANSITION",
      "salon cancelling a pending request",
    );

    const ended = await salonBookOk(owner, {
      salonId: fixture.salon.id,
      serviceIds: [cut.id],
      startAt: at(localDate(-1), "10:00"),
      staffId: staff.id,
      clientName: "Passage",
    });
    expectRpcError(
      await transition(owner, ended.id, "cancelled", "Oubli"),
      "INVALID_TRANSITION",
      "after end_at",
    );

    // Started but not ended: the salon may still cancel (guard is now() < end_at).
    const ongoing = await book(cut.id, "16:00");
    await moveBooking(ongoing.id, addMinutes(new Date(), -10)); // trusted setup: began 10 min ago
    expect((await transitionOk(owner, ongoing.id, "cancelled", "Urgence")).status).toBe(
      "cancelled",
    );
  });

  it("INT-13 a platform admin cancels with a reason (audited); without one → REASON_REQUIRED", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int13-admin",
      services: [{ name: "Coupe" }, { name: "Mariée", bookingModeOverride: "manual" }],
      settings: { booking_mode: "automatic" },
    });
    const admin = await createConfirmedUser({ label: "int13-admin" });
    const grant = await adminClient()
      .from("platform_roles")
      .insert({ user_id: admin.id, role: "admin" });
    expect(grant.error).toBeNull();
    const customer = await createCustomer("int13-admin-customer");
    const pending = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 1).id],
      startAt: at(day, "10:00"),
    });
    const confirmed = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(day, "12:00"),
    });

    expectRpcError(
      await transition(admin.client, pending.id, "cancelled"),
      "REASON_REQUIRED",
      "admin without reason",
    );
    expectRpcError(
      await transition(admin.client, pending.id, "confirmed"),
      "INVALID_TRANSITION",
      "admin approving",
    );

    const reason = "Signalement de fraude";
    for (const booking of [pending, confirmed]) {
      const result = await transitionOk(admin.client, booking.id, "cancelled", reason);
      expect(result).toMatchObject({ status: "cancelled", cancellation_reason: reason });
      expect((await eventsOf(booking.id)).at(-1)).toMatchObject({
        to_status: "cancelled",
        actor_kind: "admin",
        actor_id: admin.id,
        reason,
      });
      const audit = await admin.client
        .from("audit_logs")
        .select("action, actor_id, entity_id")
        .eq("entity_id", booking.id);
      expect(audit.data).toContainEqual({
        action: "booking.status_changed",
        actor_id: admin.id,
        entity_id: booking.id,
      });
    }
  });
});

describe("INT-14 completion and no-show (time guards, assigned staff)", () => {
  it("INT-14 the assigned staff member or the salon closes a started appointment; first and last visit are recorded", async () => {
    const yesterday = localDate(-1);
    const fixture = await setupSalon({
      label: "int14",
      staff: [
        { name: "Assigné", account: true },
        { name: "Collègue", account: true },
      ],
      managers: 1,
      settings: { booking_mode: "automatic" },
    });
    const [assigned, colleague] = [nth(fixture.staff, 0), nth(fixture.staff, 1)];
    const manager = nth(fixture.managers, 0);
    const owner = fixture.owner.client;
    const serviceIds = [nth(fixture.services, 0).id];

    const walkIn = await salonBookOk(owner, {
      salonId: fixture.salon.id,
      serviceIds,
      startAt: at(yesterday, "10:00"),
      staffId: assigned.id,
      clientName: "Ahmed Passage",
      clientPhone: "+212600000001",
    });
    expect(walkIn).toMatchObject({
      status: "confirmed",
      source: "salon_dashboard",
      customer_id: null,
      created_by: fixture.owner.id,
      expires_at: null,
    });

    expectRpcError(
      await transition(loginOf(colleague).client, walkIn.id, "completed"),
      "NOT_AUTHORIZED",
      "another staff member's appointment",
    );
    expectRpcError(
      await transition(loginOf(assigned).client, walkIn.id, "cancelled", "Absent"),
      "NOT_AUTHORIZED",
      "assigned staff cancelling",
    );

    const done = await transitionOk(loginOf(assigned).client, walkIn.id, "completed");
    expect(done.status).toBe("completed");
    expect((await eventsOf(walkIn.id)).at(-1)).toEqual({
      from_status: "confirmed",
      to_status: "completed",
      actor_kind: "salon",
      actor_id: loginOf(assigned).id,
      reason: null,
    });
    const firstVisit = await clientProfile(walkIn.client_profile_id);
    expect(firstVisit.first_visit_at).not.toBeNull();
    expect(firstVisit.last_visit_at).not.toBeNull();

    expectRpcError(await transition(owner, walkIn.id, "no_show"), "INVALID_TRANSITION", "terminal");
    expectRpcError(
      await transition(owner, walkIn.id, "cancelled", "Erreur"),
      "INVALID_TRANSITION",
      "completed → cancelled",
    );

    // The same client comes back (profile reused by phone); a manager completes it.
    const later = await salonBookOk(owner, {
      salonId: fixture.salon.id,
      serviceIds,
      startAt: at(yesterday, "15:00"),
      staffId: assigned.id,
      clientName: "Ahmed",
      clientPhone: "+212600000001",
    });
    expect(later.client_profile_id).toBe(walkIn.client_profile_id);
    await transitionOk(manager.client, later.id, "completed");
    const secondVisit = await clientProfile(walkIn.client_profile_id);
    expect(secondVisit.first_visit_at).toEqual(firstVisit.first_visit_at);
    expect(secondVisit.last_visit_at?.getTime() ?? 0).toBeGreaterThanOrEqual(
      firstVisit.last_visit_at?.getTime() ?? Number.POSITIVE_INFINITY,
    );

    const missed = await salonBookOk(owner, {
      salonId: fixture.salon.id,
      serviceIds,
      startAt: at(yesterday, "11:00"),
      staffId: colleague.id,
      clientName: "Absent",
    });
    expectRpcError(
      await transition(loginOf(assigned).client, missed.id, "no_show"),
      "NOT_AUTHORIZED",
      "not the assigned staff member",
    );
    const noShow = await transitionOk(loginOf(colleague).client, missed.id, "no_show");
    expect(noShow.status).toBe("no_show");
    expect((await eventsOf(missed.id)).at(-1)).toMatchObject({
      to_status: "no_show",
      actor_kind: "salon",
      actor_id: loginOf(colleague).id,
    });
  });

  it("INT-14 not before the start (APPOINTMENT_NOT_STARTED); customers cannot close appointments; pending requests cannot be completed", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int14-guards",
      staff: [{ name: "Assignée", account: true }],
      services: [{ name: "Coupe" }, { name: "Mariée", bookingModeOverride: "manual" }],
      settings: { booking_mode: "automatic" },
    });
    const staff = nth(fixture.staff, 0);
    const owner = fixture.owner.client;
    const customer = await createCustomer("int14-guards", "Sara Client");
    const booking = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(day, "10:00"),
      staffId: staff.id,
    });

    expectRpcError(
      await transition(loginOf(staff).client, booking.id, "completed"),
      "APPOINTMENT_NOT_STARTED",
      "staff completing early",
    );
    expectRpcError(
      await transition(owner, booking.id, "no_show"),
      "APPOINTMENT_NOT_STARTED",
      "owner no-show early",
    );

    // Trusted setup: the appointment is now in the past (no API can do that).
    await moveBooking(booking.id, at(localDate(-1), "10:00"));
    expectRpcError(
      await transition(customer.client, booking.id, "completed"),
      "INVALID_TRANSITION",
      "customer completing",
    );
    expectRpcError(
      await transition(customer.client, booking.id, "no_show"),
      "INVALID_TRANSITION",
      "customer no-show",
    );
    expect((await transitionOk(loginOf(staff).client, booking.id, "completed")).status).toBe(
      "completed",
    );
    const profile = await clientProfile(booking.client_profile_id);
    expect(profile.customer_id).toBe(customer.id);
    expect(profile.first_visit_at).not.toBeNull();

    const pending = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 1).id],
      startAt: at(day, "11:00"),
      staffId: staff.id,
    });
    expect(pending.status).toBe("pending");
    await moveBooking(pending.id, at(localDate(-1), "12:00"));
    expectRpcError(
      await transition(owner, pending.id, "completed"),
      "INVALID_TRANSITION",
      "pending → completed",
    );
    expectRpcError(
      await transition(owner, pending.id, "no_show"),
      "INVALID_TRANSITION",
      "pending → no_show",
    );
  });
});

describe("INT-15 pending expiry releases the slot", () => {
  it("INT-15 an overdue pending request stops blocking at once; a new booking expires it in its own transaction", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({ label: "int15", settings: { booking_mode: "manual" } });
    const staff = nth(fixture.staff, 0);
    const service = nth(fixture.services, 0);
    const first = await createCustomer("int15-first");
    const second = await createCustomer("int15-second");
    const start = at(day, "10:00");
    const request = {
      salonId: fixture.salon.id,
      serviceIds: [service.id],
      startAt: start,
      staffId: staff.id,
    };
    const query = { salonId: fixture.salon.id, serviceIds: [service.id], localDate: day };

    const held = await bookOk(first.client, request);
    expect(held.status).toBe("pending");
    expectRpcError(await createBooking(second.client, request), "SLOT_UNAVAILABLE", "while held");
    expect(startsFor(await slotsOk(anonClient(), query), staff.id)).not.toContain(iso(start));

    await makePendingOverdue(held.id);
    // Availability ignores overdue pendings immediately (no cron needed).
    expect(startsFor(await slotsOk(anonClient(), query), staff.id)).toContain(iso(start));

    const replacement = await bookOk(second.client, request);
    expect(replacement.status).toBe("pending");
    expect((await bookingState(held.id)).status).toBe("expired");
    const expiries = (await eventsOf(held.id)).filter((event) => event.to_status === "expired");
    expect(expiries).toEqual([
      {
        from_status: "pending",
        to_status: "expired",
        actor_kind: "system",
        actor_id: null,
        reason: null,
      },
    ]);

    expectRpcError(
      await transition(fixture.owner.client, held.id, "confirmed"),
      "INVALID_TRANSITION",
      "expired → confirmed",
    );
    expectRpcError(
      await transition(first.client, held.id, "cancelled"),
      "INVALID_TRANSITION",
      "expired → cancelled",
    );
  });

  it(
    "INT-15 the pg_cron job expires overdue requests without any API call",
    { timeout: 180_000 },
    async () => {
      const jobs = await sql<{ jobname: string; active: boolean }>(
        `select jobname, active from cron.job
          where jobname in ('salonix-expire-pending', 'salonix-booking-reminders')
          order by jobname`,
      );
      expect(jobs).toEqual([
        { jobname: "salonix-booking-reminders", active: true },
        { jobname: "salonix-expire-pending", active: true },
      ]);

      const fixture = await setupSalon({
        label: "int15-cron",
        settings: { booking_mode: "manual" },
      });
      const customer = await createCustomer("int15-cron");
      const booking = await bookOk(customer.client, {
        salonId: fixture.salon.id,
        serviceIds: [nth(fixture.services, 0).id],
        startAt: at(localDate(2), "10:00"),
      });
      await makePendingOverdue(booking.id);

      const deadline = Date.now() + 150_000;
      let status = (await bookingState(booking.id)).status;
      while (status === "pending" && Date.now() < deadline) {
        await sleep(3_000);
        status = (await bookingState(booking.id)).status;
      }
      expect(status).toBe("expired");
      expect((await eventsOf(booking.id)).at(-1)).toMatchObject({
        from_status: "pending",
        to_status: "expired",
        actor_kind: "system",
        actor_id: null,
      });
    },
  );
});

describe("INT-06 service CRUD; soft delete keeps history (bookings)", () => {
  it("INT-06 repricing or soft-deleting a service keeps booking snapshots; the deleted service is no longer offered", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "int06-history",
      services: [{ name: "Coupe", priceMinor: 8_000 }],
      settings: { booking_mode: "automatic" },
    });
    const service = nth(fixture.services, 0);
    const customer = await createCustomer("int06-history");
    const booking = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [service.id],
      startAt: at(day, "10:00"),
    });
    expect(booking.total_price_minor).toBe(8_000);

    const owner = fixture.owner.client;
    await owner
      .from("services")
      .update({ name: "Coupe premium", price_minor: 9_500 })
      .eq("id", service.id);
    await owner
      .from("services")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", service.id);

    const snapshot = await customer.client
      .from("booking_services")
      .select("service_id, service_name, price_minor")
      .eq("booking_id", booking.id);
    expect(snapshot.data).toEqual([
      { service_id: service.id, service_name: "Coupe", price_minor: 8_000 },
    ]);
    const kept = await customer.client
      .from("bookings")
      .select("total_price_minor, status")
      .eq("id", booking.id)
      .single();
    expect(kept.data).toEqual({ total_price_minor: 8_000, status: "confirmed" });

    // Gone from the public catalogue and from booking, still visible to members.
    const publicView = await anonClient().from("services").select("id").eq("id", service.id);
    expect(publicView.data).toEqual([]);
    const memberView = await owner.from("services").select("id").eq("id", service.id);
    expect(memberView.data).toEqual([{ id: service.id }]);
    const other = await createCustomer("int06-history-other");
    expectRpcError(
      await createBooking(other.client, {
        salonId: fixture.salon.id,
        serviceIds: [service.id],
        startAt: at(day, "11:00"),
      }),
      "SERVICE_NOT_AVAILABLE",
      "deleted service",
    );
  });
});
