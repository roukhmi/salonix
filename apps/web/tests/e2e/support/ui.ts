import { expect, type Page } from "@playwright/test";
// Playwright loads specs as native ES modules, where JSON imports need an import attribute.
import ar from "../../../messages/ar.json" with { type: "json" };
import en from "../../../messages/en.json" with { type: "json" };
import fr from "../../../messages/fr.json" with { type: "json" };

export const LOCALES = ["ar", "fr", "en"] as const;
export type TestLocale = (typeof LOCALES)[number];
export const M = { ar, fr, en } as const;

/** Breakpoints of the test plan (RESP-01…06). */
export const WIDTHS = [360, 390, 430, 768, 1024, 1440] as const;

/** Pages that render without a database (signed out). */
export const PUBLIC_PAGES = ["", "/sign-in", "/sign-up", "/forgot-password"] as const;

export async function expectNoHorizontalOverflow(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth, "page must not scroll horizontally").toBeLessThanOrEqual(clientWidth);
}

/** Opens the mobile menu below 1024 px; returns the visible nav. */
export async function openNavigation(page: Page) {
  const width = page.viewportSize()?.width ?? 1280;
  if (width < 1024) {
    const button = page.getByTestId("menu-button");
    await expect(button).toBeVisible();
    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
  }
  const nav = page.locator("header nav:visible");
  await expect(nav).toHaveCount(1);
  return nav;
}

export async function signInViaUi(
  page: Page,
  locale: TestLocale,
  email: string,
  password: string,
  query = "",
) {
  await page.goto(`/${locale}/sign-in${query}`);
  await page.getByLabel(M[locale].auth.fields.email).fill(email);
  await page.getByLabel(M[locale].auth.fields.password, { exact: true }).fill(password);
  await page.getByRole("button", { name: M[locale].auth.signIn.submit }).click();
}

/** An appointment row of the salon dashboard calendar, found by text it shows (e.g. a service). */
export function dashboardAppointment(page: Page, text: string) {
  return page.locator("#calendar li").filter({ hasText: text }).first();
}

/**
 * Signs in with valid credentials and waits until the session is established (the app
 * redirects away from the sign-in page). Any previous session is dropped first, so tests
 * can switch from one user to another on the same page.
 */
export async function signInAs(page: Page, locale: TestLocale, email: string, password: string) {
  await page.context().clearCookies();
  await signInViaUi(page, locale, email, password);
  await expect(page).not.toHaveURL(/\/sign-in(\?|$)/);
}

/** Every visible element that can receive a pointer or keyboard action. */
export const INTERACTIVE = "a[href], button, input, select, textarea, [role='button']";
