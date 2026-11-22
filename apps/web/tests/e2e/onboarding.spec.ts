import { expect, test } from "@playwright/test";
import { adminClient, createConfirmedUser, referenceData } from "./support/supabase";
import { M, signInViaUi } from "./support/ui";

const t = M.fr.dashboard.createSalon;

test.describe("Salon onboarding", { tag: "@db" }, () => {
  test("ONB-01 create a salon (name, clientele, city, categories) and see it as a draft", async ({
    page,
  }) => {
    const owner = await createConfirmedUser({ accountType: "business" });
    const ref = await referenceData();
    const salonName = `Salon E2E ${Date.now().toString(36)}`;

    await signInViaUi(page, "fr", owner.email, owner.password);
    await expect(page).toHaveURL(/\/fr\/dashboard$/);
    const form = page.getByTestId("create-salon-form");
    await expect(form).toBeVisible();

    // Client-side validation first: nothing is sent and the messages are translated.
    await form.getByRole("button", { name: t.submit }).click();
    await expect(form.getByText(M.fr.validation.salonNameTooShort)).toBeVisible();
    await expect(form.getByText(M.fr.validation.invalidAudience)).toBeVisible();
    await expect(form.getByText(M.fr.validation.invalidCity)).toBeVisible();
    await expect(form.getByText(M.fr.validation.invalidCategory)).toBeVisible();

    await form.getByLabel(t.name).fill(salonName);
    await form.getByRole("radio", { name: M.fr.salon.audience.women, exact: true }).check();
    await form.getByLabel(t.city).selectOption(ref.cityId);
    for (const names of ref.categoryNames) {
      await form.getByRole("checkbox", { name: names.fr, exact: true }).check();
    }
    await form.getByRole("button", { name: t.submit }).click();

    await expect(page).toHaveURL(/\/fr\/dashboard\?created=[0-9a-f-]{36}$/);
    await expect(page.getByTestId("salon-created")).toContainText(salonName);
    const card = page.getByTestId("salon-card").filter({ hasText: salonName });
    await expect(card).toBeVisible();
    await expect(card.getByTestId("salon-status")).toHaveText(M.fr.salon.status.draft);
    await expect(card).toContainText(M.fr.salon.role.owner);

    // The database agrees: a draft salon owned by this user, with the chosen categories.
    const admin = adminClient();
    const { data: salon } = await admin
      .from("salons")
      .select("id, status, audience, city_id")
      .eq("name", salonName)
      .single();
    expect(salon).toMatchObject({ status: "draft", audience: "women", city_id: ref.cityId });
    const { data: members } = await admin
      .from("salon_members")
      .select("user_id, role")
      .eq("salon_id", salon!.id);
    expect(members).toEqual([{ user_id: owner.id, role: "owner" }]);
    const { data: links } = await admin
      .from("salon_category_links")
      .select("category_id")
      .eq("salon_id", salon!.id);
    expect((links ?? []).map((l) => l.category_id).sort()).toEqual([...ref.categoryIds].sort());

    // The header now offers the dashboard (salon member).
    await expect(
      page.getByRole("banner").getByRole("link", { name: M.fr.nav.dashboard }),
    ).toBeVisible();
  });
});
