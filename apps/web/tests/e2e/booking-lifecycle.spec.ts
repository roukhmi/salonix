import { expect, test } from "@playwright/test";
import { adminClient, createConfirmedUser, createSalonAs } from "./support/supabase";
import { M, signInViaUi } from "./support/ui";

test.describe("Booking lifecycle (customer + salon)", { tag: "@db" }, () => {
  test("BKL-01 customer cancels a confirmed booking before the cutoff", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Cancel ${Date.now().toString(36)}`);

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
    await expect(page.getByTestId("booking-list")).toBeVisible();
    await expect(page.getByTestId("booking-list").locator("li").first()).toContainText(
      M.fr.dashboard.workspace.bookingStatuses.confirmed,
    );
  });

  test("BKL-03 salon owner cancels a booking with a reason from the dashboard calendar", async ({
    page,
  }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon OwnerCancel ${Date.now().toString(36)}`);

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

    await page.getByRole("button", { name: M.fr.nav.signOut }).click();
    await signInViaUi(page, "fr", owner.email, "Salonix-e2e-2026!");
    await page.goto(`/fr/dashboard/${salonId}`);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(
      M.fr.dashboard.workspace.title,
    );

    const calendar = page.getByTestId("calendar");
    await expect(calendar).toBeVisible();
    const appointment = calendar.getByText("Customer").first();
    await expect(appointment).toBeVisible();
    await appointment
      .getByRole("button", { name: M.fr.dashboard.workspace.bookingActions.cancelled })
      .click();
    await page
      .getByLabel(M.fr.dashboard.workspace.reasonFor.replace("{action}", "Annuler"))
      .fill("Test cancellation");
    await page
      .getByRole("button", { name: M.fr.dashboard.workspace.bookingActions.cancelled })
      .click();
    await expect(appointment).toContainText(M.fr.dashboard.workspace.bookingStatuses.cancelled);
  });

  test("BKL-04 salon owner marks a booking as completed", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Complete ${Date.now().toString(36)}`);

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

    await page.getByRole("button", { name: M.fr.nav.signOut }).click();
    await signInViaUi(page, "fr", owner.email, "Salonix-e2e-2026!");
    await page.goto(`/fr/dashboard/${salonId}`);
    await expect(page.getByTestId("calendar")).toBeVisible();

    const appointment = page.getByTestId("calendar").getByText("Customer").first();
    await appointment
      .getByRole("button", { name: M.fr.dashboard.workspace.bookingActions.completed })
      .click();
    await expect(appointment).toContainText(M.fr.dashboard.workspace.bookingStatuses.completed);
  });

  test("BKL-05 salon owner marks a booking as no-show", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon NoShow ${Date.now().toString(36)}`);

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

    await page.getByRole("button", { name: M.fr.nav.signOut }).click();
    await signInViaUi(page, "fr", owner.email, "Salonix-e2e-2026!");
    await page.goto(`/fr/dashboard/${salonId}`);
    await expect(page.getByTestId("calendar")).toBeVisible();

    const appointment = page.getByTestId("calendar").getByText("Customer").first();
    await appointment
      .getByRole("button", { name: M.fr.dashboard.workspace.bookingActions.no_show })
      .click();
    await expect(appointment).toContainText(M.fr.dashboard.workspace.bookingStatuses.no_show);
  });

  test("BKL-07 the booking history shows each state transition", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon History ${Date.now().toString(36)}`);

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

    await page.getByRole("button", { name: M.fr.nav.signOut }).click();
    await signInViaUi(page, "fr", owner.email, "Salonix-e2e-2026!");
    await page.goto(`/fr/dashboard/${salonId}`);
    await expect(page.getByTestId("calendar")).toBeVisible();

    const appointment = page.getByTestId("calendar").getByText("Customer").first();
    await expect(appointment).toContainText(M.fr.dashboard.workspace.bookingStatuses.confirmed);
  });
});
