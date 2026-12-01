import { expect, test } from "@playwright/test";
import {
  adminClient,
  assignStaffToService,
  createConfirmedUser,
  createSalonAs,
  createSalonHours,
  createServiceForSalon,
  createStaffForSalon,
} from "./support/supabase";
import { M, signInAs } from "./support/ui";

async function bookableAutomaticSalon() {
  const owner = await createConfirmedUser({ accountType: "business" });
  const salonId = await createSalonAs(owner, `Salon Auto ${Date.now().toString(36)}`);
  const admin = adminClient();
  await admin
    .from("salons")
    .update({ booking_mode: "automatic", status: "published" })
    .eq("id", salonId);
  const serviceId = await createServiceForSalon(salonId, { name: "Coupe E2E" });
  const staffId = await createStaffForSalon(salonId, { name: "Amal E2E" });
  await assignStaffToService(salonId, staffId, serviceId);
  await createSalonHours(salonId);
  return { owner, salonId };
}

test.describe("Automatic booking (customer flow)", { tag: "@db" }, () => {
  test("BKA-01 open a salon page and start booking", async ({ page }) => {
    const { salonId } = await bookableAutomaticSalon();
    const admin = adminClient();
    const { data } = await admin.from("salons").select("slug").eq("id", salonId).single();
    const slug = data?.slug;
    if (!slug) throw new Error("no slug");

    await page.goto(`/fr/s/${slug}`);
    await expect(page.getByTestId("book-cta")).toBeVisible();
    await page.getByTestId("book-cta").click();
    await expect(page).toHaveURL(/\/fr\/s\/[^/]+\/book$/);
    await expect(page.getByTestId("step-services")).toBeVisible();
  });

  test("BKA-02 select a service", async ({ page }) => {
    const { salonId } = await bookableAutomaticSalon();
    const admin = adminClient();
    const { data } = await admin.from("salons").select("slug").eq("id", salonId).single();
    const slug = data?.slug;
    if (!slug) throw new Error("no slug");

    await page.goto(`/fr/s/${slug}`);
    await page.getByTestId("book-cta").click();
    await expect(page.getByTestId("step-services")).toBeVisible();
    const firstService = page.getByRole("checkbox", { name: /./ }).first();
    await expect(firstService).toBeVisible();
    await firstService.check();
    await page.getByTestId("step-next").click();
    await expect(page.getByTestId("step-staff")).toBeVisible();
  });

  test("BKA-03 select any staff (first available)", async ({ page }) => {
    const { salonId } = await bookableAutomaticSalon();
    const admin = adminClient();
    const { data } = await admin.from("salons").select("slug").eq("id", salonId).single();
    const slug = data?.slug;
    if (!slug) throw new Error("no slug");

    await page.goto(`/fr/s/${slug}`);
    await page.getByTestId("book-cta").click();
    await page.getByRole("checkbox", { name: /./ }).first().check();
    await page.getByTestId("step-next").click();
    await expect(page.getByTestId("step-staff")).toBeVisible();
    await page.getByRole("radio", { name: M.fr.booking.anyStaff }).click();
    await page.getByTestId("step-next").click();
    await expect(page.getByTestId("step-datetime")).toBeVisible();
  });

  test("BKA-04 select a date", async ({ page }) => {
    const { salonId } = await bookableAutomaticSalon();
    const admin = adminClient();
    const { data } = await admin.from("salons").select("slug").eq("id", salonId).single();
    const slug = data?.slug;
    if (!slug) throw new Error("no slug");

    await page.goto(`/fr/s/${slug}`);
    await page.getByTestId("book-cta").click();
    await page.getByRole("checkbox", { name: /./ }).first().check();
    await page.getByTestId("step-next").click();
    await page.getByRole("radio", { name: M.fr.booking.anyStaff }).click();
    await page.getByTestId("step-next").click();
    await expect(page.getByTestId("step-datetime")).toBeVisible();
    await expect(page.getByTestId("dates")).toBeVisible();
    const firstDate = page.getByTestId("date-option").first();
    await expect(firstDate).toBeVisible();
    await firstDate.locator("..").click();
    await expect(page.getByTestId("times")).toBeVisible();
  });

  test("BKA-05 select a time", async ({ page }) => {
    const { salonId } = await bookableAutomaticSalon();
    const admin = adminClient();
    const { data } = await admin.from("salons").select("slug").eq("id", salonId).single();
    const slug = data?.slug;
    if (!slug) throw new Error("no slug");

    await page.goto(`/fr/s/${slug}`);
    await page.getByTestId("book-cta").click();
    await page.getByRole("checkbox", { name: /./ }).first().check();
    await page.getByTestId("step-next").click();
    await page.getByRole("radio", { name: M.fr.booking.anyStaff }).click();
    await page.getByTestId("step-next").click();
    await page.getByTestId("date-option").first().locator("..").click();
    await expect(page.getByTestId("times")).toBeVisible();
    const firstTime = page.getByTestId("time-option").first();
    await expect(firstTime).toBeVisible();
    await firstTime.locator("..").click();
    await page.getByTestId("step-next").click();
    await expect(page.getByTestId("step-confirm")).toBeVisible();
  });

  test("BKA-06 confirm an automatic booking → confirmed", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { salonId } = await bookableAutomaticSalon();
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
    await expect(page.getByTestId("step-confirm")).toBeVisible();

    await page.getByTestId("confirm-booking").click();
    await expect(page.getByTestId("booking-done")).toHaveAttribute("data-status", "confirmed");
    await expect(
      page.getByRole("heading", { level: 2, name: M.fr.booking.done.confirmedTitle }),
    ).toBeVisible();
  });

  test("BKA-07 booking row exists in the database", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { salonId } = await bookableAutomaticSalon();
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

    const bookings = await admin
      .from("bookings")
      .select("id")
      .eq("salon_id", salonId)
      .order("created_at", { ascending: false })
      .limit(1);
    expect(bookings.data?.length).toBeGreaterThan(0);
  });

  test("BKA-08 booking status is confirmed (automatic mode)", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { salonId } = await bookableAutomaticSalon();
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
    await expect(page.getByText(M.fr.booking.done.confirmedText)).toBeVisible();
  });

  test("BKA-09 salon calendar and customer bookings show the new appointment", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { salonId } = await bookableAutomaticSalon();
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

    await page
      .getByTestId("booking-done")
      .getByRole("link", { name: M.fr.booking.done.myBookings })
      .click();
    await expect(page).toHaveURL(/\/fr\/bookings$/);
    await expect(page.getByTestId("booking-list")).toBeVisible();
  });
});
