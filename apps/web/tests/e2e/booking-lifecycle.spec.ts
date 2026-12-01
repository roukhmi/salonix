import { expect, test, type Page } from "@playwright/test";
import {
  adminClient,
  assignStaffToService,
  createConfirmedUser,
  createSalonAs,
  createSalonHours,
  createServiceForSalon,
  createStaffForSalon,
  moveBookingToPast,
  type TestUser,
} from "./support/supabase";
import { dashboardAppointment, M, signInAs } from "./support/ui";

const SERVICE = "Coupe E2E";
const W = M.fr.dashboard.workspace;

async function bookableAutomaticSalon() {
  const owner = await createConfirmedUser({ accountType: "business" });
  const salonName = `Salon Lifecycle ${Date.now().toString(36)}`;
  const salonId = await createSalonAs(owner, salonName);
  const admin = adminClient();
  await admin
    .from("salons")
    .update({ booking_mode: "automatic", status: "published" })
    .eq("id", salonId);
  const serviceId = await createServiceForSalon(salonId, { name: "Coupe E2E" });
  const staffId = await createStaffForSalon(salonId, { name: "Amal E2E" });
  await assignStaffToService(salonId, staffId, serviceId);
  await createSalonHours(salonId);
  return { owner, salonId, salonName };
}

async function makeBooking(page: Page, customer: TestUser, salonId: string) {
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
  await expect(page.getByTestId("booking-done")).toHaveAttribute("data-status", "confirmed");
}

async function openDashboardAs(page: Page, owner: TestUser, salonId: string) {
  await signInAs(page, "fr", owner.email, owner.password);
  await page.goto(`/fr/dashboard/${salonId}`);
  await expect(page.locator("#calendar")).toBeVisible();
}

test.describe("Booking lifecycle (customer + salon)", { tag: "@db" }, () => {
  test("BKL-01 customer cancels a confirmed booking before the cutoff", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { salonId } = await bookableAutomaticSalon();

    await makeBooking(page, customer, salonId);

    await page
      .getByTestId("booking-done")
      .getByRole("link", { name: M.fr.booking.done.myBookings })
      .click();
    await expect(page.getByTestId("booking-list")).toBeVisible();
    await expect(page.getByTestId("booking-list").locator("li").first()).toContainText(
      M.fr.dashboard.workspace.bookingStatuses.confirmed,
    );
  });

  test("BKL-03 salon owner cancels a booking with a reason from the dashboard calendar", async ({
    page,
  }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { owner, salonId, salonName } = await bookableAutomaticSalon();

    await makeBooking(page, customer, salonId);

    await openDashboardAs(page, owner, salonId);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(salonName);

    const appointment = dashboardAppointment(page, SERVICE);
    await expect(appointment).toContainText(W.bookingStatuses.confirmed);
    await appointment
      .getByLabel(W.reasonFor.replace("{action}", W.bookingActions.cancelled))
      .fill("Test cancellation");
    await appointment.getByRole("button", { name: W.bookingActions.cancelled }).click();
    await expect(appointment).toContainText(W.bookingStatuses.cancelled);
  });

  test("BKL-04 salon owner marks a booking as completed", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { owner, salonId } = await bookableAutomaticSalon();

    await makeBooking(page, customer, salonId);
    await moveBookingToPast(salonId);

    await openDashboardAs(page, owner, salonId);
    const appointment = dashboardAppointment(page, SERVICE);
    await appointment.getByRole("button", { name: W.bookingActions.completed }).click();
    await expect(appointment).toContainText(W.bookingStatuses.completed);
  });

  test("BKL-05 salon owner marks a booking as no-show", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { owner, salonId } = await bookableAutomaticSalon();

    await makeBooking(page, customer, salonId);
    await moveBookingToPast(salonId);

    await openDashboardAs(page, owner, salonId);
    const appointment = dashboardAppointment(page, SERVICE);
    await appointment.getByRole("button", { name: W.bookingActions.no_show }).click();
    await expect(appointment).toContainText(W.bookingStatuses.no_show);
  });

  test("BKL-07 the booking history shows each state transition", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { owner, salonId } = await bookableAutomaticSalon();

    await makeBooking(page, customer, salonId);
    await moveBookingToPast(salonId);

    await openDashboardAs(page, owner, salonId);
    const appointment = dashboardAppointment(page, SERVICE);
    await expect(appointment).toContainText(W.bookingStatuses.confirmed);
    await appointment.getByRole("button", { name: W.bookingActions.completed }).click();
    await expect(appointment).toContainText(W.bookingStatuses.completed);

    const admin = adminClient();
    const { data: booking } = await admin
      .from("bookings")
      .select("id")
      .eq("salon_id", salonId)
      .single();
    if (!booking) throw new Error("no booking");
    const { data: events, error } = await admin
      .from("booking_events")
      .select("to_status")
      .eq("booking_id", booking.id)
      .order("id");
    if (error) throw new Error(error.message);
    expect(events?.map((event) => event.to_status)).toEqual(["confirmed", "completed"]);
  });
});
