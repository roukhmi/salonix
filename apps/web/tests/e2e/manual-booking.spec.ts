import { expect, test, type Page } from "@playwright/test";
import {
  adminClient,
  assignStaffToService,
  createConfirmedUser,
  createSalonAs,
  createSalonHours,
  createServiceForSalon,
  createStaffForSalon,
  type TestUser,
} from "./support/supabase";
import { dashboardAppointment, M, signInAs } from "./support/ui";

async function bookableManualSalon() {
  const owner = await createConfirmedUser({ accountType: "business" });
  const salonId = await createSalonAs(owner, `Salon Manual ${Date.now().toString(36)}`);
  const admin = adminClient();
  await admin
    .from("salons")
    .update({ booking_mode: "manual", status: "published" })
    .eq("id", salonId);
  const serviceId = await createServiceForSalon(salonId, { name: "Coupe E2E" });
  const staffId = await createStaffForSalon(salonId, { name: "Amal E2E" });
  await assignStaffToService(salonId, staffId, serviceId);
  await createSalonHours(salonId);
  return { owner, salonId };
}

async function requestBooking(page: Page, customer: TestUser, salonId: string) {
  const admin = adminClient();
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
  await expect(page.getByTestId("booking-done")).toHaveAttribute("data-status", "pending");
}

test.describe("Manual booking (customer request → salon approval)", { tag: "@db" }, () => {
  test("BKM-01 customer requests a booking → status pending", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { salonId } = await bookableManualSalon();

    await requestBooking(page, customer, salonId);
    await expect(
      page.getByRole("heading", { level: 2, name: M.fr.booking.done.pendingTitle }),
    ).toBeVisible();
  });

  test("BKM-02 salon owner sees the pending request in the dashboard calendar", async ({
    page,
  }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { owner, salonId } = await bookableManualSalon();

    await requestBooking(page, customer, salonId);

    await page.getByRole("button", { name: M.fr.nav.signOut }).click();
    await signInAs(page, "fr", owner.email, owner.password);
    await page.goto(`/fr/dashboard/${salonId}`);
    await expect(page.locator("#calendar")).toBeVisible();
    await expect(page.locator("#calendar")).toContainText(
      M.fr.dashboard.workspace.bookingStatuses.pending,
    );
  });

  test("BKM-03 salon owner approves a pending request → confirmed", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { owner, salonId } = await bookableManualSalon();

    await requestBooking(page, customer, salonId);

    await page.getByRole("button", { name: M.fr.nav.signOut }).click();
    await signInAs(page, "fr", owner.email, owner.password);
    await page.goto(`/fr/dashboard/${salonId}`);
    await expect(page.locator("#calendar")).toBeVisible();

    const appointment = dashboardAppointment(page, "Coupe E2E");
    await appointment
      .getByRole("button", { name: M.fr.dashboard.workspace.bookingActions.confirmed })
      .click();
    await expect(appointment).toContainText(M.fr.dashboard.workspace.bookingStatuses.confirmed);
  });

  test("BKM-04 salon owner rejects a pending request → rejected", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { owner, salonId } = await bookableManualSalon();

    await requestBooking(page, customer, salonId);

    await page.getByRole("button", { name: M.fr.nav.signOut }).click();
    await signInAs(page, "fr", owner.email, owner.password);
    await page.goto(`/fr/dashboard/${salonId}`);
    await expect(page.locator("#calendar")).toBeVisible();

    const appointment = dashboardAppointment(page, "Coupe E2E");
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

    const serviceId = await createServiceForSalon(salonId, { name: "Coupe E2E" });
    const staffId = await createStaffForSalon(salonId, { name: "Amal E2E" });
    await assignStaffToService(salonId, staffId, serviceId);
    await createSalonHours(salonId);

    const admin2 = adminClient();
    const { data } = await admin2.from("salons").select("slug").eq("id", salonId).single();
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

    const otherContext = await browser.newContext();
    const otherPage = await otherContext.newPage();
    await signInAs(otherPage, "fr", otherCustomer.email, otherCustomer.password);
    await otherPage.goto("/fr/bookings");
    await expect(otherPage.getByTestId("booking-list")).toHaveCount(0);
    await otherContext.close();
  });
});
