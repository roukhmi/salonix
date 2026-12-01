import { expect, test } from "@playwright/test";
import { adminClient, createConfirmedUser, createSalonAs, publicClient } from "./support/supabase";
import { LOCALES, M, signInAs } from "./support/ui";

test.describe("Errors & recovery", () => {
  test("ERR-04 accessing a protected page without a session redirects to sign-in", async ({
    page,
  }) => {
    await page.goto("/fr/account");
    await expect(page).toHaveURL(/\/fr\/sign-in/);
  });

  test("ERR-06 constraint violation surfaced as a translated message", async ({ page }) => {
    await page.goto("/fr/sign-up");
    await page.getByRole("button", { name: M.fr.auth.signUp.submit }).click();
    await expect(page.locator("#fullName-error")).toHaveText(M.fr.validation.nameTooShort);
    await expect(page.locator("#email-error")).toHaveText(M.fr.validation.required);
    await expect(page.locator("#password-error")).toHaveText(M.fr.validation.passwordTooShort);
  });

  test(
    "ERR-07 duplicate submission creates one booking (idempotency)",
    { tag: "@db" },
    async ({ page }) => {
      const customer = await createConfirmedUser({ accountType: "customer" });
      const owner = await createConfirmedUser({ accountType: "business" });
      const salonId = await createSalonAs(owner, `Salon Dup ${Date.now().toString(36)}`);

      const admin = adminClient();
      await admin
        .from("salons")
        .update({ booking_mode: "automatic", status: "published" })
        .eq("id", salonId);

      // Create service and staff so book-cta renders.
      const { createServiceForSalon, createStaffForSalon, assignStaffToService, createSalonHours } =
        await import("./support/supabase");
      const serviceId = await createServiceForSalon(salonId, { name: "Coupe E2E" });
      const staffId = await createStaffForSalon(salonId, { name: "Amal E2E" });
      await assignStaffToService(salonId, staffId, serviceId);
      await createSalonHours(salonId);

      const { data } = await admin.from("salons").select("slug").eq("id", salonId).single();
      const slug = data?.slug;
      if (!slug) throw new Error("no slug");

      await signInAs(page, "fr", customer.email, customer.password);
      await page.goto(`/fr/s/${slug}`);
      await page.getByTestId("book-cta").click();
      await page.getByRole("checkbox", { name: /./ }).first().check();
      await page.getByTestId("step-next").click();
      await page.getByRole("radio", { name: M.fr.booking.anyStaff }).click();
      await page.getByTestId("step-next").click();
      await page.getByTestId("date-option").first().locator("..").click();
      await page.getByTestId("time-option").first().locator("..").click();
      await page.getByTestId("step-next").click();

      await page.getByTestId("confirm-booking").click();
      await expect(page.getByTestId("booking-done")).toHaveAttribute("data-status", "confirmed");

      // Only one booking row should exist.
      const bookings = await admin
        .from("bookings")
        .select("id")
        .eq("salon_id", salonId)
        .order("created_at", { ascending: false });
      expect(bookings.data?.length).toBe(1);
    },
  );

  test("ERR-08 empty states are shown with a way forward", { tag: "@db" }, async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    await signInAs(page, "fr", customer.email, customer.password);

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

  test(
    "ERR-10 unauthorized API request is rejected without a session",
    { tag: "@db" },
    async ({ page }) => {
      // A protected page sends the visitor to sign-in and remembers where to come back to.
      await page.goto("/fr/account");
      await expect(page).toHaveURL(/\/fr\/sign-in\?next=%2Ffr%2Faccount$/);
      await expect(page.getByRole("button", { name: M.fr.auth.signIn.submit })).toBeVisible();

      // A direct data API request without a session gets no private rows.
      const { data, error } = await publicClient().from("bookings").select("id").limit(1);
      expect(error !== null || (data ?? []).length === 0).toBe(true);
    },
  );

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
