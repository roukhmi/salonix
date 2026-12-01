import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { createConfirmedUser, createSalonAs } from "./support/supabase";
import { INTERACTIVE, LOCALES, M, PUBLIC_PAGES, signInViaUi } from "./support/ui";

const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

async function expectNoAxeViolations(page: Page, label: string) {
  // Entrance animations start transparent, so axe could measure text contrast mid-fade. With
  // reduced motion (globals.css shortens every animation to ~0) the page is in its final state,
  // exactly as users who turn animations off see it; then let two frames render.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = results.violations.map(
    (v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
  );
  expect(summary, label).toEqual([]);
}

/** The focused element (or, for a styled radio/checkbox, its card) draws a visible indicator. */
async function focusIndicator(page: Page) {
  return page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body) return { visible: false, tag: "body" };
    const isChoice =
      active instanceof HTMLInputElement && (active.type === "radio" || active.type === "checkbox");
    const target = (isChoice ? active.closest("label") : active) ?? active;
    const style = getComputedStyle(target);
    const outline = style.outlineStyle !== "none" && parseFloat(style.outlineWidth) >= 2;
    const ring = style.boxShadow !== "none" && style.boxShadow !== "";
    // A key unique per control (many links have no id), so each one is checked once.
    const label = (
      active.getAttribute("aria-label") ||
      active.textContent ||
      active.getAttribute("name") ||
      ""
    )
      .trim()
      .slice(0, 40);
    return { visible: outline || ring, tag: `${active.tagName}#${active.id} "${label}"` };
  });
}

/** Elements smaller than 44 × 44 CSS px (radios/checkboxes are measured by their card). */
async function smallTargets(page: Page) {
  return page.evaluate((selector) => {
    const small: string[] = [];
    for (const element of Array.from(document.querySelectorAll<HTMLElement>(selector))) {
      const isChoice =
        element instanceof HTMLInputElement &&
        (element.type === "radio" || element.type === "checkbox");
      if (element instanceof HTMLInputElement && element.type === "hidden") continue;
      const target = (isChoice ? element.closest("label") : element) ?? element;
      const rect = target.getBoundingClientRect();
      const style = getComputedStyle(target);
      // Not rendered, or visually hidden until focused (skip link).
      if (rect.width <= 1 || rect.height <= 1 || style.visibility === "hidden") continue;
      if (target.closest("[hidden]")) continue;
      if (rect.width < 44 - 0.5 || rect.height < 44 - 0.5) {
        small.push(
          `${element.tagName.toLowerCase()} "${(element.textContent || element.getAttribute("aria-label") || element.id).trim()}" ${Math.round(rect.width)}×${Math.round(rect.height)}`,
        );
      }
    }
    return small;
  }, INTERACTIVE);
}

test.describe("Accessibility", () => {
  test("A11Y-01 keyboard navigation through the header and the sign-in form", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/fr/sign-in");

    await page.keyboard.press("Tab");
    const skip = page.getByRole("link", { name: M.fr.common.skipToContent });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();

    const header = page.getByRole("banner");
    const order = [
      header.getByRole("link", { name: M.fr.nav.home }),
      header.getByRole("link", { name: M.fr.nav.signIn, exact: true }),
      header.getByRole("link", { name: M.fr.nav.signUp, exact: true }),
      page.getByTestId("language-switcher"),
    ];
    for (const locator of order) {
      await page.keyboard.press("Tab");
      await expect(locator).toBeFocused();
    }

    // The language menu opens with the keyboard and closes with Escape.
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("language-switcher")).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("locale-option-ar")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("language-switcher")).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByTestId("language-switcher")).toBeFocused();

    // Into the form: email, password, show-password, forgot link, submit.
    await page.keyboard.press("Tab");
    await expect(page.getByLabel(M.fr.auth.fields.email)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByLabel(M.fr.auth.fields.password, { exact: true })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: M.fr.auth.fields.showPassword })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: M.fr.auth.signIn.forgot })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: M.fr.auth.signIn.submit })).toBeFocused();

    // Submitting by keyboard with empty fields moves focus to the first invalid field.
    await page.keyboard.press("Enter");
    await expect(page.getByLabel(M.fr.auth.fields.email)).toBeFocused();
    await expect(page.getByLabel(M.fr.auth.fields.email)).toHaveAttribute("aria-invalid", "true");
  });

  test("A11Y-01 the mobile menu works with the keyboard", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/fr");
    const menu = page.getByTestId("menu-button");
    await menu.focus();
    await page.keyboard.press("Enter");
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: M.fr.nav.signIn, exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await expect(menu).toBeFocused();
  });

  test("A11Y-02 every keyboard-focusable control shows a visible focus indicator", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const pagePath of ["/sign-in", "/sign-up"]) {
      await page.goto(`/fr${pagePath}`);
      const seen = new Set<string>();
      for (let i = 0; i < 16; i += 1) {
        await page.keyboard.press("Tab");
        const { visible, tag } = await focusIndicator(page);
        if (tag === "body" || seen.has(tag)) continue;
        // Netlify injects its own badge iframe (#nl-badge-frame) on hosted sites; it is not
        // part of Salonix and its focus style is outside our control.
        if (tag.startsWith("IFRAME#nl-")) continue;
        seen.add(tag);
        expect(visible, `${pagePath}: focus not visible on ${tag}`).toBe(true);
      }
      expect(seen.size).toBeGreaterThan(5);
    }
  });

  for (const locale of LOCALES) {
    test(`A11Y-03 A11Y-04 A11Y-05 axe finds no WCAG A/AA violations (${locale})`, async ({
      page,
    }) => {
      for (const pagePath of [...PUBLIC_PAGES, "/reset-password", "/unknown-page"]) {
        await page.goto(`/${locale}${pagePath}`);
        await expectNoAxeViolations(page, `${locale}${pagePath}`);
      }
      // Form errors displayed: still accessible (labels, descriptions, contrast).
      await page.goto(`/${locale}/sign-up`);
      await page.getByRole("button", { name: M[locale].auth.signUp.submit }).click();
      await expect(page.locator("#email-error")).toBeVisible();
      await expectNoAxeViolations(page, `${locale}/sign-up with errors`);
    });
  }

  test("A11Y-03 form fields have labels and descriptions", async ({ page }) => {
    await page.goto("/fr/sign-up");
    for (const label of [M.fr.auth.fields.fullName, M.fr.auth.fields.email]) {
      await expect(page.getByLabel(label)).toBeVisible();
    }
    const password = page.getByLabel(M.fr.auth.fields.password, { exact: true });
    await expect(password).toHaveAttribute("aria-describedby", "password-hint");
    await expect(page.getByRole("group", { name: M.fr.auth.fields.accountType })).toBeVisible();
    await expect(
      page.getByRole("radio", { name: new RegExp(M.fr.auth.accountType.customer.title) }),
    ).toBeVisible();
  });

  test("A11Y-04 icon-only controls have accessible names", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/fr/sign-in");
    await expect(page.getByRole("button", { name: M.fr.nav.openMenu })).toBeVisible();
    await expect(
      page.getByRole("button", { name: new RegExp(M.fr.language.names.fr) }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: M.fr.auth.fields.showPassword })).toBeVisible();
  });

  test("A11Y-07 landmarks and heading structure", async ({ page }) => {
    for (const locale of LOCALES) {
      for (const pagePath of [...PUBLIC_PAGES, "/unknown-page"]) {
        await page.goto(`/${locale}${pagePath}`);
        await expect(page.getByRole("banner")).toHaveCount(1);
        await expect(page.getByRole("main")).toHaveCount(1);
        await expect(page.getByRole("contentinfo")).toHaveCount(1);
        await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
        const levels = await page
          .locator("h1, h2, h3, h4, h5, h6")
          .evaluateAll((nodes) =>
            nodes
              .filter((n) => (n as HTMLElement).offsetParent !== null)
              .map((n) => Number(n.tagName[1])),
          );
        expect(levels[0], `${locale}${pagePath} starts with h1`).toBe(1);
        for (let i = 1; i < levels.length; i += 1) {
          expect(
            levels[i]! - levels[i - 1]!,
            `${locale}${pagePath} skips a level`,
          ).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  for (const width of [390, 1280]) {
    test(`A11Y-08 touch targets are at least 44 px at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const locale of ["fr", "ar"] as const) {
        for (const pagePath of PUBLIC_PAGES) {
          await page.goto(`/${locale}${pagePath}`);
          if (width < 768) await page.getByTestId("menu-button").click();
          expect(await smallTargets(page), `${locale}${pagePath}`).toEqual([]);
        }
      }
    });
  }

  test(
    "A11Y-03 A11Y-05 A11Y-08 signed-in pages: axe and touch targets",
    { tag: "@db" },
    async ({ page }) => {
      const owner = await createConfirmedUser({ accountType: "business" });
      const member = await createConfirmedUser({ accountType: "customer" });
      await createSalonAs(member, `Salon A11Y ${Date.now().toString(36)}`);
      await signInViaUi(page, "fr", owner.email, owner.password);
      await expect(page).toHaveURL(/\/fr\/dashboard$/);
      for (const locale of LOCALES) {
        for (const pagePath of ["/account", "/dashboard"]) {
          await page.goto(`/${locale}${pagePath}`);
          await expectNoAxeViolations(page, `${locale}${pagePath} (owner without salon)`);
          expect(await smallTargets(page), `${locale}${pagePath}`).toEqual([]);
        }
      }
      // The salon list (member with a salon).
      await page.goto("/fr/account");
      await page.getByRole("banner").getByRole("button", { name: M.fr.nav.signOut }).click();
      await expect(page).toHaveURL(/\/fr$/);
      await signInViaUi(page, "fr", member.email, member.password);
      await expect(page).toHaveURL(/\/fr\/dashboard$/);
      await expect(page.getByTestId("salon-card")).toHaveCount(1);
      await expectNoAxeViolations(page, "fr/dashboard (salon list)");
    },
  );
});
