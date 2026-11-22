import { describe, expect, it } from "vitest";
import {
  adminClient,
  anonClient,
  cityId,
  createConfirmedUser,
  createSalon,
  rest,
  salonCategoryId,
  errorCode,
  uniqueSuffix,
} from "./helpers/supabase";

describe("INT-04 salon creation via RPC + owner membership", () => {
  it("INT-04 create_salon returns a draft salon owned by the caller, with its categories", async () => {
    const owner = await createConfirmedUser({ label: "int04-owner", accountType: "business" });
    const categories = [
      await salonCategoryId("hair-salon"),
      await salonCategoryId("beauty-institute"),
    ];

    const { data: salon, error } = await owner.client.rpc("create_salon", {
      p_name: "  Salon Atlas Beauté  ",
      p_audience: "women",
      p_city_id: await cityId("casablanca"),
      p_category_ids: categories,
    });
    expect(error).toBeNull();
    expect(salon).toMatchObject({
      name: "Salon Atlas Beauté",
      audience: "women",
      status: "draft",
      is_verified: false,
      created_by: owner.id,
      booking_mode: "manual",
      timezone: "Africa/Casablanca",
    });
    expect(salon?.slug).toMatch(/^salon-atlas-beaute-[0-9a-f]{6}$/);
    if (!salon) return;

    const members = await owner.client
      .from("salon_members")
      .select("user_id, role")
      .eq("salon_id", salon.id);
    expect(members.error).toBeNull();
    expect(members.data).toEqual([{ user_id: owner.id, role: "owner" }]);

    const visible = await owner.client.from("salons").select("id, status").eq("id", salon.id);
    expect(visible.data).toEqual([{ id: salon.id, status: "draft" }]);

    const links = await owner.client
      .from("salon_category_links")
      .select("category_id")
      .eq("salon_id", salon.id);
    expect(links.data?.map((row) => row.category_id).sort()).toEqual([...categories].sort());
  });

  it("INT-04 invalid input returns the documented error codes", async () => {
    const owner = await createConfirmedUser({ label: "int04-errors" });
    const rabat = await cityId("rabat");
    const fes = await cityId("fes");
    const hairSalon = await salonCategoryId("hair-salon");

    // A neighborhood of Fès created by trusted setup (tests never rely on seed data).
    const { data: neighborhood, error: setupError } = await adminClient()
      .from("neighborhoods")
      .insert({
        city_id: fes,
        slug: `int-${uniqueSuffix()}`,
        name_fr: "Quartier test",
        name_ar: "حي تجريبي",
        name_en: "Test district",
      })
      .select("id")
      .single();
    expect(setupError).toBeNull();
    if (!neighborhood) return;

    const call = (args: {
      p_name?: string;
      p_city_id?: string;
      p_category_ids?: string[];
      p_neighborhood_id?: string;
    }) =>
      owner.client.rpc("create_salon", {
        p_name: args.p_name ?? "Salon Valide",
        p_audience: "unisex",
        p_city_id: args.p_city_id ?? rabat,
        p_category_ids: args.p_category_ids ?? [hairSalon],
        ...(args.p_neighborhood_id ? { p_neighborhood_id: args.p_neighborhood_id } : {}),
      });

    const cases = [
      { args: { p_name: " x " }, code: "PT422", message: "INVALID_NAME", status: 422 },
      { args: { p_name: "x".repeat(121) }, code: "PT422", message: "INVALID_NAME", status: 422 },
      {
        args: { p_city_id: crypto.randomUUID() },
        code: "PT422",
        message: "INVALID_CITY",
        status: 422,
      },
      { args: { p_category_ids: [] }, code: "PT422", message: "INVALID_CATEGORY", status: 422 },
      {
        args: { p_category_ids: [crypto.randomUUID()] },
        code: "PT422",
        message: "INVALID_CATEGORY",
        status: 422,
      },
      {
        args: { p_neighborhood_id: neighborhood.id },
        code: "PT422",
        message: "INVALID_NEIGHBORHOOD",
        status: 422,
      },
    ];
    for (const { args, code, message, status } of cases) {
      const result = await call(args);
      expect(result.error?.code, JSON.stringify(args)).toBe(code);
      expect(result.error?.message, JSON.stringify(args)).toBe(message);
      expect(result.status, JSON.stringify(args)).toBe(status);
    }

    const ok = await call({ p_city_id: fes, p_neighborhood_id: neighborhood.id });
    expect(ok.error).toBeNull();
    expect(ok.data?.neighborhood_id).toBe(neighborhood.id);
  });

  it("INT-04 a user can own at most 5 salons (6th → SALON_LIMIT_REACHED, HTTP 429)", async () => {
    const owner = await createConfirmedUser({ label: "int04-limit" });
    for (let n = 1; n <= 5; n += 1) {
      await createSalon(owner.client, { name: `Salon Limite ${n}` });
    }
    const sixth = await owner.client.rpc("create_salon", {
      p_name: "Salon Limite 6",
      p_audience: "men",
      p_city_id: await cityId("tanger"),
      p_category_ids: [await salonCategoryId("barbershop")],
    });
    expect(sixth.error?.code).toBe("PT429");
    expect(sixth.error?.message).toBe("SALON_LIMIT_REACHED");
    expect(sixth.status).toBe(429);

    const owned = await owner.client.from("salon_members").select("salon_id").eq("role", "owner");
    expect(owned.data).toHaveLength(5);
  });

  it("INT-04 anon cannot call create_salon", async () => {
    const { data, error } = await anonClient().rpc("create_salon", {
      p_name: "Salon Anonyme",
      p_audience: "unisex",
      p_city_id: await cityId("rabat"),
      p_category_ids: [await salonCategoryId("hair-salon")],
    });
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
});

describe("SEC-01 salon A cannot read salon B's private data (Phase 1 tables)", () => {
  it("SEC-01 owner A cannot read B's members or availability exceptions, nor update B; anon cannot read drafts", async () => {
    const ownerA = await createConfirmedUser({ label: "sec01-a", accountType: "business" });
    const ownerB = await createConfirmedUser({ label: "sec01-b", accountType: "business" });
    const salonA = await createSalon(ownerA.client, { name: "Salon Alpha" });
    const salonB = await createSalon(ownerB.client, { name: "Salon Beta" });

    // Owner B records a private closure for salon B (direct insert, allowed for owners).
    const closure = await ownerB.client
      .from("availability_exceptions")
      .insert({
        salon_id: salonB.id,
        kind: "closure",
        starts_at: "2026-12-24T00:00:00Z",
        ends_at: "2026-12-26T00:00:00Z",
        note: "Fermeture privée",
      })
      .select("id, created_by")
      .single();
    expect(closure.error).toBeNull();
    expect(closure.data?.created_by).toBe(ownerB.id);

    // Owner A sees nothing of salon B.
    const members = await ownerA.client
      .from("salon_members")
      .select("id")
      .eq("salon_id", salonB.id);
    expect(members.error).toBeNull();
    expect(members.data).toEqual([]);

    const exceptions = await ownerA.client
      .from("availability_exceptions")
      .select("id")
      .eq("salon_id", salonB.id);
    expect(exceptions.error).toBeNull();
    expect(exceptions.data).toEqual([]);

    const draftB = await ownerA.client.from("salons").select("id").eq("id", salonB.id);
    expect(draftB.data).toEqual([]);

    const update = await ownerA.client
      .from("salons")
      .update({ description: "Modifié par A" })
      .eq("id", salonB.id)
      .select("id");
    expect(update.error).toBeNull();
    expect(update.data).toEqual([]);

    // Owner A cannot write into salon B either.
    const foreignException = await ownerA.client.from("availability_exceptions").insert({
      salon_id: salonB.id,
      kind: "closure",
      starts_at: "2026-12-30T00:00:00Z",
      ends_at: "2026-12-31T00:00:00Z",
    });
    expect(foreignException.error?.code).toBe("42501");

    const foreignStaff = await ownerA.client
      .from("staff")
      .insert({ salon_id: salonB.id, display_name: "Intrus" });
    expect(foreignStaff.error?.code).toBe("42501");

    const { data: stillB } = await adminClient()
      .from("salons")
      .select("description")
      .eq("id", salonB.id)
      .single();
    expect(stillB?.description).toBeNull();

    // Owner A still sees its own salon.
    const ownA = await ownerA.client.from("salons").select("id").eq("id", salonA.id);
    expect(ownA.data).toEqual([{ id: salonA.id }]);

    // Anon reads published salons only.
    const anon = anonClient();
    const drafts = await anon.from("salons").select("id").in("id", [salonA.id, salonB.id]);
    expect(drafts.error).toBeNull();
    expect(drafts.data).toEqual([]);

    const publish = await adminClient()
      .from("salons")
      .update({ status: "published", published_at: new Date().toISOString() })
      .eq("id", salonB.id);
    expect(publish.error).toBeNull();

    const published = await anon.from("salons").select("id").in("id", [salonA.id, salonB.id]);
    expect(published.data).toEqual([{ id: salonB.id }]);

    // Publishing B does not expose its private exceptions or members.
    const anonExceptions = await rest(`availability_exceptions?salon_id=eq.${salonB.id}&select=id`);
    expect([401, 403]).toContain(anonExceptions.status);
    expect(errorCode(anonExceptions.body)).toBe("42501");

    const anonMembers = await rest(`salon_members?salon_id=eq.${salonB.id}&select=id`);
    expect([401, 403]).toContain(anonMembers.status);
    expect(errorCode(anonMembers.body)).toBe("42501");

    const customerExceptions = await ownerA.client
      .from("availability_exceptions")
      .select("id")
      .eq("salon_id", salonB.id);
    expect(customerExceptions.data).toEqual([]);
  });
});
