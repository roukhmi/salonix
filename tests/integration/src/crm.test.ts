import { describe, expect, it } from "vitest";
import { bookOk, salonBookOk } from "./helpers/booking";
import { sql } from "./helpers/db";
import { createCustomer, loginOf, nth, setupSalon } from "./helpers/salon";
import { accessToken, adminClient, errorCode, rest } from "./helpers/supabase";
import { at, localDate } from "./helpers/time";
import { clientProfile } from "./helpers/verify";

describe("INT-16 customer history / CRM rows", () => {
  it("INT-16 bookings create one client profile per salon and customer, with a contact snapshot", async () => {
    const day = localDate(2);
    const first = await setupSalon({ label: "int16-a", settings: { booking_mode: "automatic" } });
    const second = await setupSalon({ label: "int16-b", settings: { booking_mode: "automatic" } });
    const customer = await createCustomer("int16-customer", "Leila Amrani");
    await customer.client.from("profiles").update({ phone: "+212661234567" }).eq("id", customer.id);
    const book = (fixture: typeof first, time: string) =>
      bookOk(customer.client, {
        salonId: fixture.salon.id,
        serviceIds: [nth(fixture.services, 0).id],
        startAt: at(day, time),
      });

    const b1 = await book(first, "10:00");
    const b2 = await book(first, "12:00");
    const b3 = await book(second, "15:00");
    expect(b2.client_profile_id).toBe(b1.client_profile_id);
    expect(b3.client_profile_id).not.toBe(b1.client_profile_id);

    expect(await clientProfile(b1.client_profile_id)).toEqual({
      id: b1.client_profile_id,
      customer_id: customer.id,
      display_name: "Leila Amrani",
      phone: "+212661234567",
      email: customer.email,
      first_visit_at: null,
      last_visit_at: null,
    });
    const perSalon = await sql<{ salon_id: string; n: number }>(
      `select salon_id::text as salon_id, count(*)::int as n
         from public.client_salon_profiles where customer_id = $1
        group by salon_id order by salon_id`,
      [customer.id],
    );
    const bySalon = (a: { salon_id: string }, b: { salon_id: string }) =>
      a.salon_id < b.salon_id ? -1 : 1;
    expect([...perSalon].sort(bySalon)).toEqual(
      [
        { salon_id: first.salon.id, n: 1 },
        { salon_id: second.salon.id, n: 1 },
      ].sort(bySalon),
    );

    // Without a full name the snapshot falls back to the e-mail's local part.
    const nameless = await createCustomer("int16-nameless", "");
    const b4 = await bookOk(nameless.client, {
      salonId: first.salon.id,
      serviceIds: [nth(first.services, 0).id],
      startAt: at(day, "14:00"),
    });
    const fallback = await clientProfile(b4.client_profile_id);
    expect(fallback.display_name).toBe(nameless.email.split("@")[0]);
    expect(fallback.phone).toBeNull();
  });

  it("INT-16 walk-ins reuse the salon's client profile with the same phone; without a phone each walk-in is new", async () => {
    const yesterday = localDate(-1);
    const fixture = await setupSalon({
      label: "int16-walkin",
      settings: { booking_mode: "automatic" },
    });
    const owner = fixture.owner.client;
    const walkIn = (time: string, clientName: string, clientPhone?: string) =>
      salonBookOk(owner, {
        salonId: fixture.salon.id,
        serviceIds: [nth(fixture.services, 0).id],
        startAt: at(yesterday, time),
        staffId: nth(fixture.staff, 0).id,
        clientName,
        clientPhone,
      });

    const w1 = await walkIn("10:00", "Ahmed", "+212600000101");
    const w2 = await walkIn("11:00", "Ahmed B.", "+212600000101");
    expect(w2.client_profile_id).toBe(w1.client_profile_id);
    // The reused profile keeps its name (contract §9.7).
    expect(await clientProfile(w1.client_profile_id)).toMatchObject({
      customer_id: null,
      display_name: "Ahmed",
      phone: "+212600000101",
    });

    const w3 = await walkIn("12:00", "Passage");
    const w4 = await walkIn("13:00", "Passage");
    expect(w3.client_profile_id).not.toBe(w4.client_profile_id);
    expect(await clientProfile(w3.client_profile_id)).toMatchObject({
      customer_id: null,
      display_name: "Passage",
      phone: null,
    });
  });

  it("INT-16 members maintain the salon's CRM record; customers and other salons never see it", async () => {
    const fixture = await setupSalon({
      label: "int16-crm",
      staff: [{ name: "Staff", account: true }],
      managers: 1,
      settings: { booking_mode: "automatic" },
    });
    const other = await setupSalon({ label: "int16-crm-other" });
    const customer = await createCustomer("int16-crm-customer", "Nora Client");
    const booking = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(localDate(2), "10:00"),
    });
    const profileId = booking.client_profile_id;
    const staff = loginOf(nth(fixture.staff, 0));
    const manager = nth(fixture.managers, 0);

    const notes = await staff.client
      .from("client_salon_profiles")
      .update({ notes: "Allergie à l'ammoniaque", preferences: { coffee: "sans sucre" } })
      .eq("id", profileId)
      .select("notes, preferences")
      .single();
    expect(notes.error).toBeNull();
    expect(notes.data).toEqual({
      notes: "Allergie à l'ammoniaque",
      preferences: { coffee: "sans sucre" },
    });
    const contact = await manager.client
      .from("client_salon_profiles")
      .update({ display_name: "Nora A.", phone: "+212662000000", email: "nora@example.test" })
      .eq("id", profileId)
      .select("display_name, phone, email")
      .single();
    expect(contact.data).toEqual({
      display_name: "Nora A.",
      phone: "+212662000000",
      email: "nora@example.test",
    });

    for (const patch of [
      { customer_id: staff.id },
      { salon_id: other.salon.id },
      { first_visit_at: new Date().toISOString() },
      { last_visit_at: new Date().toISOString() },
    ]) {
      const result = await fixture.owner.client
        .from("client_salon_profiles")
        .update(patch)
        .eq("id", profileId);
      expect(result.error?.code, JSON.stringify(patch)).toBe("42501");
    }

    // Profiles are created by the booking RPCs only (contract §3 grants: no insert/delete).
    const token = await accessToken(fixture.owner.client);
    const insert = await rest("client_salon_profiles", {
      method: "POST",
      token,
      body: { salon_id: fixture.salon.id, display_name: "Fantôme" },
    });
    expect(errorCode(insert.body)).toBe("42501");
    const remove = await rest(`client_salon_profiles?id=eq.${profileId}`, {
      method: "DELETE",
      token,
    });
    expect(errorCode(remove.body)).toBe("42501");

    const customerView = await customer.client.from("client_salon_profiles").select("id");
    expect(customerView.error).toBeNull();
    expect(customerView.data).toEqual([]);
    const otherView = await other.owner.client
      .from("client_salon_profiles")
      .select("id")
      .eq("id", profileId);
    expect(otherView.data).toEqual([]);
    const otherUpdate = await other.owner.client
      .from("client_salon_profiles")
      .update({ notes: "piraté" })
      .eq("id", profileId)
      .select("id");
    expect(otherUpdate.data).toEqual([]);

    const { data: unchanged } = await adminClient()
      .from("client_salon_profiles")
      .select("notes, customer_id")
      .eq("id", profileId)
      .single();
    expect(unchanged).toEqual({ notes: "Allergie à l'ammoniaque", customer_id: customer.id });
  });

  it("INT-16 service history: members write notes, the customer reads only shared rows, only owner/manager delete", async () => {
    const fixture = await setupSalon({
      label: "int16-history",
      staff: [{ name: "Coiffeur", account: true }],
      managers: 1,
      settings: { booking_mode: "automatic" },
    });
    const other = await setupSalon({ label: "int16-history-other" });
    const customer = await createCustomer("int16-history-customer");
    const stranger = await createCustomer("int16-history-stranger");
    const booking = await bookOk(customer.client, {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      startAt: at(localDate(2), "10:00"),
    });
    const member = nth(fixture.staff, 0);
    const staff = loginOf(member);
    const manager = nth(fixture.managers, 0);
    const row = (notes: string, shared: boolean) => ({
      salon_id: fixture.salon.id,
      client_profile_id: booking.client_profile_id,
      booking_id: booking.id,
      staff_id: member.id,
      notes,
      shared_with_client: shared,
    });

    const privateNote = await staff.client
      .from("client_service_history")
      .insert(row("Dégradé n°1 sur les côtés, 3 cm dessus", false))
      .select("id, created_by, shared_with_client")
      .single();
    expect(privateNote.error).toBeNull();
    expect(privateNote.data).toMatchObject({ created_by: staff.id, shared_with_client: false });
    const sharedNote = await manager.client
      .from("client_service_history")
      .insert(row("Soin kératine conseillé dans 6 semaines", true))
      .select("id")
      .single();
    expect(sharedNote.error).toBeNull();
    const privateId = privateNote.data?.id ?? "";
    const sharedId = sharedNote.data?.id ?? "";

    const customerView = await customer.client.from("client_service_history").select("id, notes");
    expect(customerView.data).toEqual([
      { id: sharedId, notes: "Soin kératine conseillé dans 6 semaines" },
    ]);
    for (const [who, client] of [
      ["another customer", stranger.client],
      ["another salon's owner", other.owner.client],
    ] as const) {
      const view = await client
        .from("client_service_history")
        .select("id")
        .in("id", [privateId, sharedId]);
      expect(view.data, who).toEqual([]);
    }

    const foreignInsert = await other.owner.client
      .from("client_service_history")
      .insert(row("Intrus", false));
    expect(foreignInsert.error?.code).toBe("42501");
    const customerInsert = await customer.client
      .from("client_service_history")
      .insert(row("Moi", true));
    expect(customerInsert.error?.code).toBe("42501");
    // A history row cannot point at another salon's client profile.
    const crossProfile = await other.owner.client.from("client_service_history").insert({
      salon_id: other.salon.id,
      client_profile_id: booking.client_profile_id,
      notes: "Mauvais salon",
    });
    expect(crossProfile.error?.code).toBe("23503");

    const edit = await staff.client
      .from("client_service_history")
      .update({ notes: "Dégradé n°2", shared_with_client: true })
      .eq("id", privateId)
      .select("notes, shared_with_client")
      .single();
    expect(edit.data).toEqual({ notes: "Dégradé n°2", shared_with_client: true });
    for (const patch of [
      { salon_id: other.salon.id },
      { client_profile_id: crypto.randomUUID() },
    ]) {
      const result = await staff.client
        .from("client_service_history")
        .update(patch)
        .eq("id", privateId);
      expect(result.error?.code, JSON.stringify(patch)).toBe("42501");
    }
    // Now shared: the customer sees both.
    const both = await customer.client.from("client_service_history").select("id");
    expect(both.data?.map((r) => r.id).sort()).toEqual([privateId, sharedId].sort());

    const staffDelete = await staff.client
      .from("client_service_history")
      .delete()
      .eq("id", privateId)
      .select("id");
    expect(staffDelete.error).toBeNull();
    expect(staffDelete.data).toEqual([]);
    const managerDelete = await manager.client
      .from("client_service_history")
      .delete()
      .eq("id", privateId)
      .select("id");
    expect(managerDelete.data).toEqual([{ id: privateId }]);
  });
});
