import { expect, test } from "@playwright/test";
import { adminClient, createConfirmedUser, createSalonAs } from "./support/supabase";
import { M, signInViaUi } from "./support/ui";

test.describe("Manual booking (customer request → salon approval)", { tag: "@db" }, () => {
  test("BKM-01 customer requests a booking → status pending", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Manual ${Date.now().toString(36)}`);

    const admin = adminClient();
    await admin
      .from("salons")
      .update({ booking_mode: "manual", status: "published" })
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
    await expect(page.getByTestId("booking-done")).toHaveAttribute("data-status", "pending");
    await expect(
      page.getByRole("heading", { level: 2, name: M.fr.booking.done.pendingTitle }),
    ).toBeVisible();
  });

  test("BKM-02 salon owner sees the pending request in the dashboard calendar", async ({
    page,
  }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon OwnerSees ${Date.now().toString(36)}`);

    const admin = adminClient();
    await admin
      .from("salons")
      .update({ booking_mode: "manual", status: "published" })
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
    await expect(page.getByTestId("calendar")).toContainText(
      M.fr.dashboard.workspace.bookingStatuses.pending,
    );
  });

  test("BKM-03 salon owner approves a pending request → confirmed", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Approve ${Date.now().toString(36)}`);

    const admin = adminClient();
    await admin
      .from("salons")
      .update({ booking_mode: "manual", status: "published" })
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
      .getByRole("button", { name: M.fr.dashboard.workspace.bookingActions.confirmed })
      .click();
    await expect(appointment).toContainText(M.fr.dashboard.workspace.bookingStatuses.confirmed);
  });

  test("BKM-04 salon owner rejects a pending request → rejected", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Reject ${Date.now().toString(36)}`);

    const admin = adminClient();
    await admin
      .from("salons")
      .update({ booking_mode: "manual", status: "published" })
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
      .getByRole("button", { name: M.fr.dashboard.workspace.bookingActions.rejected })
      .click();
    await page
      .getByLabel(
        M.fr.dashboard.workspace.reasonFor.replace(
          "{action}",
          M.fr.dashboard.workspace.bookingActions.rejected,
        ),
      )
      .fill("Not available");
    await page
      .getByRole("button", { name: M.fr.dashboard.workspace.bookingActions.rejected })
      .click();
    await expect(appointment).toContainText(M.fr.dashboard.workspace.bookingStatuses.rejected);
  });

  test("BKM-05 a customer cannot approve or reject another customer's request", async ({
    page,
    browser,
  }) => {
    const owner = await createConfirmedUser({ accountType: "business" });
    const customer = await createConfirmedUser({ accountType: "customer" });
    const otherCustomer = await createConfirmedUser({ accountType: "customer" });
    const salonId = await createSalonAs(owner, `Salon Isolate ${Date.now().toString(36)}`);

    const admin = adminClient();
    await admin
      .from("salons")
      .update({ booking_mode: "manual", status: "published" })
      .eq("id", salonId);

    // Customer makes a pending request.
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

    // Another customer cannot see or act on this booking.
    const otherContext = await browser.newContext();
    const otherPage = await otherContext.newPage();
    await signInViaUi(otherPage, "fr", otherCustomer.email, "Salonix-e2e-2026!");
    await otherPage.goto("/fr/bookings");
    await expect(otherPage.getByTestId("booking-list")).toHaveCount(0);
    await otherContext.close();
  });
});
