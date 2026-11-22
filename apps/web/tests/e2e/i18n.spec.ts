import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, createSalonAs, profileOf } from "./support/supabase";
import {
  expectNoHorizontalOverflow,
  LOCALES,
  M,
  PUBLIC_PAGES,
  signInViaUi,
  type TestLocale,
} from "./support/ui";

const ARABIC_INDIC_DIGITS = /[٠-٩۰-۹]/;
const MESSAGE_KEY =
  /\b(?:metadata|common|nav|language|home|auth|formErrors|account|dashboard|salon|errors|validation)\.[a-zA-Z]+/;

const H1: Record<(typeof PUBLIC_PAGES)[number], (l: TestLocale) => string> = {
  "": (l) => M[l].home.hero.title,
  "/sign-in": (l) => M[l].auth.signIn.title,
  "/sign-up": (l) => M[l].auth.signUp.title,
  "/forgot-password": (l) => M[l].auth.forgot.title,
};

/** Visible text nodes (including screen-reader-only text) not inside an element of another language. */
async function textInPageLanguage(page: Page, lang: string): Promise<string[]> {
  return page.evaluate((pageLang) => {
    const out: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const element = node.parentElement;
      const text = node.textContent?.trim();
      if (!element || !text) continue;
      if (element.closest("script, style, noscript, template, [hidden], [aria-hidden='true']")) {
        continue;
      }
      const elementLang = element.closest("[lang]")?.getAttribute("lang");
      if (elementLang && elementLang !== pageLang) continue;
      if (getComputedStyle(element).display === "none") continue;
      out.push(text);
    }
    return out;
  }, lang);
}

test.describe("Languages and RTL", () => {
  for (const locale of LOCALES) {
    test(`I18N-01 critical public pages render with translated text (${locale})`, async ({
      page,
    }) => {
      for (const path of PUBLIC_PAGES) {
        await page.goto(`/${locale}${path}`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(H1[path](locale));
        await expect(page).toHaveTitle(new RegExp(M[locale].common.brand));
      }
    });

    test(`I18N-02 lang and dir attributes are correct (${locale})`, async ({ page }) => {
      for (const path of ["", "/sign-in", "/sign-up"]) {
        await page.goto(`/${locale}${path}`);
        await expect(page.locator("html")).toHaveAttribute("lang", locale);
        await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
      }
    });

    test(`I18N-04 form validation messages are translated (${locale})`, async ({ page }) => {
      const v = M[locale].validation;
      await page.goto(`/${locale}/sign-in`);
      await page.getByRole("button", { name: M[locale].auth.signIn.submit }).click();
      await expect(page.locator("#email-error")).toHaveText(v.required);
      await expect(page.locator("#password-error")).toHaveText(v.required);
      await page.getByLabel(M[locale].auth.fields.email).fill("not-an-email");
      await page.getByRole("button", { name: M[locale].auth.signIn.submit }).click();
      await expect(page.locator("#email-error")).toHaveText(v.invalidEmail);

      await page.goto(`/${locale}/sign-up`);
      await page.getByRole("button", { name: M[locale].auth.signUp.submit }).click();
      await expect(page.locator("#fullName-error")).toHaveText(v.nameTooShort);
      await expect(page.locator("#email-error")).toHaveText(v.required);
      await expect(page.locator("#password-error")).toHaveText(v.passwordTooShort);
      // Nothing typed is lost when validation fails.
      await page.getByLabel(M[locale].auth.fields.fullName).fill("Amina");
      await page.getByRole("button", { name: M[locale].auth.signUp.submit }).click();
      await expect(page.getByLabel(M[locale].auth.fields.fullName)).toHaveValue("Amina");
    });

    test(`I18N-05 numbers and dates use Latin digits (${locale})`, async ({ page }) => {
      await page.goto(`/${locale}/sign-up`);
      const hint = page.locator("#password-hint");
      await expect(hint).toContainText("8");
      expect(await hint.textContent()).not.toMatch(ARABIC_INDIC_DIGITS);
      const copyright = page.getByTestId("copyright");
      await expect(copyright).toContainText(String(new Date().getFullYear()));
      expect(await copyright.textContent()).not.toMatch(ARABIC_INDIC_DIGITS);
    });

    test(`I18N-06 no untranslated visible text (${locale})`, async ({ page }) => {
      for (const path of [...PUBLIC_PAGES, "/reset-password", "/unknown-page"]) {
        await page.goto(`/${locale}${path}`);
        const texts = await textInPageLanguage(page, locale);
        expect(texts.length).toBeGreaterThan(5);
        for (const text of texts) {
          expect(text, `${path}: raw message key`).not.toMatch(MESSAGE_KEY);
          if (locale === "ar") {
            const latin = text
              .replace(new RegExp(M.ar.common.brand, "g"), "")
              .replace(/[\w.+-]+@[\w.-]+/g, "")
              .replace(/\d+/g, "");
            expect(latin, `${path}: Latin text on an Arabic page`).not.toMatch(/[A-Za-z]{2,}/);
          } else {
            expect(text, `${path}: Arabic text on a ${locale} page`).not.toMatch(/[؀-ۿ]/);
          }
        }
      }
    });

    test(`I18N-07 no horizontal overflow in ${locale}`, async ({ page }) => {
      for (const width of [360, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        for (const path of [...PUBLIC_PAGES, "/unknown-page"]) {
          await page.goto(`/${locale}${path}`);
          await expectNoHorizontalOverflow(page);
        }
      }
    });
  }

  test("I18N-03 navigation and layout mirror in Arabic", async ({ page }) => {
    const width = 1280;
    await page.setViewportSize({ width, height: 900 });
    for (const locale of ["fr", "ar"] as const) {
      await page.goto(`/${locale}`);
      const logo = await page.getByRole("link", { name: M[locale].nav.home }).boundingBox();
      const switcher = await page.getByTestId("language-switcher").boundingBox();
      expect(logo && switcher).toBeTruthy();
      if (locale === "ar") {
        expect(logo!.x).toBeGreaterThan(width / 2);
        expect(switcher!.x).toBeLessThan(width / 2);
      } else {
        expect(logo!.x).toBeLessThan(width / 2);
        expect(switcher!.x).toBeGreaterThan(width / 2);
      }
      // Directional icons point the other way in Arabic.
      const flipped = await page
        .locator("main [data-icon='arrow']")
        .first()
        .evaluate((icon) => {
          const style = getComputedStyle(icon);
          return style.scale.startsWith("-1") || style.transform.startsWith("matrix(-1");
        });
      expect(flipped).toBe(locale === "ar");
    }
  });

  test("I18N-08 the chosen language persists (cookie) and keeps the current page", async ({
    page,
    context,
  }) => {
    await page.goto("/fr/sign-in?next=%2Ffr%2Faccount");
    await page.getByTestId("language-switcher").click();
    await page.getByTestId("locale-option-ar").click();
    await expect(page).toHaveURL(/\/ar\/sign-in\?next=%2Ffr%2Faccount$/);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    const cookie = (await context.cookies()).find((c) => c.name === "NEXT_LOCALE");
    expect(cookie?.value).toBe("ar");

    // A later visit to the root opens the remembered language, not the browser's (fr-FR).
    await page.goto("/");
    await expect(page).toHaveURL(/\/ar$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(M.ar.home.hero.title);

    await page.getByTestId("language-switcher").click();
    await page.getByTestId("locale-option-en").click();
    await expect(page).toHaveURL(/\/en$/);
    expect((await context.cookies()).find((c) => c.name === "NEXT_LOCALE")?.value).toBe("en");
  });

  test(
    "I18N-08 a signed-in user's language choice is saved on the profile",
    { tag: "@db" },
    async ({ page }) => {
      const user = await createConfirmedUser({ accountType: "customer", locale: "fr" });
      await signInViaUi(page, "fr", user.email, user.password);
      await expect(page).toHaveURL(/\/fr\/account$/);
      await page.getByTestId("language-switcher").click();
      await page.getByTestId("locale-option-en").click();
      await expect(page).toHaveURL(/\/en\/account$/);
      await expect.poll(async () => (await profileOf(user.id)).locale).toBe("en");
      await expect(page.getByLabel(M.en.account.fields.locale)).toHaveValue("en");
    },
  );

  test(
    "I18N-01 I18N-02 I18N-05 signed-in pages are translated in every language",
    { tag: "@db" },
    async ({ page }) => {
      const owner = await createConfirmedUser({ accountType: "business" });
      await createSalonAs(owner, `Salon I18N ${Date.now().toString(36)}`);
      await signInViaUi(page, "fr", owner.email, owner.password);
      await expect(page).toHaveURL(/\/fr\/dashboard$/);
      for (const locale of LOCALES) {
        await page.goto(`/${locale}/account`);
        await expect(page.locator("html")).toHaveAttribute("dir", locale === "ar" ? "rtl" : "ltr");
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(M[locale].account.title);
        await page.goto(`/${locale}/dashboard`);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(M[locale].dashboard.title);
        const created = page.getByTestId("salon-created-on").first();
        await expect(created).toContainText(String(new Date().getFullYear()));
        expect(await created.textContent()).not.toMatch(ARABIC_INDIC_DIGITS);
        await expect(page.getByTestId("salon-status").first()).toHaveText(
          M[locale].salon.status.draft,
        );
      }
    },
  );
});
