import { expect, test, type Page } from "@playwright/test";
import { waitForAuthLink } from "./support/mailpit";
import {
  createConfirmedUser,
  createSalonAs,
  profileOf,
  TEST_PASSWORD,
  uniqueEmail,
  usersWithEmail,
} from "./support/supabase";
import { M, signInViaUi } from "./support/ui";

const fr = M.fr;

/** All authentication tests need the local Supabase stack (CI). */
test.describe("Authentication", { tag: "@db" }, () => {
  /**
   * A Supabase session cookie: `sb-<ref>-auth-token`, possibly chunked (`.0`, `.1`). Sign-up also
   * stores `sb-<ref>-auth-token-code-verifier` (PKCE), which is not a session.
   */
  async function hasAuthCookie(page: Page) {
    const cookies = await page.context().cookies();
    return cookies.some((cookie) => /^sb-.+-auth-token(\.\d+)?$/.test(cookie.name));
  }

  /** Behavioural check: without a session, the account page sends the visitor to sign-in. */
  async function expectSignedOut(page: Page) {
    await page.goto("/fr/account");
    await expect(page).toHaveURL(/\/fr\/sign-in\?next=%2Ffr%2Faccount$/);
  }

  async function fillSignUp(page: Page, email: string, fullName: string) {
    await page.getByLabel(fr.auth.fields.fullName).fill(fullName);
    await page.getByLabel(fr.auth.fields.email).fill(email);
    await page.getByLabel(fr.auth.fields.password, { exact: true }).fill(TEST_PASSWORD);
    await page.getByRole("button", { name: fr.auth.signUp.submit }).click();
  }

  const header = (page: Page) => page.getByRole("banner");

  test("AUTH-01 register as a customer, confirm by email, land on the account page", async ({
    page,
  }) => {
    const email = uniqueEmail();
    const since = new Date();
    await page.goto("/fr/sign-up?type=customer");
    await expect(
      page.getByRole("radio", { name: new RegExp(fr.auth.accountType.customer.title) }),
    ).toBeChecked();
    await fillSignUp(page, email, "Salma Test");
    await expect(page.getByTestId("sign-up-success")).toBeVisible();
    await expect(page.getByTestId("sign-up-success")).toContainText(fr.auth.signUp.successTitle);
    // Not signed in until the email is confirmed.
    expect(await hasAuthCookie(page)).toBe(false);
    await expectSignedOut(page);

    await page.goto(await waitForAuthLink(email, "email", since));
    await expect(page).toHaveURL(/\/fr\/account$/);
    await expect(page.getByTestId("account-email")).toHaveText(email);

    const [id] = await usersWithEmail(email);
    expect(id).toBeTruthy();
    const profile = await profileOf(id!);
    expect(profile).toMatchObject({
      full_name: "Salma Test",
      locale: "fr",
      account_type: "customer",
    });
  });

  test("AUTH-02 register as a salon owner and land on the dashboard onboarding", async ({
    page,
  }) => {
    const email = uniqueEmail();
    const since = new Date();
    await page.goto("/fr/sign-up?type=business");
    await expect(
      page.getByRole("radio", { name: new RegExp(fr.auth.accountType.business.title) }),
    ).toBeChecked();
    await fillSignUp(page, email, "Youssef Salon");
    await expect(page.getByTestId("sign-up-success")).toBeVisible();

    await page.goto(await waitForAuthLink(email, "email", since));
    await expect(page).toHaveURL(/\/fr\/dashboard$/);
    await expect(
      page.getByRole("heading", { level: 2, name: fr.dashboard.createSalon.title }),
    ).toBeVisible();
    const [id] = await usersWithEmail(email);
    expect((await profileOf(id!)).account_type).toBe("business");
  });

  test("AUTH-03 sign in establishes a session and shows the signed-in navigation", async ({
    page,
  }) => {
    const user = await createConfirmedUser({ accountType: "customer" });
    await signInViaUi(page, "fr", user.email, user.password);
    await expect(page).toHaveURL(/\/fr\/account$/);
    expect(await hasAuthCookie(page)).toBe(true);
    await expect(header(page).getByRole("link", { name: fr.nav.account })).toBeVisible();
    await expect(header(page).getByRole("button", { name: fr.nav.signOut })).toBeVisible();
    await expect(header(page).getByRole("link", { name: fr.nav.signIn })).toHaveCount(0);
  });

  test("AUTH-04 sign out clears the session and protected pages redirect again", async ({
    page,
  }) => {
    const user = await createConfirmedUser({ accountType: "customer" });
    await signInViaUi(page, "fr", user.email, user.password);
    await expect(page).toHaveURL(/\/fr\/account$/);

    await header(page).getByRole("button", { name: fr.nav.signOut }).click();
    await expect(page).toHaveURL(/\/fr$/);
    await expect(header(page).getByRole("link", { name: fr.nav.signIn })).toBeVisible();
    expect(await hasAuthCookie(page)).toBe(false);

    await page.goto("/fr/account");
    await expect(page).toHaveURL(/\/fr\/sign-in\?next=%2Ffr%2Faccount$/);
  });

  test("AUTH-05 invalid credentials show a translated error and create no session", async ({
    page,
  }) => {
    const user = await createConfirmedUser({ accountType: "customer" });
    await signInViaUi(page, "fr", user.email, "wrong-password-123");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      fr.formErrors.invalidCredentials,
    );
    await expect(page).toHaveURL(/\/fr\/sign-in$/);
    expect(await hasAuthCookie(page)).toBe(false);
    // The typed email is kept after the error.
    await expect(page.getByLabel(fr.auth.fields.email)).toHaveValue(user.email);

    // An unknown address gets exactly the same message (no account enumeration).
    await signInViaUi(page, "ar", uniqueEmail(), "wrong-password-123");
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      M.ar.formErrors.invalidCredentials,
    );
    expect(await hasAuthCookie(page)).toBe(false);
  });

  test("AUTH-06 signing up with an existing email shows the neutral message and creates no account", async ({
    page,
  }) => {
    const existing = await createConfirmedUser({ accountType: "customer" });
    await page.goto("/fr/sign-up");
    await fillSignUp(page, existing.email, "Someone Else");
    await expect(page.getByTestId("sign-up-success")).toBeVisible();
    await expect(page.getByTestId("sign-up-success")).toContainText(fr.auth.signUp.successTitle);
    expect(await usersWithEmail(existing.email)).toEqual([existing.id]);
    expect(await hasAuthCookie(page)).toBe(false);
    await expectSignedOut(page);
  });

  test("AUTH-07 password reset by email: the new password works, the old one fails", async ({
    page,
  }) => {
    const user = await createConfirmedUser({ accountType: "customer" });
    const newPassword = "Nouveau-mot-2026!";
    const since = new Date();

    await page.goto("/fr/forgot-password");
    await page.getByLabel(fr.auth.fields.email).fill(user.email);
    await page.getByRole("button", { name: fr.auth.forgot.submit }).click();
    await expect(page.getByTestId("forgot-password-success")).toBeVisible();

    await page.goto(await waitForAuthLink(user.email, "recovery", since));
    await expect(page).toHaveURL(/\/fr\/reset-password$/);
    await page.getByLabel(fr.auth.fields.newPassword, { exact: true }).fill(newPassword);
    await page.getByLabel(fr.auth.fields.confirmPassword, { exact: true }).fill(newPassword);
    await page.getByRole("button", { name: fr.auth.reset.submit }).click();
    await expect(page).toHaveURL(/\/fr\/account\?status=password-updated$/);
    await expect(page.getByText(fr.account.passwordUpdated)).toBeVisible();

    await header(page).getByRole("button", { name: fr.nav.signOut }).click();
    await expect(page).toHaveURL(/\/fr$/);

    await signInViaUi(page, "fr", user.email, user.password);
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(
      fr.formErrors.invalidCredentials,
    );

    await signInViaUi(page, "fr", user.email, newPassword);
    await expect(page).toHaveURL(/\/fr\/account$/);
  });

  test("AUTH-07 a used or invalid email link ends on sign-in with a translated message", async ({
    page,
  }) => {
    await page.goto("/auth/confirm?token_hash=not-a-real-token&type=recovery");
    await expect(page).toHaveURL(/\/fr\/sign-in\?error=link_invalid$/);
    await expect(page.getByRole("main").getByRole("alert")).toHaveText(fr.formErrors.linkInvalid);

    await page.goto("/auth/confirm?token_hash=abc&type=not-a-type");
    await expect(page).toHaveURL(/\/fr\/sign-in\?error=link_invalid$/);
  });

  test("AUTH-08 the session survives a reload and a new tab", async ({ page, context }) => {
    const user = await createConfirmedUser({ accountType: "customer" });
    await signInViaUi(page, "fr", user.email, user.password);
    await expect(page).toHaveURL(/\/fr\/account$/);

    await page.reload();
    await expect(page).toHaveURL(/\/fr\/account$/);
    await expect(header(page).getByRole("link", { name: fr.nav.account })).toBeVisible();

    const tab = await context.newPage();
    await tab.goto("/fr/account");
    await expect(tab).toHaveURL(/\/fr\/account$/);
    await expect(tab.getByTestId("account-email")).toHaveText(user.email);
  });

  test("AUTH-09 a protected page redirects to sign-in, then back after signing in", async ({
    page,
  }) => {
    const owner = await createConfirmedUser({ accountType: "business" });
    await page.goto("/fr/dashboard");
    await expect(page).toHaveURL(/\/fr\/sign-in\?next=%2Ffr%2Fdashboard$/);

    await page.getByLabel(fr.auth.fields.email).fill(owner.email);
    await page.getByLabel(fr.auth.fields.password, { exact: true }).fill(owner.password);
    await page.getByRole("button", { name: fr.auth.signIn.submit }).click();
    await expect(page).toHaveURL(/\/fr\/dashboard$/);
  });

  test("AUTH-09 an external next parameter is ignored after signing in (no open redirect)", async ({
    page,
  }) => {
    const user = await createConfirmedUser({ accountType: "customer" });
    await signInViaUi(
      page,
      "fr",
      user.email,
      user.password,
      `?next=${encodeURIComponent("https://evil.example/fr/account")}`,
    );
    await expect(page).toHaveURL(/^http:\/\/localhost:3000\/fr\/account$/);
  });

  test("AUTH-10 the dashboard entry is shown only to salon members and business accounts", async ({
    browser,
  }) => {
    const customer = await createConfirmedUser({ accountType: "customer" });
    const business = await createConfirmedUser({ accountType: "business" });
    const member = await createConfirmedUser({ accountType: "customer" });
    await createSalonAs(member, `E2E Salon ${Date.now()}`);

    const cases = [
      { user: customer, dashboard: false, lands: /\/fr\/account$/ },
      { user: business, dashboard: true, lands: /\/fr\/dashboard$/ },
      { user: member, dashboard: true, lands: /\/fr\/dashboard$/ },
    ];
    for (const { user, dashboard, lands } of cases) {
      const context = await browser.newContext({ locale: "fr-FR" });
      const page = await context.newPage();
      await signInViaUi(page, "fr", user.email, user.password);
      await expect(page).toHaveURL(lands);
      await expect(header(page).getByRole("link", { name: fr.nav.dashboard })).toHaveCount(
        dashboard ? 1 : 0,
      );
      await context.close();
    }
  });
});
