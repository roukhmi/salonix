import { describe, expect, it } from "vitest";
import { expectRpcError, slotsOk, startsFor } from "./helpers/booking";
import { sql } from "./helpers/db";
import {
  addHours,
  addMember,
  addService,
  addStaff,
  assign,
  createCustomer,
  nth,
  publish,
  setupSalon,
} from "./helpers/salon";
import {
  accessToken,
  adminClient,
  anonClient,
  createConfirmedUser,
  createSalon,
  errorCode,
  rest,
} from "./helpers/supabase";
import { addDays, at, isoWeekday, localDate } from "./helpers/time";

/** A draft salon with an owner, a manager, a staff login and an outsider (all real sessions). */
async function salonWithRoles(label: string) {
  const owner = await createConfirmedUser({ label: `${label}-owner`, accountType: "business" });
  const manager = await createConfirmedUser({ label: `${label}-manager` });
  const stylist = await createConfirmedUser({ label: `${label}-stylist`, fullName: "Youssef" });
  const outsider = await createConfirmedUser({ label: `${label}-outsider` });
  const salon = await createSalon(owner.client);
  await addMember(owner.client, salon.id, manager.id, "manager");
  await addMember(owner.client, salon.id, stylist.id, "staff");
  return { owner, manager, stylist, outsider, salon };
}

describe("INT-05 staff CRUD by owner and manager; the staff role cannot", () => {
  it("INT-05 owner and manager create, read, update, soft-delete and delete staff rows", async () => {
    const { owner, manager, stylist, salon } = await salonWithRoles("int05");

    const linked = await owner.client
      .from("staff")
      .insert({ salon_id: salon.id, display_name: "Youssef", user_id: stylist.id, sort_order: 1 })
      .select()
      .single();
    expect(linked.error).toBeNull();
    expect(linked.data).toMatchObject({
      salon_id: salon.id,
      display_name: "Youssef",
      user_id: stylist.id,
      is_bookable: true,
      is_active: true,
      sort_order: 1,
      deleted_at: null,
    });

    const chair = await manager.client
      .from("staff")
      .insert({ salon_id: salon.id, display_name: "Fauteuil 2" })
      .select()
      .single();
    expect(chair.error).toBeNull();
    expect(chair.data?.user_id).toBeNull();
    if (!linked.data || !chair.data) return;

    const renamed = await manager.client
      .from("staff")
      .update({ display_name: "Youssef B.", bio: "Coloriste", is_bookable: false })
      .eq("id", linked.data.id)
      .select("display_name, bio, is_bookable")
      .single();
    expect(renamed.error).toBeNull();
    expect(renamed.data).toEqual({
      display_name: "Youssef B.",
      bio: "Coloriste",
      is_bookable: false,
    });

    // Soft delete keeps the row (bookings keep pointing at it); members still read it.
    const softDeleted = await owner.client
      .from("staff")
      .update({ deleted_at: new Date().toISOString(), is_active: false })
      .eq("id", chair.data.id)
      .select("id, deleted_at, is_active")
      .single();
    expect(softDeleted.error).toBeNull();
    expect(softDeleted.data?.deleted_at).not.toBeNull();
    expect(softDeleted.data?.is_active).toBe(false);

    const memberView = await stylist.client
      .from("staff")
      .select("id")
      .eq("salon_id", salon.id)
      .order("sort_order");
    expect(memberView.error).toBeNull();
    expect(memberView.data?.map((row) => row.id).sort()).toEqual(
      [linked.data.id, chair.data.id].sort(),
    );

    const removed = await owner.client.from("staff").delete().eq("id", chair.data.id).select("id");
    expect(removed.error).toBeNull();
    expect(removed.data).toEqual([{ id: chair.data.id }]);
    const after = await owner.client.from("staff").select("id").eq("salon_id", salon.id);
    expect(after.data).toEqual([{ id: linked.data.id }]);
  });

  it("INT-05 the staff role and outsiders cannot create, change or delete staff; protected columns are refused", async () => {
    const { owner, stylist, outsider, salon } = await salonWithRoles("int05-deny");
    const member = await addStaff(owner.client, salon.id, { name: "Samira" });

    for (const [who, client] of [
      ["staff role", stylist.client],
      ["outsider", outsider.client],
    ] as const) {
      const insert = await client
        .from("staff")
        .insert({ salon_id: salon.id, display_name: `Intrus ${who}` });
      expect(insert.error?.code, who).toBe("42501");

      const update = await client
        .from("staff")
        .update({ display_name: "Piraté" })
        .eq("id", member.id)
        .select("id");
      expect(update.error, who).toBeNull();
      expect(update.data, who).toEqual([]);

      const remove = await client.from("staff").delete().eq("id", member.id).select("id");
      expect(remove.error, who).toBeNull();
      expect(remove.data, who).toEqual([]);
    }

    // A draft salon's staff is invisible to outsiders.
    const outsiderView = await outsider.client.from("staff").select("id").eq("salon_id", salon.id);
    expect(outsiderView.data).toEqual([]);

    // Column grants: ids, salon moves and timestamps are never client-controlled.
    for (const patch of [
      { id: crypto.randomUUID() },
      { salon_id: crypto.randomUUID() },
      { created_at: "2020-01-01T00:00:00Z" },
    ]) {
      const result = await owner.client.from("staff").update(patch).eq("id", member.id);
      expect(result.error?.code, JSON.stringify(patch)).toBe("42501");
    }

    // A login must belong to a member of the same salon (composite FK).
    const strangerLogin = await owner.client
      .from("staff")
      .insert({ salon_id: salon.id, display_name: "Inconnu", user_id: outsider.id });
    expect(strangerLogin.error?.code).toBe("23503");

    const empty = await owner.client.from("staff").insert({ salon_id: salon.id, display_name: "" });
    expect(empty.error?.code).toBe("23514");

    const { data: unchanged } = await adminClient()
      .from("staff")
      .select("display_name, deleted_at")
      .eq("id", member.id)
      .single();
    expect(unchanged).toEqual({ display_name: "Samira", deleted_at: null });
  });
});

describe("INT-06 service CRUD; soft delete keeps history", () => {
  it("INT-06 owner and manager create, update, soft-delete and delete services with valid prices", async () => {
    const { owner, manager, stylist, salon } = await salonWithRoles("int06");

    const fixed = await owner.client
      .from("services")
      .insert({
        salon_id: salon.id,
        name: "Coupe homme",
        price_type: "fixed",
        price_minor: 8_000,
        duration_minutes: 30,
        buffer_minutes: 5,
      })
      .select()
      .single();
    expect(fixed.error).toBeNull();
    expect(fixed.data).toMatchObject({
      name: "Coupe homme",
      price_type: "fixed",
      price_minor: 8_000,
      currency: "MAD",
      duration_minutes: 30,
      buffer_minutes: 5,
      booking_mode_override: null,
      is_active: true,
      deleted_at: null,
    });

    const startingAt = await manager.client
      .from("services")
      .insert({
        salon_id: salon.id,
        name: "Kératine",
        price_type: "starting_at",
        price_minor: 45_000,
        duration_minutes: 120,
        booking_mode_override: "manual",
      })
      .select("price_type, price_minor, booking_mode_override")
      .single();
    expect(startingAt.error).toBeNull();
    expect(startingAt.data).toEqual({
      price_type: "starting_at",
      price_minor: 45_000,
      booking_mode_override: "manual",
    });

    const onRequest = await owner.client
      .from("services")
      .insert({
        salon_id: salon.id,
        name: "Coiffure mariée",
        price_type: "on_request",
        price_minor: null,
        duration_minutes: 180,
      })
      .select("id, price_minor")
      .single();
    expect(onRequest.error).toBeNull();
    expect(onRequest.data?.price_minor).toBeNull();
    if (!fixed.data || !onRequest.data) return;

    const invalid = [
      { name: "Sans prix", price_type: "fixed" as const, price_minor: null, duration_minutes: 30 },
      {
        name: "Prix caché",
        price_type: "on_request" as const,
        price_minor: 100,
        duration_minutes: 30,
      },
      { name: "Négatif", price_type: "fixed" as const, price_minor: -1, duration_minutes: 30 },
      { name: "Trop court", price_type: "fixed" as const, price_minor: 100, duration_minutes: 4 },
      { name: "Trop long", price_type: "fixed" as const, price_minor: 100, duration_minutes: 721 },
      {
        name: "Pause",
        price_type: "fixed" as const,
        price_minor: 100,
        duration_minutes: 30,
        buffer_minutes: 241,
      },
      { name: "", price_type: "fixed" as const, price_minor: 100, duration_minutes: 30 },
    ];
    for (const row of invalid) {
      const result = await owner.client.from("services").insert({ salon_id: salon.id, ...row });
      expect(result.error?.code, JSON.stringify(row)).toBe("23514");
    }

    const repriced = await manager.client
      .from("services")
      .update({ price_minor: 9_000, duration_minutes: 45 })
      .eq("id", fixed.data.id)
      .select("price_minor, duration_minutes")
      .single();
    expect(repriced.data).toEqual({ price_minor: 9_000, duration_minutes: 45 });

    const soft = await owner.client
      .from("services")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", fixed.data.id)
      .select("deleted_at")
      .single();
    expect(soft.error).toBeNull();
    expect(soft.data?.deleted_at).not.toBeNull();

    // Members still see the soft-deleted service (history points at it).
    const staffView = await stylist.client.from("services").select("id").eq("id", fixed.data.id);
    expect(staffView.data).toEqual([{ id: fixed.data.id }]);

    const hard = await owner.client
      .from("services")
      .delete()
      .eq("id", onRequest.data.id)
      .select("id");
    expect(hard.data).toEqual([{ id: onRequest.data.id }]);
  });

  it("INT-06 the staff role and outsiders cannot create, change or delete services", async () => {
    const { owner, stylist, outsider, salon } = await salonWithRoles("int06-deny");
    const service = await addService(owner.client, salon.id, { name: "Barbe", priceMinor: 5_000 });

    for (const [who, client] of [
      ["staff role", stylist.client],
      ["outsider", outsider.client],
    ] as const) {
      const insert = await client.from("services").insert({
        salon_id: salon.id,
        name: "Intrus",
        price_minor: 1,
        duration_minutes: 30,
      });
      expect(insert.error?.code, who).toBe("42501");

      const update = await client
        .from("services")
        .update({ price_minor: 1 })
        .eq("id", service.id)
        .select("id");
      expect(update.data, who).toEqual([]);

      const remove = await client.from("services").delete().eq("id", service.id).select("id");
      expect(remove.data, who).toEqual([]);
    }

    for (const patch of [{ salon_id: crypto.randomUUID() }, { id: crypto.randomUUID() }]) {
      const result = await owner.client.from("services").update(patch).eq("id", service.id);
      expect(result.error?.code, JSON.stringify(patch)).toBe("42501");
    }

    const { data } = await adminClient()
      .from("services")
      .select("price_minor, deleted_at")
      .eq("id", service.id)
      .single();
    expect(data).toEqual({ price_minor: 5_000, deleted_at: null });
  });
});

describe("INT-07 staff-service assignment (same salon only)", () => {
  it("INT-07 owner and manager link and unlink staff and services of their salon; links are never updated", async () => {
    const { owner, manager, stylist, salon } = await salonWithRoles("int07");
    const member = await addStaff(owner.client, salon.id, { name: "Hamza" });
    const cut = await addService(owner.client, salon.id, { name: "Coupe" });
    const beard = await addService(owner.client, salon.id, { name: "Barbe" });

    const link = await owner.client
      .from("staff_services")
      .insert({ salon_id: salon.id, staff_id: member.id, service_id: cut.id })
      .select()
      .single();
    expect(link.error).toBeNull();
    expect(link.data).toEqual({ salon_id: salon.id, staff_id: member.id, service_id: cut.id });

    const byManager = await manager.client
      .from("staff_services")
      .insert({ salon_id: salon.id, staff_id: member.id, service_id: beard.id });
    expect(byManager.error).toBeNull();

    const duplicate = await owner.client
      .from("staff_services")
      .insert({ salon_id: salon.id, staff_id: member.id, service_id: cut.id });
    expect(duplicate.error?.code).toBe("23505");

    const update = await owner.client
      .from("staff_services")
      .update({ service_id: beard.id })
      .eq("staff_id", member.id)
      .eq("service_id", cut.id);
    expect(update.error?.code).toBe("42501");

    // The staff role reads the links but cannot change them.
    const staffRead = await stylist.client
      .from("staff_services")
      .select("service_id")
      .eq("staff_id", member.id);
    expect(staffRead.data?.map((row) => row.service_id).sort()).toEqual([cut.id, beard.id].sort());
    const staffInsert = await stylist.client
      .from("staff_services")
      .insert({ salon_id: salon.id, staff_id: member.id, service_id: cut.id });
    expect(staffInsert.error?.code).toBe("42501");
    const staffDelete = await stylist.client
      .from("staff_services")
      .delete()
      .eq("staff_id", member.id)
      .select("service_id");
    expect(staffDelete.data).toEqual([]);

    const unlink = await manager.client
      .from("staff_services")
      .delete()
      .eq("staff_id", member.id)
      .eq("service_id", beard.id)
      .select("service_id");
    expect(unlink.data).toEqual([{ service_id: beard.id }]);
  });

  it("INT-07 a link can never join two salons, even for an owner of both", async () => {
    const owner = await createConfirmedUser({ label: "int07-two", accountType: "business" });
    const other = await createConfirmedUser({ label: "int07-other", accountType: "business" });
    const salonA = await createSalon(owner.client, { name: "Salon Un" });
    const salonB = await createSalon(owner.client, { name: "Salon Deux" });
    const foreign = await createSalon(other.client, { name: "Salon Tiers" });
    const staffA = await addStaff(owner.client, salonA.id, { name: "Staff A" });
    const serviceB = await addService(owner.client, salonB.id, { name: "Service B" });
    const foreignService = await addService(other.client, foreign.id, { name: "Service C" });

    for (const salonId of [salonA.id, salonB.id]) {
      const crossed = await owner.client
        .from("staff_services")
        .insert({ salon_id: salonId, staff_id: staffA.id, service_id: serviceB.id });
      expect(crossed.error?.code, salonId).toBe("23503");
    }

    const intoForeign = await owner.client
      .from("staff_services")
      .insert({ salon_id: foreign.id, staff_id: staffA.id, service_id: foreignService.id });
    expect(intoForeign.error?.code).toBe("42501");

    const { data } = await adminClient()
      .from("staff_services")
      .select("staff_id")
      .eq("staff_id", staffA.id);
    expect(data).toEqual([]);
  });

  it("INT-07 publish_salon requires hours and an active service performed by an active bookable staff member", async () => {
    const { owner, manager, stylist, outsider, salon } = await salonWithRoles("int07-publish");
    const missing = (detail: string | undefined) =>
      (detail ?? "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
        .sort();

    const empty = await owner.client.rpc("publish_salon", { p_salon_id: salon.id });
    expectRpcError(empty, "SALON_INCOMPLETE", "nothing configured");
    expect(missing(empty.error?.details)).toEqual(["hours", "services", "staff"]);

    await addHours(owner.client, salon.id, [{ weekday: 1, opensAt: "09:00", closesAt: "18:00" }]);
    const noCatalogue = await owner.client.rpc("publish_salon", { p_salon_id: salon.id });
    expectRpcError(noCatalogue, "SALON_INCOMPLETE", "hours only");
    expect(missing(noCatalogue.error?.details)).toEqual(["services", "staff"]);

    const member = await addStaff(owner.client, salon.id, { name: "Nadia" });
    const service = await addService(owner.client, salon.id, { name: "Brushing" });
    const unlinked = await owner.client.rpc("publish_salon", { p_salon_id: salon.id });
    expectRpcError(unlinked, "SALON_INCOMPLETE", "service not performed by anyone");
    expect(missing(unlinked.error?.details)).not.toContain("hours");
    expect(missing(unlinked.error?.details).length).toBeGreaterThan(0);

    await assign(owner.client, salon.id, member.id, service.id);

    // Only the owner or a manager may publish.
    for (const [who, client] of [
      ["staff role", stylist.client],
      ["outsider", outsider.client],
    ] as const) {
      expectRpcError(
        await client.rpc("publish_salon", { p_salon_id: salon.id }),
        "NOT_AUTHORIZED",
        who,
      );
    }
    const anon = await anonClient().rpc("publish_salon", { p_salon_id: salon.id });
    expect(anon.error?.code).toBe("42501");

    const published = await manager.client.rpc("publish_salon", { p_salon_id: salon.id });
    expect(published.error).toBeNull();
    expect(published.data?.status).toBe("published");
    const publishedAt = published.data?.published_at;
    expect(publishedAt).toBeTruthy();

    // Idempotent; published_at is kept across unpublish/publish.
    const again = await owner.client.rpc("publish_salon", { p_salon_id: salon.id });
    expect(again.data?.published_at).toBe(publishedAt);
    const unpublished = await owner.client.rpc("unpublish_salon", { p_salon_id: salon.id });
    expect(unpublished.error).toBeNull();
    expect(unpublished.data?.status).toBe("draft");
    expectRpcError(
      await stylist.client.rpc("unpublish_salon", { p_salon_id: salon.id }),
      "NOT_AUTHORIZED",
      "staff unpublish",
    );
    const republished = await owner.client.rpc("publish_salon", { p_salon_id: salon.id });
    expect(republished.data?.status).toBe("published");
    expect(republished.data?.published_at).toBe(publishedAt);

    const audit = await adminClient()
      .from("audit_logs")
      .select("action")
      .eq("entity_id", salon.id)
      .in("action", ["salon.published", "salon.unpublished"]);
    // publish, (idempotent publish: no row), unpublish, publish again — contract §9.9.
    const actions = (audit.data ?? []).map((row) => row.action);
    expect(actions.filter((action) => action === "salon.published")).toHaveLength(2);
    expect(actions.filter((action) => action === "salon.unpublished")).toHaveLength(1);

    // An inactive staff member no longer counts.
    await owner.client.rpc("unpublish_salon", { p_salon_id: salon.id });
    await owner.client.from("staff").update({ is_active: false }).eq("id", member.id);
    expectRpcError(
      await owner.client.rpc("publish_salon", { p_salon_id: salon.id }),
      "SALON_INCOMPLETE",
      "inactive staff",
    );
  });

  it("INT-07 a suspended salon cannot be published (SALON_SUSPENDED); non-members still get NOT_AUTHORIZED", async () => {
    const fixture = await setupSalon({ label: "int07-suspended", publish: false });
    const outsider = await createCustomer("int07-suspended-outsider");
    // Trusted setup: admin moderation RPCs arrive in Phase 6.
    await sql(
      `update public.salons set status = 'suspended', suspended_at = now(), suspension_reason = 'test' where id = $1`,
      [fixture.salon.id],
    );
    expectRpcError(
      await fixture.owner.client.rpc("publish_salon", { p_salon_id: fixture.salon.id }),
      "SALON_SUSPENDED",
      "owner publish",
    );
    expectRpcError(
      await fixture.owner.client.rpc("unpublish_salon", { p_salon_id: fixture.salon.id }),
      "SALON_SUSPENDED",
      "owner unpublish",
    );
    expectRpcError(
      await outsider.client.rpc("publish_salon", { p_salon_id: fixture.salon.id }),
      "NOT_AUTHORIZED",
      "outsider",
    );
  });
});

describe("INT-08 working hours CRUD", () => {
  it("INT-08 salon hours: split shifts, overlap and range checks, manager edits, owner deletes", async () => {
    const { owner, manager, stylist, outsider, salon } = await salonWithRoles("int08");

    const shifts = await owner.client
      .from("salon_hours")
      .insert([
        { salon_id: salon.id, weekday: 5, opens_at: "09:00", closes_at: "12:30" },
        { salon_id: salon.id, weekday: 5, opens_at: "14:30", closes_at: "20:00" },
      ])
      .select("id, weekday, opens_at, closes_at")
      .order("opens_at");
    expect(shifts.error).toBeNull();
    expect(shifts.data?.map((row) => [row.opens_at, row.closes_at])).toEqual([
      ["09:00:00", "12:30:00"],
      ["14:30:00", "20:00:00"],
    ]);
    const lunch = shifts.data?.[0];
    if (!lunch) return;

    const overlap = await owner.client
      .from("salon_hours")
      .insert({ salon_id: salon.id, weekday: 5, opens_at: "12:00", closes_at: "15:00" });
    expect(overlap.error?.code).toBe("23P01");

    for (const row of [
      { weekday: 1, opens_at: "18:00", closes_at: "09:00" },
      { weekday: 1, opens_at: "09:00", closes_at: "09:00" },
      { weekday: 0, opens_at: "09:00", closes_at: "18:00" },
      { weekday: 8, opens_at: "09:00", closes_at: "18:00" },
    ]) {
      const result = await owner.client.from("salon_hours").insert({ salon_id: salon.id, ...row });
      expect(result.error?.code, JSON.stringify(row)).toBe("23514");
    }

    const edited = await manager.client
      .from("salon_hours")
      .update({ closes_at: "13:00" })
      .eq("id", lunch.id)
      .select("closes_at")
      .single();
    expect(edited.data).toEqual({ closes_at: "13:00:00" });

    for (const [who, client] of [
      ["staff role", stylist.client],
      ["outsider", outsider.client],
    ] as const) {
      const insert = await client
        .from("salon_hours")
        .insert({ salon_id: salon.id, weekday: 6, opens_at: "09:00", closes_at: "10:00" });
      expect(insert.error?.code, who).toBe("42501");
      const update = await client
        .from("salon_hours")
        .update({ opens_at: "05:00" })
        .eq("id", lunch.id)
        .select("id");
      expect(update.data, who).toEqual([]);
      const remove = await client.from("salon_hours").delete().eq("id", lunch.id).select("id");
      expect(remove.data, who).toEqual([]);
    }
    const staffRead = await stylist.client
      .from("salon_hours")
      .select("id")
      .eq("salon_id", salon.id);
    expect(staffRead.data).toHaveLength(2);

    const moved = await owner.client
      .from("salon_hours")
      .update({ salon_id: crypto.randomUUID() })
      .eq("id", lunch.id);
    expect(moved.error?.code).toBe("42501");

    const removed = await owner.client.from("salon_hours").delete().eq("id", lunch.id).select("id");
    expect(removed.data).toEqual([{ id: lunch.id }]);

    // Hours of a draft salon are not public.
    const anonView = await anonClient().from("salon_hours").select("id").eq("salon_id", salon.id);
    expect(anonView.data).toEqual([]);
  });

  it("INT-08 staff hours: same salon only, overlap and range checks; the staff role cannot set its own hours", async () => {
    const { owner, manager, stylist, salon } = await salonWithRoles("int08-staff");
    const member = await addStaff(owner.client, salon.id, { name: "Youssef", userId: stylist.id });
    const otherOwner = await createConfirmedUser({ label: "int08-other" });
    const otherSalon = await createSalon(otherOwner.client);
    const foreignStaff = await addStaff(otherOwner.client, otherSalon.id, { name: "Ailleurs" });

    const hours = await owner.client
      .from("staff_hours")
      .insert({
        salon_id: salon.id,
        staff_id: member.id,
        weekday: 2,
        starts_at: "10:00",
        ends_at: "14:00",
      })
      .select("id, starts_at, ends_at")
      .single();
    expect(hours.error).toBeNull();
    expect(hours.data).toMatchObject({ starts_at: "10:00:00", ends_at: "14:00:00" });
    if (!hours.data) return;

    const overlap = await manager.client.from("staff_hours").insert({
      salon_id: salon.id,
      staff_id: member.id,
      weekday: 2,
      starts_at: "13:00",
      ends_at: "16:00",
    });
    expect(overlap.error?.code).toBe("23P01");

    const backwards = await owner.client.from("staff_hours").insert({
      salon_id: salon.id,
      staff_id: member.id,
      weekday: 3,
      starts_at: "16:00",
      ends_at: "10:00",
    });
    expect(backwards.error?.code).toBe("23514");

    const crossSalon = await owner.client.from("staff_hours").insert({
      salon_id: salon.id,
      staff_id: foreignStaff.id,
      weekday: 2,
      starts_at: "10:00",
      ends_at: "12:00",
    });
    expect(crossSalon.error?.code).toBe("23503");

    const selfService = await stylist.client.from("staff_hours").insert({
      salon_id: salon.id,
      staff_id: member.id,
      weekday: 4,
      starts_at: "10:00",
      ends_at: "12:00",
    });
    expect(selfService.error?.code).toBe("42501");
    const selfEdit = await stylist.client
      .from("staff_hours")
      .update({ ends_at: "20:00" })
      .eq("id", hours.data.id)
      .select("id");
    expect(selfEdit.data).toEqual([]);

    const edited = await manager.client
      .from("staff_hours")
      .update({ starts_at: "09:30" })
      .eq("id", hours.data.id)
      .select("starts_at")
      .single();
    expect(edited.data).toEqual({ starts_at: "09:30:00" });

    const removed = await owner.client
      .from("staff_hours")
      .delete()
      .eq("id", hours.data.id)
      .select("id");
    expect(removed.data).toEqual([{ id: hours.data.id }]);
  });

  it("INT-08 availability follows salon split shifts intersected with staff hours", async () => {
    const day = localDate(3);
    const weekday = isoWeekday(day);
    const fixture = await setupSalon({
      label: "int08-slots",
      staff: [{ name: "Toute la journée" }, { name: "Matin" }, { name: "Autre jour" }],
      services: [{ name: "Coupe", durationMinutes: 30 }],
      hours: [
        { weekday, opensAt: "09:00", closesAt: "12:00" },
        { weekday, opensAt: "14:00", closesAt: "16:00" },
      ],
      settings: { slot_interval_minutes: 30, booking_mode: "automatic" },
      publish: false,
    });
    const morning = nth(fixture.staff, 1);
    const hours = await fixture.owner.client.from("staff_hours").insert({
      salon_id: fixture.salon.id,
      staff_id: morning.id,
      weekday,
      starts_at: "10:00",
      ends_at: "15:00",
    });
    expect(hours.error).toBeNull();
    const otherDay = nth(fixture.staff, 2);
    const otherDayHours = await fixture.owner.client.from("staff_hours").insert({
      salon_id: fixture.salon.id,
      staff_id: otherDay.id,
      weekday: (weekday % 7) + 1,
      starts_at: "09:00",
      ends_at: "16:00",
    });
    expect(otherDayHours.error).toBeNull();
    await publish(fixture.owner.client, fixture.salon.id);

    const slots = await slotsOk(anonClient(), {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      localDate: day,
    });
    const times = (staffId: string) =>
      startsFor(slots, staffId).map((start) => new Date(start).toISOString());
    const expected = (list: string[]) => list.map((time) => at(day, time).toISOString());

    expect(times(nth(fixture.staff, 0).id)).toEqual(
      expected([
        "09:00",
        "09:30",
        "10:00",
        "10:30",
        "11:00",
        "11:30",
        "14:00",
        "14:30",
        "15:00",
        "15:30",
      ]),
    );
    // Staff hours 10:00–15:00 ∩ salon hours (09:00–12:00, 14:00–16:00).
    expect(times(morning.id)).toEqual(
      expected(["10:00", "10:30", "11:00", "11:30", "14:00", "14:30"]),
    );
    // Hours on other weekdays only: off that day (no fallback to the salon's hours).
    expect(times(otherDay.id)).toEqual([]);

    // The next day has no hours at all.
    const closed = await slotsOk(anonClient(), {
      salonId: fixture.salon.id,
      serviceIds: [nth(fixture.services, 0).id],
      localDate: addDays(day, 1),
    });
    expect(closed).toEqual([]);
  });
});

describe("INT-09 availability exceptions CRUD", () => {
  it("INT-09 owner and manager create, edit and delete every exception kind; checks hold", async () => {
    const { owner, manager, stylist, outsider, salon } = await salonWithRoles("int09");
    const member = await addStaff(owner.client, salon.id, { name: "Imane", userId: stylist.id });
    const otherOwner = await createConfirmedUser({ label: "int09-other" });
    const otherSalon = await createSalon(otherOwner.client);
    const foreignStaff = await addStaff(otherOwner.client, otherSalon.id, { name: "Ailleurs" });
    const day = localDate(5);

    const created = await owner.client
      .from("availability_exceptions")
      .insert([
        {
          salon_id: salon.id,
          kind: "closure",
          starts_at: at(day, "00:00").toISOString(),
          ends_at: at(addDays(day, 1), "00:00").toISOString(),
          note: "Aïd",
        },
        {
          salon_id: salon.id,
          staff_id: member.id,
          kind: "time_off",
          starts_at: at(addDays(day, 1), "09:00").toISOString(),
          ends_at: at(addDays(day, 1), "13:00").toISOString(),
        },
        {
          salon_id: salon.id,
          staff_id: member.id,
          kind: "break",
          starts_at: at(addDays(day, 2), "13:00").toISOString(),
          ends_at: at(addDays(day, 2), "14:00").toISOString(),
        },
        {
          salon_id: salon.id,
          kind: "extra_hours",
          starts_at: at(addDays(day, 3), "19:00").toISOString(),
          ends_at: at(addDays(day, 3), "22:00").toISOString(),
          note: "Veille de fête",
        },
      ])
      .select("id, kind, created_by");
    expect(created.error).toBeNull();
    expect(created.data?.map((row) => row.kind)).toEqual([
      "closure",
      "time_off",
      "break",
      "extra_hours",
    ]);
    expect(new Set(created.data?.map((row) => row.created_by))).toEqual(new Set([owner.id]));
    const timeOff = created.data?.[1];
    if (!timeOff) return;

    const byManager = await manager.client
      .from("availability_exceptions")
      .update({
        note: "Congé",
        ends_at: at(addDays(day, 1), "14:00").toISOString(),
      })
      .eq("id", timeOff.id)
      .select("note, ends_at")
      .single();
    expect(byManager.error).toBeNull();
    expect(byManager.data?.note).toBe("Congé");
    expect(new Date(byManager.data?.ends_at ?? 0).toISOString()).toBe(
      at(addDays(day, 1), "14:00").toISOString(),
    );

    const backwards = await owner.client.from("availability_exceptions").insert({
      salon_id: salon.id,
      kind: "closure",
      starts_at: at(day, "12:00").toISOString(),
      ends_at: at(day, "11:00").toISOString(),
    });
    expect(backwards.error?.code).toBe("23514");
    const longNote = await owner.client.from("availability_exceptions").insert({
      salon_id: salon.id,
      kind: "break",
      starts_at: at(day, "12:00").toISOString(),
      ends_at: at(day, "13:00").toISOString(),
      note: "x".repeat(301),
    });
    expect(longNote.error?.code).toBe("23514");
    const crossSalon = await owner.client.from("availability_exceptions").insert({
      salon_id: salon.id,
      staff_id: foreignStaff.id,
      kind: "time_off",
      starts_at: at(day, "12:00").toISOString(),
      ends_at: at(day, "13:00").toISOString(),
    });
    expect(crossSalon.error?.code).toBe("23503");

    // Staff role: reads its salon's exceptions, never writes them.
    const staffRead = await stylist.client
      .from("availability_exceptions")
      .select("id")
      .eq("salon_id", salon.id);
    expect(staffRead.data).toHaveLength(4);
    const staffInsert = await stylist.client.from("availability_exceptions").insert({
      salon_id: salon.id,
      staff_id: member.id,
      kind: "time_off",
      starts_at: at(day, "09:00").toISOString(),
      ends_at: at(day, "10:00").toISOString(),
    });
    expect(staffInsert.error?.code).toBe("42501");
    const staffUpdate = await stylist.client
      .from("availability_exceptions")
      .update({ note: "piraté" })
      .eq("id", timeOff.id)
      .select("id");
    expect(staffUpdate.data).toEqual([]);
    const staffDelete = await stylist.client
      .from("availability_exceptions")
      .delete()
      .eq("id", timeOff.id)
      .select("id");
    expect(staffDelete.data).toEqual([]);

    // Customers and anon never read exceptions (slots come from the RPC).
    const outsiderRead = await outsider.client
      .from("availability_exceptions")
      .select("id")
      .eq("salon_id", salon.id);
    expect(outsiderRead.data).toEqual([]);
    const anonRead = await rest(`availability_exceptions?salon_id=eq.${salon.id}&select=id`);
    expect([401, 403]).toContain(anonRead.status);
    expect(errorCode(anonRead.body)).toBe("42501");

    const createdByForged = await rest("availability_exceptions", {
      method: "POST",
      token: await accessToken(owner.client),
      body: {
        salon_id: salon.id,
        kind: "closure",
        starts_at: at(day, "09:00").toISOString(),
        ends_at: at(day, "10:00").toISOString(),
        created_by: outsider.id,
      },
    });
    expect(errorCode(createdByForged.body)).toBe("42501");

    const removed = await owner.client
      .from("availability_exceptions")
      .delete()
      .eq("id", timeOff.id)
      .select("id");
    expect(removed.data).toEqual([{ id: timeOff.id }]);
  });

  it("INT-09 closures, time off, breaks and extra hours change the offered slots", async () => {
    const day = localDate(4);
    const fixture = await setupSalon({
      label: "int09-slots",
      staff: [{ name: "Ali" }, { name: "Badr" }],
      services: [{ name: "Coupe", durationMinutes: 60 }],
      settings: { slot_interval_minutes: 60, booking_mode: "automatic" },
    });
    const [ali, badr] = [nth(fixture.staff, 0), nth(fixture.staff, 1)];
    const service = nth(fixture.services, 0);
    const owner = fixture.owner.client;
    const query = { salonId: fixture.salon.id, serviceIds: [service.id], localDate: day };
    const hoursOf = (list: string[]) => list.map((time) => at(day, time).toISOString());
    const allDay = hoursOf([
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
    ]);

    const before = await slotsOk(anonClient(), query);
    expect(startsFor(before, ali.id)).toEqual(allDay);
    expect(startsFor(before, badr.id)).toEqual(allDay);

    const insert = (row: {
      kind: "closure" | "time_off" | "break" | "extra_hours";
      staff_id?: string;
      from: string;
      to: string;
    }) =>
      owner
        .from("availability_exceptions")
        .insert({
          salon_id: fixture.salon.id,
          staff_id: row.staff_id ?? null,
          kind: row.kind,
          starts_at: at(day, row.from).toISOString(),
          ends_at: at(day, row.to).toISOString(),
        })
        .select("id")
        .single();

    const timeOff = await insert({
      kind: "time_off",
      staff_id: ali.id,
      from: "09:00",
      to: "12:00",
    });
    const lunch = await insert({ kind: "break", staff_id: badr.id, from: "13:00", to: "14:00" });
    const extra = await insert({
      kind: "extra_hours",
      staff_id: badr.id,
      from: "19:00",
      to: "21:00",
    });
    expect([timeOff.error, lunch.error, extra.error]).toEqual([null, null, null]);

    const changed = await slotsOk(anonClient(), query);
    expect(startsFor(changed, ali.id)).toEqual(
      allDay.filter((s) => !hoursOf(["09:00", "10:00", "11:00"]).includes(s)),
    );
    expect(startsFor(changed, badr.id)).toEqual([
      ...allDay.filter((s) => s !== at(day, "13:00").toISOString()),
      ...hoursOf(["19:00", "20:00"]),
    ]);

    const closure = await insert({ kind: "closure", from: "00:00", to: "23:59" });
    expect(closure.error).toBeNull();
    expect(await slotsOk(anonClient(), query)).toEqual([]);

    const reopened = await owner
      .from("availability_exceptions")
      .delete()
      .in("id", [closure.data?.id ?? "", timeOff.data?.id ?? ""])
      .select("id");
    expect(reopened.data).toHaveLength(2);
    const after = await slotsOk(anonClient(), query);
    expect(startsFor(after, ali.id)).toEqual(allDay);
  });
});
