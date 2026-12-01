import { expect, test } from "@playwright/test";
import { publicClient } from "./support/supabase";
import { LOCALES, M } from "./support/ui";

test.describe("Marketplace home", () => {
  for (const locale of LOCALES) {
    test(`MKT-01 home page renders in ${locale} with the value proposition and sign-up CTAs`, async ({
      page,
    }) => {
      const response = await page.goto(`/${locale}`);
      expect(response?.status()).toBe(200);
      const t = M[locale].home;
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(t.hero.title);
      await expect(page.getByRole("heading", { level: 2, name: t.customers.title })).toBeVisible();
      await expect(page.getByRole("heading", { level: 2, name: t.business.title })).toBeVisible();

      await expect(page.getByRole("link", { name: t.hero.ctaCustomer })).toHaveAttribute(
        "href",
        `/${locale}/sign-up?type=customer`,
      );
      await expect(page.getByRole("link", { name: t.hero.ctaBusiness })).toHaveAttribute(
        "href",
        `/${locale}/sign-up?type=business`,
      );
      await expect(page.getByRole("link", { name: t.business.cta })).toHaveAttribute(
        "href",
        `/${locale}/sign-up?type=business`,
      );
      // Phase 1: no search form on the home page.
      await expect(page.getByRole("search")).toHaveCount(0);
      await expect(page.locator("main form")).toHaveCount(0);
    });
  }

  test("MKT-01 the salon CTA opens sign-up with the business account type selected", async ({
    page,
  }) => {
    await page.goto("/fr");
    await page.getByRole("link", { name: M.fr.home.hero.ctaBusiness }).click();
    await expect(page).toHaveURL(/\/fr\/sign-up\?type=business$/);
    await expect(
      page.getByRole("radio", { name: new RegExp(M.fr.auth.accountType.business.title) }),
    ).toBeChecked();
  });

  test(
    "MKT-01 the across-Morocco section lists every region and city from Supabase",
    { tag: "@db" },
    async ({ page }) => {
      const client = publicClient();
      const [regions, cities] = await Promise.all([
        client.from("regions").select("id, name_ar, name_fr, name_en"),
        client
          .from("cities")
          .select("region_id, slug, name_ar, name_fr, name_en, is_featured")
          .eq("is_active", true),
      ]);
      expect(regions.error).toBeNull();
      expect(cities.error).toBeNull();
      const active = cities.data ?? [];
      const featured = active.filter((c) => c.is_featured);
      const regionsWithCities = (regions.data ?? []).filter((r) =>
        active.some((c) => c.region_id === r.id),
      );

      for (const locale of LOCALES) {
        await page.goto(`/${locale}`);
        const section = page.getByTestId("across-morocco");
        if (active.length === 0) {
          await expect(section).toHaveCount(0);
          continue;
        }
        await expect(
          section.getByRole("heading", { level: 2, name: M[locale].home.morocco.title }),
        ).toBeVisible();
        await expect(section.getByTestId("region")).toHaveCount(regionsWithCities.length);
        const key = `name_${locale}` as const;
        for (const region of regionsWithCities) {
          await expect(section.getByRole("heading", { level: 3, name: region[key] })).toBeVisible();
        }
        // Featured cities first; every other active city is also listed (behind a disclosure).
        const chips = await section.getByTestId("featured-city").allTextContents();
        expect(chips.sort()).toEqual(featured.map((c) => c[key]).sort());
        const all = [...chips, ...(await section.getByTestId("city").allTextContents())];
        expect(all.sort()).toEqual(active.map((c) => c[key]).sort());
      }
    },
  );
});

test.describe("Errors", () => {
  for (const locale of LOCALES) {
    test(`ERR-09 an unknown URL shows the localized 404 (${locale})`, async ({ page }) => {
      const response = await page.goto(`/${locale}/this-page-does-not-exist`);
      expect(response?.status()).toBe(404);
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        M[locale].errors.notFoundTitle,
      );
      await expect(page.getByRole("link", { name: M[locale].errors.notFoundCta })).toHaveAttribute(
        "href",
        `/${locale}`,
      );
      // The header still works on the 404 page.
      await expect(page.getByRole("banner")).toBeVisible();
    });
  }

  test("ERR-09 an unknown URL without a locale is localized from the browser language", async ({
    page,
  }) => {
    const response = await page.goto("/no-such-page");
    expect(response?.status()).toBe(404);
    await expect(page).toHaveURL(/\/fr\/no-such-page$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(M.fr.errors.notFoundTitle);
  });
});
