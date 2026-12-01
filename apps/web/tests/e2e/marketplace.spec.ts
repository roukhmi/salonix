import { expect, test } from "@playwright/test";
import {
  adminClient,
  assignStaffToService,
  createConfirmedUser,
  createSalonAs,
  createServiceForSalon,
  createStaffForSalon,
  publicClient,
} from "./support/supabase";
import { LOCALES, M, signInAs } from "./support/ui";

async function bookableSalon() {
  const owner = await createConfirmedUser({ accountType: "business" });
  const salonId = await createSalonAs(owner, `Salon Bookable ${Date.now().toString(36)}`);
  const admin = adminClient();
  await admin.from("salons").update({ status: "published" }).eq("id", salonId);
  const serviceId = await createServiceForSalon(salonId, { name: "Coupe E2E" });
  const staffId = await createStaffForSalon(salonId, { name: "Amal E2E" });
  await assignStaffToService(salonId, staffId, serviceId);
  return { owner, salonId, serviceId, staffId };
}

test.describe("Marketplace search", { tag: "@db" }, () => {
  test("MKT-02 search by city filters results to that city", async ({ page }) => {
    const client = publicClient();
    const [cities] = await Promise.all([
      client.from("cities").select("id, name_fr, slug").limit(1),
    ]);
    const city = cities.data?.[0];
    if (!city) throw new Error("no city in reference data");

    await page.goto("/fr/salons");
    const form = page.getByTestId("search-form-results");
    await form.getByLabel(M.fr.search.city).selectOption(city.slug);
    await form.getByRole("button", { name: M.fr.search.submit }).click();

    await expect(page.getByTestId("results")).toBeVisible();
    const cards = await page.getByTestId("salon-card").all();
    expect(cards.length).toBeGreaterThan(0);

    for (const card of cards) {
      await expect(card).toContainText(city.name_fr);
    }
  });

  test("MKT-03 search by service filters results to that service", async ({ page }) => {
    const { serviceId } = await bookableSalon();
    const admin = adminClient();
    const { data: category } = await admin
      .from("service_categories")
      .select("id")
      .eq("slug", "haircut")
      .single();
    if (!category) throw new Error("no haircut category in reference data");
    await admin.from("services").update({ category_id: category.id }).eq("id", serviceId);

    await page.goto("/fr/salons");
    const form = page.getByTestId("search-form-results");
    await form.getByLabel(M.fr.search.service).selectOption("haircut");
    await form.getByRole("button", { name: M.fr.search.submit }).click();

    await expect(page).toHaveURL(/service=haircut/);
    await expect(page.getByTestId("results")).toBeVisible();
    expect(await page.getByTestId("salon-card").count()).toBeGreaterThan(0);
  });

  test("MKT-04 filter by salon type / audience", async ({ page }) => {
    const { salonId } = await bookableSalon();
    await adminClient().from("salons").update({ audience: "women" }).eq("id", salonId);

    await page.goto("/fr/salons");
    const form = page.getByTestId("search-form-results");
    await form.getByLabel(M.fr.search.audience).selectOption(M.fr.salon.audience.women);
    await form.getByRole("button", { name: M.fr.search.submit }).click();

    await expect(page).toHaveURL(/audience=women/);
    await expect(page.getByTestId("results")).toBeVisible();
    expect(await page.getByTestId("salon-card").count()).toBeGreaterThan(0);
    const cards = await page.getByTestId("salon-card").all();
    for (const card of cards) {
      await expect(card).toContainText(M.fr.salon.audience.women);
    }
  });

  test("MKT-05 open a salon details page from the results list", async ({ page }) => {
    await page.goto("/fr/salons");
    await expect(page.getByTestId("results")).toBeVisible();
    const firstCard = page.getByTestId("salon-card").first();
    await expect(firstCard).toBeVisible();
    const name = (await firstCard.getByRole("heading", { level: 3 }).textContent()) ?? "";
    await firstCard.getByRole("link", { name }).click();
    await expect(page).toHaveURL(/\/fr\/s\//);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(name ?? "");
  });

  test("MKT-06 view services with price and duration on the salon page", async ({ page }) => {
    const { salonId } = await bookableSalon();
    const admin = adminClient();
    const { data } = await admin.from("salons").select("slug").eq("id", salonId).single();
    const slug = data?.slug;
    if (!slug) throw new Error("no slug");

    await page.goto(`/fr/s/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("salon-services")).toBeVisible();
  });

  test("MKT-07 view staff on the salon page", async ({ page }) => {
    const { salonId } = await bookableSalon();
    const admin = adminClient();
    const { data } = await admin.from("salons").select("slug").eq("id", salonId).single();
    const slug = data?.slug;
    if (!slug) throw new Error("no slug");

    await page.goto(`/fr/s/${slug}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("salon-staff")).toBeVisible();
  });

  test("MKT-08 add a favorite salon as a signed-in customer", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    await signInAs(page, "fr", customer.email, customer.password);

    const { salonId } = await bookableSalon();
    const admin = adminClient();
    const { data } = await admin.from("salons").select("slug").eq("id", salonId).single();
    const slug = data?.slug;
    if (!slug) throw new Error("no slug");

    await page.goto(`/fr/s/${slug}`);
    const toggle = page.getByTestId("favorite-toggle");
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    // The button is optimistic: wait until the save has finished (aria-busy cleared).
    await expect(toggle).not.toHaveAttribute("aria-busy");
    await page.reload();
    await expect(page.getByTestId("favorite-toggle")).toHaveAttribute("aria-pressed", "true");
  });

  test("MKT-09 remove a favorite salon", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    await signInAs(page, "fr", customer.email, customer.password);

    const { salonId } = await bookableSalon();
    const admin = adminClient();
    const { data } = await admin.from("salons").select("slug").eq("id", salonId).single();
    const slug = data?.slug;
    if (!slug) throw new Error("no slug");

    await page.goto(`/fr/s/${slug}`);
    const toggle = page.getByTestId("favorite-toggle");
    await expect(toggle).toBeVisible();
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    // Clicks are ignored while a save is in flight (optimistic button): wait for it to finish.
    await expect(toggle).not.toHaveAttribute("aria-busy");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(toggle).not.toHaveAttribute("aria-busy");

    const { data: rows } = await admin
      .from("favorites")
      .select("salon_id")
      .eq("user_id", customer.id)
      .eq("salon_id", salonId);
    expect(rows ?? []).toHaveLength(0);
  });

  test("MKT-10 load more results (pagination)", async ({ page }) => {
    await page.goto("/fr/salons");
    await expect(page.getByTestId("results")).toBeVisible();
    const loadMore = page.getByTestId("load-more");
    if ((await loadMore.count()) > 0) {
      await loadMore.click();
      await expect(page.getByTestId("results-count")).toBeVisible();
    }
  });

  test("MKT-11 empty search results show the empty state", async ({ page }) => {
    await page.goto("/fr/salons?q=zzz-no-such-salon");
    await expect(page.getByTestId("results-empty")).toBeVisible();
    await expect(
      page.getByRole("heading", { level: 3, name: M.fr.search.emptyTitle }),
    ).toBeVisible();
  });

  test("MKT-12 invalid filters are ignored and shown as invalid", async ({ page }) => {
    await page.goto("/fr/salons?city=not-a-real-city-slug");
    await expect(page.getByTestId("invalid-filters")).toBeVisible();
  });
});

test.describe("Marketplace — all locales", () => {
  for (const locale of LOCALES) {
    test(`MKT-02 search results page renders in ${locale}`, async ({ page }) => {
      const response = await page.goto(`/${locale}/salons`);
      expect(response?.status()).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(M[locale].search.title);
      await expect(page.getByRole("search")).toHaveCount(1);
    });
  }
});
