import { describe, expect, it } from "vitest";
import {
  accessToken,
  adminClient,
  anonClient,
  cityId,
  createConfirmedUser,
  createSalon,
  errorCode,
  rest,
  salonCategoryId,
} from "./helpers/supabase";

describe("SEC-06 non-admins cannot write platform roles or read other users' roles", () => {
  it("SEC-06 platform_roles: no API writes, own row only; admins read more", async () => {
    const user = await createConfirmedUser({ label: "sec06-user" });
    const admin = await createConfirmedUser({ label: "sec06-admin" });

    const selfGrant = await user.client
      .from("platform_roles")
      .insert({ user_id: user.id, role: "admin" });
    expect(selfGrant.error?.code).toBe("42501");

    // Trusted setup grants the admin role (the documented SQL runbook path, here via the secret key).
    const grant = await adminClient()
      .from("platform_roles")
      .insert({ user_id: admin.id, role: "admin" });
    expect(grant.error).toBeNull();

    const othersRoles = await user.client.from("platform_roles").select("user_id, role");
    expect(othersRoles.error).toBeNull();
    expect(othersRoles.data).toEqual([]);

    const ownRole = await admin.client.from("platform_roles").select("user_id, role");
    expect(ownRole.data).toContainEqual({ user_id: admin.id, role: "admin" });

    // The admin reads any profile; the plain user still cannot.
    const adminReads = await admin.client.from("profiles").select("id").eq("id", user.id);
    expect(adminReads.data).toEqual([{ id: user.id }]);
    const userReads = await user.client.from("profiles").select("id").eq("id", admin.id);
    expect(userReads.data).toEqual([]);
  });

  it("SEC-06 only platform admins read audit logs", async () => {
    const owner = await createConfirmedUser({ label: "sec06-owner" });
    const admin = await createConfirmedUser({ label: "sec06-auditor" });
    const salon = await createSalon(owner.client);
    const grant = await adminClient()
      .from("platform_roles")
      .insert({ user_id: admin.id, role: "admin" });
    expect(grant.error).toBeNull();

    const ownerView = await owner.client.from("audit_logs").select("id").eq("entity_id", salon.id);
    expect(ownerView.error).toBeNull();
    expect(ownerView.data).toEqual([]);

    const adminView = await admin.client
      .from("audit_logs")
      .select("action, actor_id")
      .eq("entity_id", salon.id);
    expect(adminView.data).toEqual([{ action: "salon.created", actor_id: owner.id }]);
  });
});

describe("SEC-07 direct PostgREST calls with anon or user keys cannot bypass RLS or grants", () => {
  it("SEC-07 anon (publishable key only) cannot read private tables or call create_salon", async () => {
    for (const path of [
      "profiles?select=id",
      "audit_logs?select=id",
      "salon_members?select=id",
      "platform_roles?select=user_id",
      "availability_exceptions?select=id",
    ]) {
      const response = await rest(path);
      expect([401, 403], path).toContain(response.status);
      expect(errorCode(response.body), path).toBe("42501");
    }

    const insert = await rest("salons", {
      method: "POST",
      body: {
        slug: "anon-salon",
        name: "Anon",
        audience: "unisex",
        city_id: await cityId("rabat"),
      },
    });
    expect([401, 403]).toContain(insert.status);
    expect(errorCode(insert.body)).toBe("42501");

    const rpc = await rest("rpc/create_salon", {
      method: "POST",
      body: {
        p_name: "Anon",
        p_audience: "unisex",
        p_city_id: await cityId("rabat"),
        p_category_ids: [await salonCategoryId("hair-salon")],
      },
    });
    expect([401, 403]).toContain(rpc.status);
    expect(errorCode(rpc.body)).toBe("42501");
  });

  it("SEC-07 a signed-in user cannot insert salons directly or set protected columns", async () => {
    const owner = await createConfirmedUser({ label: "sec07-owner" });
    const salon = await createSalon(owner.client);
    const token = await accessToken(owner.client);

    const direct = await rest("salons", {
      method: "POST",
      token,
      body: {
        slug: "direct-insert",
        name: "Direct",
        audience: "unisex",
        city_id: await cityId("rabat"),
      },
    });
    expect(direct.status).toBe(403);
    expect(errorCode(direct.body)).toBe("42501");

    for (const patch of [
      { is_verified: true },
      { status: "published" as const },
      { slug: "owned-slug" },
      { created_by: null },
    ]) {
      const result = await owner.client.from("salons").update(patch).eq("id", salon.id);
      expect(result.error?.code, JSON.stringify(patch)).toBe("42501");
    }

    const memberInsert = await rest("salon_members", {
      method: "POST",
      token,
      body: { salon_id: salon.id, user_id: owner.id, role: "manager", id: crypto.randomUUID() },
    });
    expect(errorCode(memberInsert.body)).toBe("42501"); // id is not an insertable column

    const audit = await owner.client
      .from("audit_logs")
      .insert({ action: "salon.verified", entity_type: "salon", entity_id: salon.id });
    expect(audit.error?.code).toBe("42501");

    const { data: unchanged } = await adminClient()
      .from("salons")
      .select("is_verified, status, slug")
      .eq("id", salon.id)
      .single();
    expect(unchanged).toEqual({ is_verified: false, status: "draft", slug: salon.slug });
  });

  it("SEC-07 reference data is read-only for non-admins", async () => {
    const user = await createConfirmedUser({ label: "sec07-reference" });
    const regionBefore = await anonClient()
      .from("regions")
      .select("id, name_fr")
      .eq("code", "MA-06")
      .single();
    expect(regionBefore.error).toBeNull();

    const update = await user.client
      .from("regions")
      .update({ name_fr: "Région piratée" })
      .eq("code", "MA-06")
      .select("id");
    expect(update.error).toBeNull();
    expect(update.data).toEqual([]);

    const insert = await user.client.from("cities").insert({
      region_id: regionBefore.data?.id ?? "",
      slug: "ville-fantome",
      name_fr: "Ville fantôme",
      name_ar: "مدينة",
      name_en: "Ghost town",
    });
    expect(insert.error?.code).toBe("42501");

    const remove = await user.client
      .from("salon_categories")
      .delete()
      .eq("slug", "barbershop")
      .select("id");
    expect(remove.data).toEqual([]);

    const regionAfter = await anonClient()
      .from("regions")
      .select("name_fr")
      .eq("code", "MA-06")
      .single();
    expect(regionAfter.data?.name_fr).toBe("Casablanca-Settat");
  });

  it("SEC-07 the private schema and its functions are not exposed", async () => {
    const user = await createConfirmedUser({ label: "sec07-private" });
    const token = await accessToken(user.client);

    const helper = await rest("rpc/write_audit_log", {
      method: "POST",
      token,
      body: {
        p_action: "salon.verified",
        p_entity_type: "salon",
        p_entity_id: null,
        p_salon_id: null,
      },
    });
    expect(helper.status).toBe(404);
    expect(errorCode(helper.body)).toBe("PGRST202");

    const isAdmin = await rest("rpc/is_platform_admin", { method: "POST", token, body: {} });
    expect(isAdmin.status).toBe(404);

    const schema = await rest("timerange", { token, headers: { "Accept-Profile": "private" } });
    expect(schema.status).toBe(406);
    expect(errorCode(schema.body)).toBe("PGRST106");
  });

  it("SEC-07 a tampered JWT is rejected", async () => {
    const victim = await createConfirmedUser({ label: "sec07-victim" });
    const attacker = await createConfirmedUser({ label: "sec07-attacker" });
    const [header, payload, signature] = (await accessToken(attacker.client)).split(".");
    const claims = JSON.parse(Buffer.from(payload ?? "", "base64url").toString("utf8")) as Record<
      string,
      unknown
    >;
    const forgedPayload = Buffer.from(JSON.stringify({ ...claims, sub: victim.id })).toString(
      "base64url",
    );
    const forged = `${header}.${forgedPayload}.${signature}`;

    const response = await rest(`profiles?id=eq.${victim.id}&select=id`, { token: forged });
    expect(response.status).toBe(401);
    expect(response.body).not.toEqual([{ id: victim.id }]);
  });
});

describe("SEC-10 no privilege escalation through profiles, platform_roles or salon_members", () => {
  it("SEC-10 a user cannot grant themselves a platform role", async () => {
    const user = await createConfirmedUser({ label: "sec10-roles" });

    const upsert = await user.client
      .from("platform_roles")
      .upsert({ user_id: user.id, role: "admin" }, { onConflict: "user_id" });
    expect(upsert.error?.code).toBe("42501");

    const update = await user.client
      .from("platform_roles")
      .update({ role: "admin" })
      .eq("user_id", user.id);
    expect(update.error?.code).toBe("42501");

    const remove = await user.client.from("platform_roles").delete().eq("user_id", user.id);
    expect(remove.error?.code).toBe("42501");

    const { data } = await adminClient()
      .from("platform_roles")
      .select("user_id")
      .eq("user_id", user.id);
    expect(data).toEqual([]);
  });

  it("SEC-10 account_type is only a hint: switching to business grants nothing", async () => {
    const user = await createConfirmedUser({ label: "sec10-hint" });
    const other = await createConfirmedUser({ label: "sec10-hint-other" });
    const otherSalon = await createSalon(other.client);

    const hint = await user.client
      .from("profiles")
      .update({ account_type: "business" })
      .eq("id", user.id)
      .select("account_type");
    expect(hint.data).toEqual([{ account_type: "business" }]);

    const reads = await Promise.all([
      user.client.from("profiles").select("id").eq("id", other.id),
      user.client.from("salons").select("id").eq("id", otherSalon.id),
      user.client.from("salon_members").select("id").eq("salon_id", otherSalon.id),
      user.client.from("audit_logs").select("id").eq("entity_id", otherSalon.id),
    ]);
    for (const result of reads) {
      expect(result.error).toBeNull();
      expect(result.data).toEqual([]);
    }

    const idTakeover = await user.client
      .from("profiles")
      .update({ id: other.id })
      .eq("id", user.id);
    expect(idTakeover.error?.code).toBe("42501");
  });

  it("SEC-10 nobody joins or takes over another salon through salon_members", async () => {
    const owner = await createConfirmedUser({ label: "sec10-owner" });
    const intruder = await createConfirmedUser({ label: "sec10-intruder" });
    const colleague = await createConfirmedUser({ label: "sec10-colleague" });
    const salon = await createSalon(owner.client);

    for (const role of ["owner", "manager", "staff"] as const) {
      const join = await intruder.client
        .from("salon_members")
        .insert({ salon_id: salon.id, user_id: intruder.id, role });
      expect(join.error?.code, role).toBe("42501");
    }

    // Even the owner cannot create a second owner or change/remove the owner row.
    const secondOwner = await owner.client
      .from("salon_members")
      .insert({ salon_id: salon.id, user_id: colleague.id, role: "owner" });
    expect(secondOwner.error?.code).toBe("42501");

    const addStaff = await owner.client
      .from("salon_members")
      .insert({ salon_id: salon.id, user_id: colleague.id, role: "staff" })
      .select("role")
      .single();
    expect(addStaff.error).toBeNull();
    expect(addStaff.data).toEqual({ role: "staff" });

    const promote = await owner.client
      .from("salon_members")
      .update({ role: "owner" })
      .eq("salon_id", salon.id)
      .eq("user_id", colleague.id);
    expect(promote.error?.code).toBe("42501");

    const demoteOwner = await owner.client
      .from("salon_members")
      .update({ role: "manager" })
      .eq("salon_id", salon.id)
      .eq("user_id", owner.id)
      .select("id");
    expect(demoteOwner.data).toEqual([]);

    const removeOwner = await owner.client
      .from("salon_members")
      .delete()
      .eq("salon_id", salon.id)
      .eq("user_id", owner.id)
      .select("id");
    expect(removeOwner.data).toEqual([]);

    // A staff member cannot promote themselves.
    const selfPromote = await colleague.client
      .from("salon_members")
      .update({ role: "manager" })
      .eq("salon_id", salon.id)
      .eq("user_id", colleague.id)
      .select("id");
    expect(selfPromote.data).toEqual([]);

    const { data: members } = await adminClient()
      .from("salon_members")
      .select("user_id, role")
      .eq("salon_id", salon.id)
      .order("role");
    expect(members).toEqual([
      { user_id: owner.id, role: "owner" },
      { user_id: colleague.id, role: "staff" },
    ]);
  });
});
