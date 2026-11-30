import { expect, test } from "@playwright/test";
import { adminClient, createConfirmedUser, createSalonAs } from "./support/supabase";
import { M, signInViaUi } from "./support/ui";

test.describe("Notifications", { tag: "@db" }, () => {
  test("NOT-01 a booking request creates a notification for the salon owner", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Notify ${Date.now().toString(36)}`);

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

    // The salon owner should have a request notification.
    await page.getByRole("button", { name: M.fr.nav.signOut }).click();
    await expect(page).toHaveURL(/\/fr$/);

    await signInViaUi(page, "fr", owner.email, "Salonix-e2e-2026!");
    await page.goto("/fr/notifications");
    await expect(page.getByTestId("notification-list")).toBeVisible();
    await expect(page.getByTestId("notification-list")).toContainText(M.fr.nav.bookings);
  });

  test("NOT-06 mark a notification as read and all as read", async ({ page }) => {
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Read ${Date.now().toString(36)}`);

    const admin = adminClient();
    await admin
      .from("salons")
      .update({ booking_mode: "manual", status: "published" })
      .eq("id", salonId);

    // Create a pending booking so a notification exists.
    const customer = await createConfirmedUser({ accountType: "customer" });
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

    await page.getByRole("button", { name: M.fr.nav.signOut }).click();
    await signInViaUi(page, "fr", owner.email, "Salonix-e2e-2026!");
    await page.goto("/fr/notifications");
    await expect(page.getByTestId("notification-list")).toBeVisible();

    const first = page.getByTestId("notification-list").locator("li").first();
    await first.getByRole("button", { name: M.fr.notifications.markRead }).click();
    await expect(first).not.toBeVisible();

    // Mark all as read.
    await page.getByRole("button", { name: M.fr.notifications.markAllRead }).click();
    await expect(page.getByTestId("notification-list")).toContainText(M.fr.notifications.empty);
  });

  test("NOT-07 notification rows are stored in the database with payload", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon DB ${Date.now().toString(36)}`);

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

    await page.getByRole("button", { name: M.fr.nav.signOut }).click();
    await signInViaUi(page, "fr", owner.email, "Salonix-e2e-2026!");
    await page.goto("/fr/notifications");

    const admin2 = adminClient();
    const { data: notifications } = await admin2
      .from("notifications")
      .select("id, type, payload, read_at, user_id")
      .eq("user_id", owner.id)
      .order("created_at", { ascending: false })
      .limit(5);
    expect(notifications?.length).toBeGreaterThan(0);
    const request = notifications!.find((n) => n.type === "booking_request");
    expect(request).toBeTruthy();
    expect(request!.payload).toBeTruthy();
    expect(request!.read_at).toBeNull();
  });
});
