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

async function bookableManualSalon() {
  const owner = await createConfirmedUser({ accountType: "business" });
  const salonId = await createSalonAs(owner, `Salon Notify ${Date.now().toString(36)}`);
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

test.describe("Notifications", { tag: "@db" }, () => {
  test("NOT-01 a booking request creates a notification for the salon owner", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { owner, salonId } = await bookableManualSalon();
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

    await page.getByRole("button", { name: M.fr.nav.signOut }).click();
    await expect(page).toHaveURL(/\/fr$/);

    await signInAs(page, "fr", owner.email, owner.password);
    await page.goto("/fr/notifications");
    await expect(page.getByTestId("notification-list")).toBeVisible();
    await expect(page.getByTestId("notification-list")).toContainText(M.fr.nav.bookings);
  });

  test("NOT-06 mark a notification as read and all as read", async ({ page }) => {
    const { owner, salonId } = await bookableManualSalon();
    const admin = adminClient();
    const { data } = await admin.from("salons").select("slug").eq("id", salonId).single();
    const slug = data?.slug;
    if (!slug) throw new Error("no slug");

    const customer = await createConfirmedUser({ accountType: "customer" });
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

    await page.getByRole("button", { name: M.fr.nav.signOut }).click();
    await signInAs(page, "fr", owner.email, owner.password);
    await page.goto("/fr/notifications");
    await expect(page.getByTestId("notification-list")).toBeVisible();

    const first = page.getByTestId("notification-list").locator("li").first();
    await first.getByRole("button", { name: M.fr.notifications.markRead }).click();
    await expect(first).not.toBeVisible();

    await page.getByRole("button", { name: M.fr.notifications.markAllRead }).click();
    await expect(page.getByTestId("notification-list")).toContainText(M.fr.notifications.empty);
  });

  test("NOT-07 notification rows are stored in the database with payload", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { owner, salonId } = await bookableManualSalon();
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

    await page.getByRole("button", { name: M.fr.nav.signOut }).click();
    await signInAs(page, "fr", owner.email, owner.password);
    await page.goto("/fr/notifications");

    const notifications = await admin
      .from("notifications")
      .select("id, type, payload, read_at, user_id")
      .eq("user_id", owner.id)
      .order("created_at", { ascending: false })
      .limit(5);
    expect(notifications.data?.length).toBeGreaterThan(0);
    const request = notifications.data!.find((n) => n.type === "booking_request");
    expect(request).toBeTruthy();
    expect(request!.payload).toBeTruthy();
    expect(request!.read_at).toBeNull();
  });
});
