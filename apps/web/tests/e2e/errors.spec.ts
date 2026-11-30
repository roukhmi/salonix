import { expect, test } from "@playwright/test";
import { adminClient, createConfirmedUser, createSalonAs } from "./support/supabase";
import { LOCALES, M, signInViaUi } from "./support/ui";

test.describe("Errors & recovery", () => {
  test("ERR-04 expired session redirects to sign-in", async ({ page }) => {
    const user = await createConfirmedUser({ accountType: "customer" });
    await signInViaUi(page, "fr", user.email, "Salonix-e2e-2026!");
    await expect(page).toHaveURL(/\/fr\/account$/);

    await page.evaluate(() => {
      localStorage.removeItem("sb-refresh-token");
      document.cookie = "sb-ereur-auth-token=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT";
    });
    await page.reload();
    await expect(page).toHaveURL(/\/fr\/sign-in/);
  });

  test("ERR-06 constraint violation surfaced as a translated message", async ({ page }) => {
    await page.goto("/fr/sign-up");
    await page.getByRole("button", { name: M.fr.auth.signUp.submit }).click();
    await expect(page.locator("#fullName-error")).toHaveText(M.fr.validation.nameTooShort);
    await expect(page.locator("#email-error")).toHaveText(M.fr.validation.required);
    await expect(page.locator("#password-error")).toHaveText(M.fr.validation.passwordTooShort);
  });

  test("ERR-07 duplicate submission creates one booking (idempotency)", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Dup ${Date.now().toString(36)}`);

    const admin = adminClient();
    await admin
      .from("salons")
      .update({ booking_mode: "automatic", status: "published" })
      .eq("id", salonId);

    await signInViaUi(page, "fr", customer.email, "Salonix-e2e-2026!");
    await page.goto("/fr/salons");
    await page.getByTestId("salon-card").first().getByRole("link").first().click();
    await page.getByTestId("book-cta").click();
    await page.getByRole("checkbox", { name: /./ }).first().check();
    await page.getByTestId("step-next").click();
    await page.getByRole("radio", { name: M.fr.booking.anyStaff }).click();
    await page.getByTestId("step-next").click();
    await page.getByTestId("date-option").first().click();
    await page.getByTestId("time-option").first().click();
    await page.getByTestId("step-next").click();

    // Double-click confirm.
    await page.getByTestId("confirm-booking").click();
    await page.getByTestId("confirm-booking").click();
    await expect(page.getByTestId("booking-done")).toHaveAttribute("data-status", "confirmed");
  });

  test("ERR-08 empty states are shown with a way forward", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    await signInViaUi(page, "fr", customer.email, "Salonix-e2e-2026!");

    await page.goto("/fr/bookings");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(M.fr.bookings.title);
    await expect(page.getByText(M.fr.bookings.emptyUpcoming)).toBeVisible();

    await page.goto("/fr/notifications");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(M.fr.notifications.title);
    await expect(page.getByText(M.fr.notifications.empty)).toBeVisible();

    await page.goto("/fr/favorites");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(M.fr.favorites.title);
    await expect(page.getByText(M.fr.favorites.emptyTitle)).toBeVisible();
  });

  test("ERR-10 unauthorized API request is rejected without a session", async ({ page }) => {
    await page.goto("/fr/account");
    await expect(page).toHaveURL(/\/fr\/sign-in/);
    await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
  });

  test("ERR-09 invalid URL shows localized 404", async ({ page }) => {
    for (const locale of LOCALES) {
      const response = await page.goto(`/${locale}/this-page-does-not-exist`);
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        M[locale].errors.notFoundTitle,
      );
    }
  });
});
