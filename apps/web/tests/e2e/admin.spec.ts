import { expect, test } from "@playwright/test";
import { adminClient, createConfirmedUser, createSalonAs, type TestUser } from "./support/supabase";
import { M, signInAs } from "./support/ui";

const A = M.fr.admin;

async function withPlatformRole(role: "admin" | "moderator"): Promise<TestUser> {
  const user = await createConfirmedUser({ accountType: "customer" });
  const { error } = await adminClient().from("platform_roles").insert({ user_id: user.id, role });
  if (error) throw new Error(`grant ${role} failed: ${error.message}`);
  return user;
}

async function publishedSalon() {
  const owner = await createConfirmedUser({ accountType: "business" });
  const name = `Salon Admin ${Date.now().toString(36)}`;
  const salonId = await createSalonAs(owner, name);
  const admin = adminClient();
  await admin
    .from("salons")
    .update({ status: "published", published_at: new Date().toISOString() })
    .eq("id", salonId);
  const { data } = await admin.from("salons").select("slug").eq("id", salonId).single();
  if (!data?.slug) throw new Error("no slug");
  return { salonId, name, slug: data.slug };
}

test.describe("Administration", { tag: "@db" }, () => {
  test("SEC-E2E-03 admin URLs give 404 to non-admins", async ({ page }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    await signInAs(page, "fr", customer.email, customer.password);
    for (const path of ["/fr/admin", "/fr/admin/salons", "/fr/admin/reports", "/fr/admin/users"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: M.fr.errors.notFoundTitle })).toBeVisible();
    }
    await expect(page.getByRole("link", { name: M.fr.nav.admin })).toHaveCount(0);

    // Moderators reach the moderation sections but not the admin-only ones.
    const moderator = await withPlatformRole("moderator");
    await signInAs(page, "fr", moderator.email, moderator.password);
    await page.goto("/fr/admin/reports");
    await expect(page.getByRole("heading", { level: 2, name: A.reports.title })).toBeVisible();
    for (const path of ["/fr/admin/salons", "/fr/admin/users", "/fr/admin/audit"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: M.fr.errors.notFoundTitle })).toBeVisible();
    }
  });

  test("ADM-01 an admin sees the platform overview", async ({ page }) => {
    const admin = await withPlatformRole("admin");
    await signInAs(page, "fr", admin.email, admin.password);
    await page.getByRole("link", { name: M.fr.nav.admin }).first().click();
    await expect(page).toHaveURL(/\/fr\/admin$/);
    await expect(page.getByTestId("admin-stats")).toBeVisible();
    await expect(page.getByTestId("admin-stats")).toContainText(A.stats.salons_published);
  });

  test("ADM-02 an admin suspends a salon, then lifts the suspension", async ({ page }) => {
    const { name, slug } = await publishedSalon();
    const admin = await withPlatformRole("admin");
    await signInAs(page, "fr", admin.email, admin.password);

    await page.goto("/fr/admin/salons");
    const row = page.locator(`[data-salon="${slug}"]`);
    await row.getByLabel(A.salons.reasonFor.replace("{name}", name)).fill("Contenu frauduleux");
    await row.getByRole("button", { name: A.salons.suspend }).click();
    await expect(page.getByText(A.saved)).toBeVisible();
    await expect(row).toContainText(M.fr.salon.status.suspended);
    await expect(row).toContainText("Contenu frauduleux");

    await row.getByRole("button", { name: A.salons.unsuspend }).click();
    await expect(page.getByText(A.saved)).toBeVisible();
    await expect(row).toContainText(M.fr.salon.status.published);

    await page.goto("/fr/admin/audit");
    await expect(page.getByTestId("admin-audit")).toContainText("salon.suspended");
    await expect(page.getByTestId("admin-audit")).toContainText("salon.unsuspended");
  });

  test("ADM-03 a customer reports a salon and a moderator resolves it", async ({ page }) => {
    const { slug, name } = await publishedSalon();
    const customer = await createConfirmedUser({ accountType: "customer" });
    await signInAs(page, "fr", customer.email, customer.password);

    await page.goto(`/fr/s/${slug}`);
    const report = page.getByTestId("report-salon");
    await report.getByText(M.fr.report.salon).click();
    await report.getByLabel(M.fr.report.reasonLabel).selectOption("fake");
    await report.getByLabel(M.fr.report.detailsLabel).fill("Adresse inexistante");
    await report.getByRole("button", { name: M.fr.report.submit }).click();
    await expect(page.getByTestId("report-result")).toContainText(M.fr.report.sent);

    // Reporting the same salon again while the first report is open is refused.
    await page.getByTestId("report-salon").getByText(M.fr.report.salon).click();
    await page.getByTestId("report-salon").getByLabel(M.fr.report.reasonLabel).selectOption("spam");
    await page
      .getByTestId("report-salon")
      .getByRole("button", { name: M.fr.report.submit })
      .click();
    await expect(page.getByTestId("report-result")).toContainText(M.fr.apiErrors.ALREADY_REPORTED);

    const moderator = await withPlatformRole("moderator");
    await signInAs(page, "fr", moderator.email, moderator.password);
    await page.goto("/fr/admin/reports");
    const item = page.getByTestId("admin-reports").locator("li").filter({ hasText: name });
    await expect(item).toContainText("Adresse inexistante");
    await item.getByLabel(A.reports.noteLabel).fill("Vérifié avec le salon");
    await item.getByRole("button", { name: A.reports.actions.resolved }).click();
    await expect(page.getByText(A.saved)).toBeVisible();
    await expect(
      page.getByTestId("admin-reports").locator("li").filter({ hasText: name }),
    ).toHaveCount(0);

    await page.goto("/fr/admin/reports?view=closed");
    await expect(
      page.getByTestId("admin-reports").locator("li").filter({ hasText: name }),
    ).toContainText(A.reports.statuses.resolved);
  });

  test("ADM-04 an admin grants and revokes the moderator role", async ({ page }) => {
    const admin = await withPlatformRole("admin");
    const user = await createConfirmedUser({ accountType: "customer" });
    await signInAs(page, "fr", admin.email, admin.password);

    await page.goto(`/fr/admin/users?q=${encodeURIComponent(user.email)}`);
    const row = page.locator(`[data-user="${user.email}"]`);
    await row.getByRole("combobox").selectOption("moderator");
    await row.getByRole("button", { name: A.users.saveRole }).click();
    await expect(page.getByText(A.saved)).toBeVisible();

    await page.goto(`/fr/admin/users?q=${encodeURIComponent(user.email)}`);
    await expect(row).toContainText(A.users.roles.moderator);
    await row.getByRole("combobox").selectOption("none");
    await row.getByRole("button", { name: A.users.saveRole }).click();
    await expect(page.getByText(A.saved)).toBeVisible();

    const { data } = await adminClient()
      .from("platform_roles")
      .select("role")
      .eq("user_id", user.id)
      .maybeSingle();
    expect(data).toBeNull();
  });
});
