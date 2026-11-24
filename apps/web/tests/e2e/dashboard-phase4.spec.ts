import { expect, test } from "@playwright/test";
import { adminClient, createConfirmedUser, createSalonAs } from "./support/supabase";
import { M, signInViaUi } from "./support/ui";

const w = M.fr.dashboard.workspace;

test.describe("Phase 4 salon dashboard", { tag: "@db" }, () => {
  test("ONB-02 profile, catalogue, schedule, publication and walk-in lifecycle", async ({
    page,
  }) => {
    test.slow();
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Phase 4 ${Date.now().toString(36)}`);
    const admin = adminClient();
    const { data: salon } = await admin.from("salons").select("slug").eq("id", salonId).single();
    const name = `Salon Dashboard ${Date.now().toString(36)}`;

    await signInViaUi(page, "fr", owner.email, owner.password);
    await expect(page).toHaveURL(/\/fr\/dashboard$/);
    await page.goto(`/fr/dashboard/${salonId}`);

    const settings = page.locator("#settings");
    await settings.getByLabel(w.name).fill(name);
    await settings.getByLabel(w.description).fill("Profil géré par le propriétaire.");
    await settings.getByRole("button", { name: w.save }).click();
    await expect(page.getByRole("status")).toContainText(w.notices.saved);

    await settings
      .locator('input[name="file"]')
      .first()
      .setInputFiles({
        name: "salon.png",
        mimeType: "image/png",
        buffer: Buffer.from(
          "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p/kAAAAASUVORK5CYII=",
          "base64",
        ),
      });
    await settings.getByRole("button", { name: w.upload }).first().click();
    await expect(page.getByRole("status")).toContainText(w.notices.imageSaved);

    const team = page.locator("#team");
    const staffName = "Amal E2E";
    await team.getByLabel(w.staffName).fill(staffName);
    await team.getByRole("button", { name: w.addStaff }).click();
    await expect(page.getByRole("status")).toContainText(w.notices.staffAdded);

    const services = page.locator("#services");
    const serviceName = "Coupe E2E";
    await services.getByLabel(w.serviceName).fill(serviceName);
    await services.getByRole("button", { name: w.addService }).click();
    await expect(page.getByRole("status")).toContainText(w.notices.serviceAdded);

    const assignment = team.getByRole("button", {
      name: w.assignServiceToStaff.replace("{service}", serviceName).replace("{staff}", staffName),
    });
    await assignment.click();
    await expect(page.getByRole("status")).toContainText(w.notices.assignmentSaved);

    const nowLocal = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Casablanca",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const tomorrowUtc = new Date(`${nowLocal}T12:00:00.000Z`);
    tomorrowUtc.setUTCDate(tomorrowUtc.getUTCDate() + 1);
    const appointmentDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Casablanca",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(tomorrowUtc);
    const weekday = new Date(`${appointmentDate}T00:00:00.000Z`).getUTCDay();
    const isoWeekday = weekday === 0 ? 7 : weekday;

    const hours = page.locator("#hours");
    await hours.getByLabel(w.weekday).selectOption(String(isoWeekday));
    await hours.getByLabel(w.opensAt).fill("08:00");
    await hours.getByLabel(w.closesAt).fill("20:00");
    await hours.getByRole("button", { name: w.addHours }).click();
    await expect(page.getByRole("status")).toContainText(w.notices.hoursAdded);

    await page.locator("#publishing").getByRole("button", { name: w.publish }).click();
    await expect(page.getByRole("status")).toContainText(w.notices.published);
    await expect(page.getByRole("link", { name: w.viewProfile })).toHaveAttribute(
      "href",
      `/fr/s/${salon!.slug}`,
    );

    const calendar = page.locator("#calendar");
    await calendar.getByLabel(w.clientName).fill("Nadia E2E");
    await calendar.locator('input[name="localDate"]').fill(appointmentDate);
    await calendar.locator('input[name="localTime"]').fill("10:00");
    await calendar.locator('select[name="staffId"]').selectOption({ label: staffName });
    await calendar.locator('select[name="serviceId"]').selectOption({ label: serviceName });
    await calendar.getByRole("button", { name: w.createAppointment }).click();
    await expect(page.getByRole("status")).toContainText(w.notices.appointmentAdded);
    await expect(calendar).toContainText("Nadia E2E");
    await expect(calendar).toContainText(w.bookingStatuses.confirmed);

    const clientCard = page.locator("#clients li").filter({ hasText: "Nadia E2E" });
    await clientCard.getByLabel(w.privateNotes).fill("Préférence de coupe enregistrée.");
    await clientCard.getByRole("button", { name: w.saveNotes }).click();
    await expect(page.getByRole("status")).toContainText(w.notices.clientSaved);

    const appointment = calendar.locator("li").filter({ hasText: "Nadia E2E" });
    await appointment
      .getByLabel(w.reasonFor.replace("{action}", w.bookingActions.cancelled))
      .fill("Test de gestion du rendez-vous.");
    await appointment.getByRole("button", { name: w.bookingActions.cancelled }).click();
    await expect(page.getByRole("status")).toContainText(w.notices.transitionSaved);
    await expect(appointment).toContainText(w.bookingStatuses.cancelled);
  });

  test("SEC-E2E-01 a salon member cannot open another salon dashboard", async ({ page }) => {
    const owner = await createConfirmedUser({ accountType: "business" });
    const otherOwner = await createConfirmedUser({ accountType: "business" });
    const otherSalonId = await createSalonAs(
      otherOwner,
      `Private Salon ${Date.now().toString(36)}`,
    );
    await signInViaUi(page, "fr", owner.email, owner.password);
    await expect(page).toHaveURL(/\/fr\/dashboard$/);
    await page.goto(`/fr/dashboard/${otherSalonId}`);
    await expect(page.getByRole("heading", { name: M.fr.errors.notFoundTitle })).toBeVisible();
  });
});
