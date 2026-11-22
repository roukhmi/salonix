import { BOOKING_TRANSITIONS } from "@salonix/domain";
import { describe, expect, it } from "vitest";
import {
  bookOk,
  createBooking,
  createBookingArgs,
  createSalonBooking,
  expectRpcError,
  transition,
  transitionOk,
} from "./helpers/booking";
import { createCustomer, loginOf, nth, setupSalon } from "./helpers/salon";
import {
  accessToken,
  adminClient,
  anonClient,
  createConfirmedUser,
  errorCode,
  rest,
} from "./helpers/supabase";
import { at, localDate } from "./helpers/time";
import { bookingState } from "./helpers/verify";

/** Group H (Phase 2 scope): real sessions per role against bookings, CRM and engine RPCs. */

async function twoSalonsWithBooking(label: string) {
  const day = localDate(2);
  const a = await setupSalon({
    label: `${label}-a`,
    staff: [{ name: "Staff A", account: true }],
    managers: 1,
    settings: { booking_mode: "automatic" },
  });
  const b = await setupSalon({
    label: `${label}-b`,
    staff: [{ name: "Staff B", account: true }],
    settings: { booking_mode: "automatic" },
  });
  const customer = await createCustomer(`${label}-customer`, "Client B");
  const booking = await bookOk(customer.client, {
    salonId: b.salon.id,
    serviceIds: [nth(b.services, 0).id],
    startAt: at(day, "10:00"),
  });
  return { a, b, customer, booking, day };
}

describe("SEC-01 salon A cannot read salon B's private data (Phase 2 tables)", () => {
  it("SEC-01 members of A see none of B's client profiles, service history, exceptions or members", async () => {
    const { a, b, booking, day } = await twoSalonsWithBooking("sec01p2");
    const history = await b.owner.client
      .from("client_service_history")
      .insert({
        salon_id: b.salon.id,
        client_profile_id: booking.client_profile_id,
        booking_id: booking.id,
        notes: "Coloration 6.1",
      })
      .select("id")
      .single();
    expect(history.error).toBeNull();
    const closure = await b.owner.client.from("availability_exceptions").insert({
      salon_id: b.salon.id,
      kind: "closure",
      starts_at: at(day, "13:00").toISOString(),
      ends_at: at(day, "14:00").toISOString(),
    });
    expect(closure.error).toBeNull();

    for (const [who, client] of [
      ["owner A", a.owner.client],
      ["manager A", nth(a.managers, 0).client],
      ["staff A", loginOf(nth(a.staff, 0)).client],
    ] as const) {
      const reads = await Promise.all([
        client.from("client_salon_profiles").select("id").eq("salon_id", b.salon.id),
        client.from("client_service_history").select("id").eq("salon_id", b.salon.id),
        client.from("availability_exceptions").select("id").eq("salon_id", b.salon.id),
        client.from("salon_members").select("id").eq("salon_id", b.salon.id),
      ]);
      for (const [index, result] of reads.entries()) {
        expect(result.error, `${who} #${index}`).toBeNull();
        expect(result.data, `${who} #${index}`).toEqual([]);
      }
    }

    // Positive control: B's owner sees them.
    const own = await b.owner.client
      .from("client_service_history")
      .select("id")
      .eq("salon_id", b.salon.id);
    expect(own.data).toEqual([{ id: history.data?.id }]);
  });
});

describe("SEC-02 salon A cannot modify salon B's services, staff, hours or bookings", () => {
  it("SEC-02 direct writes and RPCs aimed at B by A's owner change nothing", async () => {
    const { a, b, booking, day } = await twoSalonsWithBooking("sec02");
    const ownerA = a.owner.client;
    const serviceB = nth(b.services, 0);
    const staffB = nth(b.staff, 0);

    const updates = await Promise.all([
      ownerA.from("services").update({ price_minor: 1 }).eq("id", serviceB.id).select("id"),
      ownerA.from("services").delete().eq("id", serviceB.id).select("id"),
      ownerA.from("staff").update({ display_name: "Piraté" }).eq("id", staffB.id).select("id"),
      ownerA.from("staff").delete().eq("id", staffB.id).select("id"),
      ownerA
        .from("salon_hours")
        .update({ opens_at: "03:00" })
        .eq("salon_id", b.salon.id)
        .select("id"),
      ownerA.from("salon_hours").delete().eq("salon_id", b.salon.id).select("id"),
      ownerA.from("staff_services").delete().eq("salon_id", b.salon.id).select("staff_id"),
      ownerA
        .from("client_salon_profiles")
        .update({ notes: "piraté" })
        .eq("id", booking.client_profile_id)
        .select("id"),
      ownerA
        .from("salons")
        .update({ booking_mode: "manual", min_lead_time_minutes: 0 })
        .eq("id", b.salon.id)
        .select("id"),
    ]);
    for (const [index, result] of updates.entries()) {
      expect(result.error, `#${index}`).toBeNull();
      expect(result.data, `#${index}`).toEqual([]);
    }

    const inserts = await Promise.all([
      ownerA.from("services").insert({
        salon_id: b.salon.id,
        name: "Intrus",
        price_minor: 1,
        duration_minutes: 30,
      }),
      ownerA.from("staff_hours").insert({
        salon_id: b.salon.id,
        staff_id: staffB.id,
        weekday: 1,
        starts_at: "01:00",
        ends_at: "02:00",
      }),
      ownerA
        .from("staff_services")
        .insert({ salon_id: b.salon.id, staff_id: staffB.id, service_id: serviceB.id }),
      ownerA.from("availability_exceptions").insert({
        salon_id: b.salon.id,
        kind: "closure",
        starts_at: at(day, "09:00").toISOString(),
        ends_at: at(day, "19:00").toISOString(),
      }),
      ownerA.from("client_service_history").insert({
        salon_id: b.salon.id,
        client_profile_id: booking.client_profile_id,
        notes: "Intrus",
      }),
    ]);
    for (const [index, result] of inserts.entries()) {
      expect(result.error?.code, `insert #${index}`).toBe("42501");
    }

    expectRpcError(
      await ownerA.rpc("unpublish_salon", { p_salon_id: b.salon.id }),
      "NOT_AUTHORIZED",
      "unpublish B",
    );
    expectRpcError(
      await ownerA.rpc("publish_salon", { p_salon_id: b.salon.id }),
      "NOT_AUTHORIZED",
      "publish B",
    );
    expectRpcError(
      await createSalonBooking(ownerA, {
        salonId: b.salon.id,
        serviceIds: [serviceB.id],
        startAt: at(day, "15:00"),
        staffId: staffB.id,
        clientName: "Faux client",
      }),
      "NOT_AUTHORIZED",
      "walk-in in B",
    );
    expectRpcError(
      await transition(ownerA, booking.id, "cancelled", "Sabotage"),
      "NOT_FOUND",
      "cancel B's booking",
    );

    const admin = adminClient();
    const [service, staff, salon, hours, state] = await Promise.all([
      admin.from("services").select("price_minor").eq("id", serviceB.id).single(),
      admin.from("staff").select("display_name").eq("id", staffB.id).single(),
      admin.from("salons").select("status, booking_mode").eq("id", b.salon.id).single(),
      admin.from("salon_hours").select("id").eq("salon_id", b.salon.id),
      bookingState(booking.id),
    ]);
    expect(service.data?.price_minor).toBe(serviceB.price_minor);
    expect(staff.data?.display_name).toBe(staffB.row.display_name);
    expect(salon.data).toEqual({ status: "published", booking_mode: "automatic" });
    expect(hours.data).toHaveLength(7);
    expect(state.status).toBe("confirmed");
  });
});

describe("SEC-03 salon A cannot view salon B's appointments", () => {
  it("SEC-03 bookings, lines and events of B are invisible to every role of A, even by id", async () => {
    const { a, b, booking } = await twoSalonsWithBooking("sec03");
    for (const [who, client] of [
      ["owner A", a.owner.client],
      ["manager A", nth(a.managers, 0).client],
      ["staff A", loginOf(nth(a.staff, 0)).client],
    ] as const) {
      const reads = await Promise.all([
        client.from("bookings").select("id").eq("id", booking.id),
        client.from("bookings").select("id").eq("salon_id", b.salon.id),
        client.from("booking_services").select("booking_id").eq("booking_id", booking.id),
        client.from("booking_events").select("id").eq("booking_id", booking.id),
      ]);
      for (const [index, result] of reads.entries()) {
        expect(result.error, `${who} #${index}`).toBeNull();
        expect(result.data, `${who} #${index}`).toEqual([]);
      }
      expectRpcError(await transition(client, booking.id, "completed"), "NOT_FOUND", who);
    }
    // B's own staff member sees the salon's appointments.
    const staffB = await loginOf(nth(b.staff, 0))
      .client.from("bookings")
      .select("id")
      .eq("id", booking.id);
    expect(staffB.data).toEqual([{ id: booking.id }]);
  });
});

describe("SEC-04 the staff role cannot perform manager/owner actions", () => {
  it("SEC-04 a staff member reads the salon's bookings but cannot approve, reject, cancel, publish, configure or enter walk-ins", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "sec04",
      staff: [{ name: "Employé", account: true }],
      services: [{ name: "Coupe" }, { name: "Sur demande", bookingModeOverride: "manual" }],
      settings: { booking_mode: "automatic" },
    });
    const member = nth(fixture.staff, 0);
    const staff = loginOf(member).client;
    const salonId = fixture.salon.id;
    const customer = await createCustomer("sec04-customer");
    const pending = await bookOk(customer.client, {
      salonId,
      serviceIds: [nth(fixture.services, 1).id],
      startAt: at(day, "10:00"),
      staffId: member.id,
    });
    const confirmed = await bookOk(customer.client, {
      salonId,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(day, "12:00"),
      staffId: member.id,
    });

    const visible = await staff.from("bookings").select("id").eq("salon_id", salonId);
    expect(visible.data?.map((row) => row.id).sort()).toEqual([pending.id, confirmed.id].sort());

    expectRpcError(await transition(staff, pending.id, "confirmed"), "NOT_AUTHORIZED", "approve");
    // Even asking for the current status is refused to plain staff (contract §9.8).
    expectRpcError(await transition(staff, pending.id, "pending"), "NOT_AUTHORIZED", "same status");
    expectRpcError(
      await transition(staff, pending.id, "rejected", "Non"),
      "NOT_AUTHORIZED",
      "reject",
    );
    expectRpcError(
      await transition(staff, confirmed.id, "cancelled", "Non"),
      "NOT_AUTHORIZED",
      "cancel",
    );
    expectRpcError(
      await staff.rpc("unpublish_salon", { p_salon_id: salonId }),
      "NOT_AUTHORIZED",
      "unpublish",
    );
    expectRpcError(
      await createSalonBooking(staff, {
        salonId,
        serviceIds: [nth(fixture.services, 0).id],
        startAt: at(day, "15:00"),
        staffId: member.id,
        clientName: "Ami",
      }),
      "NOT_AUTHORIZED",
      "walk-in",
    );

    const settings = await staff
      .from("salons")
      .update({ booking_mode: "manual" })
      .eq("id", salonId)
      .select("id");
    expect(settings.data).toEqual([]);
    const inserts = await Promise.all([
      staff.from("staff").insert({ salon_id: salonId, display_name: "Ami" }),
      staff
        .from("services")
        .insert({ salon_id: salonId, name: "Gratuit", price_minor: 0, duration_minutes: 30 }),
      staff.from("salon_hours").insert({
        salon_id: salonId,
        weekday: 1,
        opens_at: "05:00",
        closes_at: "06:00",
      }),
      staff.from("availability_exceptions").insert({
        salon_id: salonId,
        staff_id: member.id,
        kind: "time_off",
        starts_at: at(day, "09:00").toISOString(),
        ends_at: at(day, "19:00").toISOString(),
      }),
      staff
        .from("salon_members")
        .insert({ salon_id: salonId, user_id: customer.id, role: "staff" }),
    ]);
    for (const [index, result] of inserts.entries()) {
      expect(result.error?.code, `insert #${index}`).toBe("42501");
    }

    // History: staff write notes but only owner/manager delete.
    const note = await staff
      .from("client_service_history")
      .insert({ salon_id: salonId, client_profile_id: confirmed.client_profile_id, notes: "RAS" })
      .select("id")
      .single();
    expect(note.error).toBeNull();
    const remove = await staff
      .from("client_service_history")
      .delete()
      .eq("id", note.data?.id ?? "")
      .select("id");
    expect(remove.data).toEqual([]);

    expect((await bookingState(pending.id)).status).toBe("pending");
    expect((await bookingState(confirmed.id)).status).toBe("confirmed");
    const { data: salon } = await adminClient()
      .from("salons")
      .select("status, booking_mode")
      .eq("id", salonId)
      .single();
    expect(salon).toEqual({ status: "published", booking_mode: "automatic" });
  });
});

describe("SEC-05 customers cannot read other customers' bookings", () => {
  it("SEC-05 a customer sees only their own bookings, lines, events and notifications, and cannot act on others'", async () => {
    const fixture = await setupSalon({ label: "sec05", settings: { booking_mode: "automatic" } });
    const day = localDate(2);
    const alice = await createCustomer("sec05-alice", "Alice");
    const bob = await createCustomer("sec05-bob", "Bob");
    const request = (time: string) => ({
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(day, time),
    });
    const aliceBooking = await bookOk(alice.client, request("10:00"));
    const bobBooking = await bookOk(bob.client, request("11:00"));

    const reads = await Promise.all([
      bob.client.from("bookings").select("id"),
      bob.client.from("booking_services").select("booking_id"),
      bob.client.from("booking_events").select("booking_id"),
      bob.client.from("notifications").select("booking_id"),
    ]);
    for (const [index, result] of reads.entries()) {
      expect(result.error, `#${index}`).toBeNull();
      const ids = (result.data ?? []).map((row) => ("id" in row ? row.id : row.booking_id));
      expect(ids, `#${index}`).not.toContain(aliceBooking.id);
    }
    expect(reads[0]?.data).toEqual([{ id: bobBooking.id }]);
    const profiles = await bob.client.from("client_salon_profiles").select("id");
    expect(profiles.data).toEqual([]);

    expectRpcError(
      await transition(bob.client, aliceBooking.id, "cancelled"),
      "NOT_FOUND",
      "Bob cancelling Alice's booking",
    );
    expect((await bookingState(aliceBooking.id)).status).toBe("confirmed");

    for (const table of [
      "bookings",
      "booking_services",
      "booking_events",
      "client_salon_profiles",
    ]) {
      const anon = await rest(`${table}?select=*`);
      expect(errorCode(anon.body), `anon ${table}`).toBe("42501");
    }
  });
});

describe("SEC-06 non-admins cannot use admin paths or the delivery RPCs", () => {
  it("SEC-06 outbox RPCs are service-role only; private engine functions are not exposed; admin cancellation needs a platform role", async () => {
    const fixture = await setupSalon({
      label: "sec06p2",
      services: [{ name: "Coupe" }, { name: "Sur demande", bookingModeOverride: "manual" }],
      settings: { booking_mode: "automatic" },
    });
    const customer = await createCustomer("sec06p2-customer");
    const outsider = await createConfirmedUser({ label: "sec06p2-outsider" });
    const pending = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 1).id],
      startAt: at(localDate(2), "10:00"),
    });
    const token = await accessToken(outsider.client);
    const ownerToken = await accessToken(fixture.owner.client);

    for (const auth of [undefined, token, ownerToken]) {
      const claim = await rest("rpc/claim_notification_deliveries", {
        method: "POST",
        token: auth,
        body: { p_limit: 50 },
      });
      expect(errorCode(claim.body), "claim").toBe("42501");
      const complete = await rest("rpc/complete_notification_delivery", {
        method: "POST",
        token: auth,
        body: { p_delivery_id: 1, p_status: "sent" },
      });
      expect(errorCode(complete.body), "complete").toBe("42501");
    }
    for (const fn of ["expire_due_bookings", "enqueue_due_reminders", "notify_booking"]) {
      const call = await rest(`rpc/${fn}`, { method: "POST", token, body: {} });
      expect(call.status, fn).toBe(404);
      expect(errorCode(call.body), fn).toBe("PGRST202");
    }

    // The admin path of transition_booking: an outsider gets NOT_FOUND, the salon owner cannot
    // cancel a pending request (salon actors reject), only a platform admin can.
    expectRpcError(
      await transition(outsider.client, pending.id, "cancelled", "Fraude"),
      "NOT_FOUND",
      "outsider",
    );
    expectRpcError(
      await transition(fixture.owner.client, pending.id, "cancelled", "Fraude"),
      "INVALID_TRANSITION",
      "owner cancelling pending",
    );
    const outsiderView = await outsider.client.from("bookings").select("id").eq("id", pending.id);
    expect(outsiderView.data).toEqual([]);

    const grant = await adminClient()
      .from("platform_roles")
      .insert({ user_id: outsider.id, role: "admin" });
    expect(grant.error).toBeNull();
    const adminView = await outsider.client.from("bookings").select("id").eq("id", pending.id);
    expect(adminView.data).toEqual([{ id: pending.id }]);
    expect((await transitionOk(outsider.client, pending.id, "cancelled", "Fraude")).status).toBe(
      "cancelled",
    );
  });
});

describe("SEC-07 direct PostgREST calls cannot write bookings or their history", () => {
  it("SEC-07 insert/update/delete on bookings, lines, events, transitions and the outbox are refused for every key", async () => {
    const fixture = await setupSalon({ label: "sec07p2", settings: { booking_mode: "automatic" } });
    const customer = await createCustomer("sec07p2-customer");
    const booking = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(localDate(2), "10:00"),
    });
    const tokens = {
      anon: undefined,
      customer: await accessToken(customer.client),
      owner: await accessToken(fixture.owner.client),
    };
    const forgedBooking = {
      salon_id: fixture.salon.id,
      staff_id: booking.staff_id,
      client_profile_id: booking.client_profile_id,
      customer_id: customer.id,
      start_at: at(localDate(3), "10:00").toISOString(),
      end_at: at(localDate(3), "10:30").toISOString(),
      blocked_until: at(localDate(3), "10:30").toISOString(),
      status: "confirmed",
      booking_mode: "automatic",
      source: "marketplace_web",
      total_duration_minutes: 30,
    };

    for (const [who, token] of Object.entries(tokens)) {
      const attempts = [
        rest("bookings", { method: "POST", token, body: forgedBooking }),
        rest(`bookings?id=eq.${booking.id}`, {
          method: "PATCH",
          token,
          body: { status: "completed" },
        }),
        rest(`bookings?id=eq.${booking.id}`, {
          method: "PATCH",
          token,
          body: { total_price_minor: 0 },
        }),
        rest(`bookings?id=eq.${booking.id}`, { method: "DELETE", token }),
        rest("booking_services", {
          method: "POST",
          token,
          body: {
            booking_id: booking.id,
            position: 9,
            service_name: "Gratuit",
            price_type: "fixed",
          },
        }),
        rest(`booking_services?booking_id=eq.${booking.id}`, {
          method: "PATCH",
          token,
          body: { price_minor: 0 },
        }),
        rest("booking_events", {
          method: "POST",
          token,
          body: { booking_id: booking.id, to_status: "completed", actor_kind: "salon" },
        }),
        rest("booking_status_transitions", {
          method: "POST",
          token,
          body: { from_status: "cancelled", to_status: "confirmed", actor_kind: "customer" },
        }),
        rest("booking_status_transitions?from_status=eq.pending", { method: "DELETE", token }),
        rest("notification_deliveries", {
          method: "POST",
          token,
          body: { notification_id: crypto.randomUUID(), channel: "email" },
        }),
      ];
      for (const [index, response] of (await Promise.all(attempts)).entries()) {
        expect(errorCode(response.body), `${who} #${index}`).toBe("42501");
      }
    }

    const state = await bookingState(booking.id);
    expect(state.status).toBe("confirmed");
    const lines = await customer.client
      .from("booking_services")
      .select("price_minor")
      .eq("booking_id", booking.id);
    expect(lines.data).toEqual([{ price_minor: nth(fixture.services, 0).price_minor }]);

    // The transition table is public reference data, identical to the domain state machine.
    const transitions = await anonClient()
      .from("booking_status_transitions")
      .select("from_status, to_status, actor_kind");
    expect(transitions.error).toBeNull();
    const asKey = (from: string, to: string, actor: string) => `${from}>${to}:${actor}`;
    expect(
      (transitions.data ?? [])
        .map((row) => asKey(row.from_status, row.to_status, row.actor_kind))
        .sort(),
    ).toEqual(BOOKING_TRANSITIONS.map((t) => asKey(t.from, t.to, t.actor)).sort());
  });

  it("SEC-07 an unexpired token of a deleted user (hard or soft delete) is NOT_AUTHORIZED for the engine RPCs", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "sec07-deleted",
      settings: { booking_mode: "automatic" },
    });
    const request = (time: string) => ({
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(day, time),
    });

    // Hard delete: the JWT still verifies, but the user no longer exists.
    const gone = await createCustomer("sec07-gone");
    const goneBooking = await bookOk(gone.client, request("10:00"));
    expect((await adminClient().auth.admin.deleteUser(gone.id)).error).toBeNull();
    expectRpcError(
      await createBooking(gone.client, request("11:00")),
      "NOT_AUTHORIZED",
      "hard-deleted user creating",
    );
    expectRpcError(
      await transition(gone.client, goneBooking.id, "cancelled"),
      "NOT_AUTHORIZED",
      "hard-deleted user cancelling",
    );
    // The appointment stays, anonymised (rls-matrix §8).
    const kept = await adminClient()
      .from("bookings")
      .select("status, customer_id")
      .eq("id", goneBooking.id)
      .single();
    expect(kept.data).toEqual({ status: "confirmed", customer_id: null });

    // Soft delete keeps the auth row with deleted_at set: still refused.
    const soft = await createCustomer("sec07-soft");
    const softBooking = await bookOk(soft.client, request("12:00"));
    expect((await adminClient().auth.admin.deleteUser(soft.id, true)).error).toBeNull();
    expectRpcError(
      await createBooking(soft.client, request("13:00")),
      "NOT_AUTHORIZED",
      "soft-deleted user creating",
    );
    expectRpcError(
      await transition(soft.client, softBooking.id, "cancelled"),
      "NOT_AUTHORIZED",
      "soft-deleted user cancelling",
    );
    expect((await bookingState(softBooking.id)).status).toBe("confirmed");

    // A soft-deleted owner can no longer run the salon RPCs.
    const draft = await setupSalon({ label: "sec07-soft-owner", publish: false });
    expect((await adminClient().auth.admin.deleteUser(draft.owner.id, true)).error).toBeNull();
    expectRpcError(
      await draft.owner.client.rpc("publish_salon", { p_salon_id: draft.salon.id }),
      "NOT_AUTHORIZED",
      "soft-deleted owner publishing",
    );
    expectRpcError(
      await createSalonBooking(draft.owner.client, {
        salonId: draft.salon.id,
        serviceIds: [nth(draft.services, 0).id],
        startAt: at(day, "10:00"),
        staffId: nth(draft.staff, 0).id,
        clientName: "Client",
      }),
      "NOT_AUTHORIZED",
      "soft-deleted owner entering a walk-in",
    );
  });
});

describe("SEC-09 RPCs ignore spoofed ids, prices and statuses", () => {
  it("SEC-09 identity, price, duration and status come from the server; foreign ids and forged parameters are refused", async () => {
    const day = localDate(2);
    const fixture = await setupSalon({
      label: "sec09",
      services: [{ name: "Coupe", priceMinor: 12_000, durationMinutes: 40 }],
      settings: { booking_mode: "manual", slot_interval_minutes: 20 },
    });
    const other = await setupSalon({ label: "sec09-other" });
    const customer = await createCustomer("sec09-customer");
    const victim = await createCustomer("sec09-victim");
    const token = await accessToken(customer.client);
    const valid = {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(day, "10:00"),
      staffId: nth(fixture.staff, 0).id,
    };

    // Parameters outside the signature (status, price, customer id) cannot be passed at all.
    for (const forged of [
      { p_status: "confirmed" },
      { p_total_price_minor: 1 },
      { p_customer_id: victim.id },
      { p_created_by: victim.id },
    ]) {
      const response = await rest("rpc/create_booking", {
        method: "POST",
        token,
        body: { ...createBookingArgs(valid), ...forged },
      });
      expect(response.status, JSON.stringify(forged)).toBe(404);
      expect(errorCode(response.body), JSON.stringify(forged)).toBe("PGRST202");
    }

    // A mobile-source request in a manual salon is still pending; price and duration come from the
    // service; identity comes from the JWT.
    const booking = await bookOk(customer.client, { ...valid, source: "marketplace_mobile" });
    expect(booking).toMatchObject({
      status: "pending",
      source: "marketplace_mobile",
      customer_id: customer.id,
      created_by: customer.id,
      total_price_minor: 12_000,
      total_duration_minutes: 40,
    });

    // Foreign ids (at a time the customer has free: overlap is checked before the staff).
    const free = at(day, "12:00");
    expectRpcError(
      await createBooking(customer.client, {
        ...valid,
        startAt: free,
        staffId: nth(other.staff, 0).id,
      }),
      "STAFF_NOT_ELIGIBLE",
      "another salon's staff",
    );
    expectRpcError(
      await createBooking(customer.client, {
        ...valid,
        startAt: free,
        serviceIds: [nth(other.services, 0).id],
      }),
      "SERVICE_NOT_AVAILABLE",
      "another salon's service",
    );
    expectRpcError(
      await createSalonBooking(fixture.owner.client, {
        salonId: other.salon.id,
        serviceIds: [nth(other.services, 0).id],
        startAt: at(day, "12:00"),
        staffId: nth(other.staff, 0).id,
        clientName: "Faux",
      }),
      "NOT_AUTHORIZED",
      "walk-in in another salon",
    );
    expectRpcError(
      await createSalonBooking(fixture.owner.client, {
        salonId: fixture.salon.id,
        serviceIds: [nth(fixture.services, 0).id],
        startAt: at(day, "12:00"),
        staffId: nth(other.staff, 0).id,
        clientName: "Faux",
      }),
      "STAFF_NOT_ELIGIBLE",
      "own salon, foreign staff",
    );

    // Someone else's idempotency key never returns their booking.
    const theirs = await bookOk(victim.client, {
      ...valid,
      startAt: at(day, "14:00"),
      idempotencyKey: crypto.randomUUID(),
    });
    const replayAttempt = await createBooking(customer.client, {
      ...valid,
      startAt: at(day, "14:00"),
      idempotencyKey: theirs.idempotency_key,
    });
    expect(replayAttempt.data?.id).not.toBe(theirs.id);
    expectRpcError(replayAttempt, "SLOT_UNAVAILABLE", "victim's key");

    // Statuses only move along the state machine for the caller's actor kind.
    for (const status of ["confirmed", "expired", "rejected"] as const) {
      expectRpcError(
        await transition(customer.client, booking.id, status),
        "INVALID_TRANSITION",
        `customer → ${status}`,
      );
    }
    for (const status of ["expired"] as const) {
      expectRpcError(
        await transition(fixture.owner.client, booking.id, status),
        "INVALID_TRANSITION",
        `owner → ${status}`,
      );
    }
    expect((await bookingState(booking.id)).status).toBe("pending");

    // A media row cannot claim another uploader.
    const media = await rest("media", {
      method: "POST",
      token,
      body: {
        bucket: "private-media",
        object_path: `customers/${customer.id}/${crypto.randomUUID()}.png`,
        purpose: "booking_reference",
        booking_id: booking.id,
        salon_id: fixture.salon.id,
        mime_type: "image/png",
        size_bytes: 100,
        owner_id: victim.id,
      },
    });
    expect(errorCode(media.body)).toBe("42501");
  });
});
