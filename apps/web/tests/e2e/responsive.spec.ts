import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser } from "./support/supabase";
import {
  expectNoHorizontalOverflow,
  M,
  openNavigation,
  PUBLIC_PAGES,
  signInViaUi,
  WIDTHS,
  type TestLocale,
} from "./support/ui";

// Outside Playwright's output folder, which is emptied at the start of every run.
const REVIEW_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../review-screenshots",
);

/** The navigation is reachable and every link fits inside the viewport. */
async function expectUsableNavigation(page: Page, locale: TestLocale, signedIn: boolean) {
  const width = page.viewportSize()!.width;
  const nav = await openNavigation(page);
  const names = signedIn ? [M[locale].nav.account] : [M[locale].nav.signIn, M[locale].nav.signUp];
  for (const name of names) {
    const link = nav.getByRole("link", { name, exact: true });
    await expect(link).toBeVisible();
    const box = (await link.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width + 0.5);
  }
  await expect(page.getByTestId("language-switcher")).toBeVisible();
}

const IDS = ["RESP-01", "RESP-02", "RESP-03", "RESP-04", "RESP-05", "RESP-06"] as const;

test.describe("Responsive layout", () => {
  WIDTHS.forEach((width, index) => {
    test(`${IDS[index]} public pages at ${width} px: no horizontal overflow, usable navigation`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 860 });
      for (const pagePath of PUBLIC_PAGES) {
        await page.goto(`/fr${pagePath}`);
        await expectNoHorizontalOverflow(page);
        await expectUsableNavigation(page, "fr", false);
        await expectNoHorizontalOverflow(page);
      }
    });
  });

  test("RESP-10 Arabic (RTL) at 360 px: no horizontal overflow, usable navigation", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    for (const pagePath of PUBLIC_PAGES) {
      await page.goto(`/ar${pagePath}`);
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await expectNoHorizontalOverflow(page);
      await expectUsableNavigation(page, "ar", false);
    }
  });

  test(
    "RESP-01…06 RESP-10 signed-in pages (account, dashboard) at every width",
    { tag: "@db" },
    async ({ page }) => {
      const owner = await createConfirmedUser({ accountType: "business" });
      await signInViaUi(page, "fr", owner.email, owner.password);
      await expect(page).toHaveURL(/\/fr\/dashboard$/);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 860 });
        for (const pagePath of ["/account", "/dashboard"]) {
          await page.goto(`/fr${pagePath}`);
          await expectNoHorizontalOverflow(page);
          await expectUsableNavigation(page, "fr", true);
        }
      }
      await page.setViewportSize({ width: 360, height: 800 });
      for (const pagePath of ["/account", "/dashboard"]) {
        await page.goto(`/ar${pagePath}`);
        await expectNoHorizontalOverflow(page);
        await expectUsableNavigation(page, "ar", true);
      }
    },
  );

  test("RESP review screenshots: home and sign-up in fr/ar/en at 390 and 1440 px", async ({
    page,
  }) => {
    mkdirSync(REVIEW_DIR, { recursive: true });
    for (const locale of ["fr", "ar", "en"] as const) {
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        for (const [name, pagePath] of [
          ["home", ""],
          ["sign-up", "/sign-up"],
        ] as const) {
          await page.goto(`/${locale}${pagePath}`);
          await expectNoHorizontalOverflow(page);
          await page.screenshot({
            path: path.join(REVIEW_DIR, `${name}-${locale}-${width}.png`),
            fullPage: true,
          });
        }
      }
    }
  });
});
