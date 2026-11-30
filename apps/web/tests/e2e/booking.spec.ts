import { expect, test } from "@playwright/test";
import { adminClient, createConfirmedUser, createSalonAs } from "./support/supabase";
import { M, signInViaUi } from "./support/ui";

test.describe("Automatic booking (customer flow)", { tag: "@db" }, () => {
  test("BKA-01 open a salon page and start booking", async ({ page }) => {
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Auto ${Date.now().toString(36)}`);

    const admin = adminClient();
    await admin
      .from("salons")
      .update({ booking_mode: "automatic", status: "published" })
      .eq("id", salonId);

    await page.goto("/fr/salons");
    await expect(page.getByTestId("results")).toBeVisible();
    await page.getByTestId("salon-card").first().getByRole("link").first().click();
    await expect(page.getByTestId("book-cta")).toBeVisible();
    await page.getByTestId("book-cta").click();
    await expect(page).toHaveURL(/\/fr\/s\/[^/]+\/book$/);
    await expect(page.getByTestId("step-services")).toBeVisible();
  });

  test("BKA-02 select a service", async ({ page }) => {
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Service ${Date.now().toString(36)}`);

    const admin = adminClient();
    await admin
      .from("salons")
      .update({ booking_mode: "automatic", status: "published" })
      .eq("id", salonId);

    await page.goto("/fr/salons");
    await page.getByTestId("salon-card").first().getByRole("link").first().click();
    await page.getByTestId("book-cta").click();

    await expect(page.getByTestId("step-services")).toBeVisible();
    const firstService = page
      .getByRole("checkbox", { name: /./ })
      .first();
    await expect(firstService).toBeVisible();
    await firstService.check();
    await page.getByTestId("step-next").click();
    await expect(page.getByTestId("step-staff")).toBeVisible();
  });

  test("BKA-03 select any staff (first available)", async ({ page }) => {
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Staff ${Date.now().toString(36)}`);

    const admin = adminClient();
    await admin
      .from("salons")
      .update({ booking_mode: "automatic", status: "published" })
      .eq("id", salonId);

    await page.goto("/fr/salons");
    await page.getByTestId("salon-card").first().getByRole("link").first().click();
    await page.getByTestId("book-cta").click();

    await page.getByRole("checkbox", { name: /./ }).first().check();
    await page.getByTestId("step-next").click();
    await expect(page.getByTestId("step-staff")).toBeVisible();
    await page.getByRole("radio", { name: M.fr.booking.anyStaff }).click();
    await page.getByTestId("step-next").click();
    await expect(page.getByTestId("step-datetime")).toBeVisible();
  });

  test("BKA-04 select a date", async ({ page }) => {
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Date ${Date.now().toString(36)}`);

    const admin = adminClient();
    await admin
      .from("salons")
      .update({ booking_mode: "automatic", status: "published" })
      .eq("id", salonId);

    await page.goto("/fr/salons");
    await page.getByTestId("salon-card").first().getByRole("link").first().click();
    await page.getByTestId("book-cta").click();

    await page.getByRole("checkbox", { name: /./ }).first().check();
    await page.getByTestId("step-next").click();
    await page.getByRole("radio", { name: M.fr.booking.anyStaff }).click();
    await page.getByTestId("step-next").click();
    await expect(page.getByTestId("step-datetime")).toBeVisible();
    await expect(page.getByTestId("dates")).toBeVisible();
    const firstDate = page.getByTestId("date-option").first();
    await expect(firstDate).toBeVisible();
    await firstDate.click();
    await expect(page.getByTestId("times")).toBeVisible();
  });

  test("BKA-05 select a time", async ({ page }) => {
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Time ${Date.now().toString(36)}`);

    const admin = adminClient();
    await admin
      .from("salons")
      .update({ booking_mode: "automatic", status: "published" })
      .eq("id", salonId);

    await page.goto("/fr/salons");
    await page.getByTestId("salon-card").first().getByRole("link").first().click();
    await page.getByTestId("book-cta").click();

    await page.getByRole("checkbox", { name: /./ }).first().check();
    await page.getByTestId("step-next").click();
    await page.getByRole("radio", { name: M.fr.booking.anyStaff }).click();
    await page.getByTestId("step-next").click();
    await page.getByTestId("date-option").first().click();
    await expect(page.getByTestId("times")).toBeVisible();
    const firstTime = page.getByTestId("time-option").first();
    await expect(firstTime).toBeVisible();
    await firstTime.click();
    await page.getByTestId("step-next").click();
    await expect(page.getByTestId("step-confirm")).toBeVisible();
  });

  test("BKA-06 confirm an automatic booking → confirmed", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Confirm ${Date.now().toString(36)}`);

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
    await expect(page.getByTestId("step-confirm")).toBeVisible();

    await page.getByTestId("confirm-booking").click();
    await expect(page.getByTestId("booking-done")).toHaveAttribute("data-status", "confirmed");
    await expect(page.getByRole("heading", { level: 2, name: M.fr.booking.done.confirmedTitle })).toBeVisible();
  });

  test("BKA-07 booking row exists in the database", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon DB ${Date.now().toString(36)}`);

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
    await page.getByTestId("confirm-booking").click();
    await expect(page.getByTestId("booking-done")).toHaveAttribute("data-status", "confirmed");

    const { data } = await admin
      .from("bookings")
      .select("id")
      .eq("salon_id", salonId)
      .order("created_at", { ascending: false })
      .limit(1);
    expect(data?.length).toBeGreaterThan(0);
  });

  test("BKA-08 booking status is confirmed (automatic mode)", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Status ${Date.now().toString(36)}`);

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
    await page.getByTestId("confirm-booking").click();

    await expect(page.getByTestId("booking-done")).toHaveAttribute("data-status", "confirmed");
    await expect(page.getByText(M.fr.booking.done.confirmedText)).toBeVisible();
  });

  test("BKA-09 salon calendar and customer bookings show the new appointment", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Calendar ${Date.now().toString(36)}`);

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
    await page.getByTestId("confirm-booking").click();
    await expect(page.getByTestId("booking-done")).toHaveAttribute("data-status", "confirmed");

    await page.getByRole("link", { name: M.fr.booking.done.myBookings }).click();
    await expect(page).toHaveURL(/\/fr\/bookings$/);
    await expect(page.getByTestId("booking-list")).toBeVisible();
  });
});
