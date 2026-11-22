import { describe, expect, it } from "vitest";
import { adminClient, anonClient, createConfirmedUser } from "./helpers/supabase";

describe("INT-03 profile update: allowed columns succeed, forbidden ones fail", () => {
  it("INT-03 a user updates full_name, phone, locale, account_type and avatar_path on their own profile", async () => {
    const user = await createConfirmedUser({ label: "int03-allowed", fullName: "Before" });

    const { data, error } = await user.client
      .from("profiles")
      .update({
        full_name: "Après Modification",
        phone: "+212612345678",
        locale: "ar",
        account_type: "business",
        avatar_path: `${user.id}/avatar.webp`,
      })
      .eq("id", user.id)
      .select("full_name, phone, locale, account_type, avatar_path");

    expect(error).toBeNull();
    expect(data).toEqual([
      {
        full_name: "Après Modification",
        phone: "+212612345678",
        locale: "ar",
        account_type: "business",
        avatar_path: `${user.id}/avatar.webp`,
      },
    ]);
  });

  it("INT-03 columns outside the grant (id, created_at, updated_at) are rejected", async () => {
    const user = await createConfirmedUser({ label: "int03-forbidden" });
    const other = await createConfirmedUser({ label: "int03-forbidden-other" });

    const idChange = await user.client.from("profiles").update({ id: other.id }).eq("id", user.id);
    expect(idChange.error?.code).toBe("42501");

    const createdAt = await user.client
      .from("profiles")
      .update({ created_at: "2000-01-01T00:00:00Z" })
      .eq("id", user.id);
    expect(createdAt.error?.code).toBe("42501");

    const updatedAt = await user.client
      .from("profiles")
      .update({ updated_at: "2000-01-01T00:00:00Z" })
      .eq("id", user.id);
    expect(updatedAt.error?.code).toBe("42501");
  });

  it("INT-03 constraint violations surface as errors (invalid phone, name too long)", async () => {
    const user = await createConfirmedUser({ label: "int03-checks" });

    const phone = await user.client
      .from("profiles")
      .update({ phone: "0612345678" })
      .eq("id", user.id);
    expect(phone.error?.code).toBe("23514");

    const name = await user.client
      .from("profiles")
      .update({ full_name: "x".repeat(121) })
      .eq("id", user.id);
    expect(name.error?.code).toBe("23514");
  });

  it("INT-03 updating another user's profile affects 0 rows", async () => {
    const user = await createConfirmedUser({ label: "int03-attacker" });
    const victim = await createConfirmedUser({ label: "int03-victim", fullName: "Victim Name" });

    const { data, error } = await user.client
      .from("profiles")
      .update({ full_name: "Hacked" })
      .eq("id", victim.id)
      .select("id");
    expect(error).toBeNull();
    expect(data).toEqual([]);

    const { data: unchanged } = await adminClient()
      .from("profiles")
      .select("full_name")
      .eq("id", victim.id)
      .single();
    expect(unchanged?.full_name).toBe("Victim Name");
  });

  it("INT-03 profiles cannot be inserted or deleted through the API", async () => {
    const user = await createConfirmedUser({ label: "int03-insert" });

    const insert = await user.client.from("profiles").insert({ id: user.id, full_name: "Dup" });
    expect(insert.error?.code).toBe("42501");

    const remove = await user.client.from("profiles").delete().eq("id", user.id);
    expect(remove.error?.code).toBe("42501");
  });
});

describe("SEC-05 customers cannot read other customers' profiles", () => {
  it("SEC-05 a user reads only their own profile", async () => {
    const alice = await createConfirmedUser({ label: "sec05-alice", fullName: "Alice" });
    const bob = await createConfirmedUser({ label: "sec05-bob", fullName: "Bob" });

    const direct = await alice.client.from("profiles").select("id, full_name").eq("id", bob.id);
    expect(direct.error).toBeNull();
    expect(direct.data).toEqual([]);

    const all = await alice.client.from("profiles").select("id");
    expect(all.error).toBeNull();
    expect(all.data).toEqual([{ id: alice.id }]);
  });

  it("SEC-05 anon cannot read profiles at all", async () => {
    const { data, error } = await anonClient().from("profiles").select("id").limit(1);
    expect(error?.code).toBe("42501");
    expect(data).toBeNull();
  });
});
