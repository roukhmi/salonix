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
  const salonName = `Salon Notify ${Date.now().toString(36)}`;
  const salonId = await createSalonAs(owner, salonName);
  const admin = adminClient();
  await admin
    .from("salons")
    .update({ booking_mode: "manual", status: "published" })
    .eq("id", salonId);
  const serviceId = await createServiceForSalon(salonId, { name: "Coupe E2E" });
  const staffId = await createStaffForSalon(salonId, { name: "Amal E2E" });
  await assignStaffToService(salonId, staffId, serviceId);
  await createSalonHours(salonId);
  return { owner, salonId, salonName };
}

test.describe("Notifications", { tag: "@db" }, () => {
  test("NOT-01 a booking request creates a notification for the salon owner", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const { owner, salonId, salonName } = await bookableManualSalon();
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
    await expect(page.getByTestId("notification-list")).toContainText(salonName);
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

    const list = page.getByTestId("notification-list");
    const markRead = list.getByRole("button", { name: M.fr.notifications.markRead });
    const unreadCount = async () =>
      (
        await admin
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", owner.id)
          .is("read_at", null)
      ).count;

    // One notification.
    const unread = list.locator('li[data-read="false"]');
    await expect(unread.first()).toBeVisible();
    const before = await unread.count();
    await markRead.first().click();
    await expect(unread).toHaveCount(before - 1);
    expect(await unreadCount()).toBe(before - 1);

    // All notifications.
    await admin.from("notifications").update({ read_at: null }).eq("user_id", owner.id);
    await page.reload();
    await expect(markRead).toHaveCount(before);
    await page.getByRole("button", { name: M.fr.notifications.markAllRead }).click();
    await expect(markRead).toHaveCount(0);
    await expect(page.getByRole("button", { name: M.fr.notifications.markAllRead })).toHaveCount(0);
    expect(await unreadCount()).toBe(0);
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
    const request = notifications.data!.find((n) => n.type === "booking_requested");
    expect(request).toBeTruthy();
    expect(request!.payload).toBeTruthy();
    expect(request!.read_at).toBeNull();
  });
});
