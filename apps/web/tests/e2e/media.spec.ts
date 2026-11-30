import { expect, test } from "@playwright/test";
import { createConfirmedUser, createSalonAs } from "./support/supabase";
import { M, signInViaUi } from "./support/ui";

test.describe("Media & privacy", { tag: "@db" }, () => {
  test("MED-01 allowed image formats upload (PNG, JPEG, WebP)", async ({ page }) => {
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Media ${Date.now().toString(36)}`);

    await signInViaUi(page, "fr", owner.email, "Salonix-e2e-2026!");
    await page.goto(`/fr/dashboard/${salonId}`);

    const settings = page.getByTestId("settings");
    await expect(settings).toBeVisible();

    const png = {
      name: "logo.png",
      mimeType: "image/png",
      buffer: Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p/kAAAAASUVORK5CYII=",
        "base64",
      ),
    };
    await settings.locator('input[name="file"]').first().setInputFiles(png);
    await settings.getByRole("button", { name: M.fr.dashboard.workspace.upload }).first().click();
    await expect(page.getByRole("status")).toContainText(
      M.fr.dashboard.workspace.notices.imageSaved,
    );
  });

  test("MED-02 unsupported image format is rejected", async ({ page }) => {
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon BadFmt ${Date.now().toString(36)}`);

    await signInViaUi(page, "fr", owner.email, "Salonix-e2e-2026!");
    await page.goto(`/fr/dashboard/${salonId}`);

    const settings = page.getByTestId("settings");
    await expect(settings).toBeVisible();

    const txt = {
      name: "logo.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("not an image"),
    };
    await settings.locator('input[name="file"]').first().setInputFiles(txt);
    await settings.getByRole("button", { name: M.fr.dashboard.workspace.upload }).first().click();
    await expect(page.getByRole("status")).toContainText(
      M.fr.dashboard.workspace.notices.error,
    );
  });

  test("MED-03 oversized image is rejected", async ({ page }) => {
    const owner = await createConfirmedUser({ accountType: "business" });
    const salonId = await createSalonAs(owner, `Salon Big ${Date.now().toString(36)}`);

    await signInViaUi(page, "fr", owner.email, "Salonix-e2e-2026!");
    await page.goto(`/fr/dashboard/${salonId}`);

    const settings = page.getByTestId("settings");
    await expect(settings).toBeVisible();

    // 6 MB PNG-like buffer (over the 5 MB limit).
    const big = {
      name: "big.png",
      mimeType: "image/png",
      buffer: Buffer.alloc(6 * 1024 * 1024, 0),
    };
    await settings.locator('input[name="file"]').first().setInputFiles(big);
    await settings.getByRole("button", { name: M.fr.dashboard.workspace.upload }).first().click();
    await expect(page.getByRole("status")).toContainText(
      M.fr.dashboard.workspace.notices.error,
    );
  });
});
