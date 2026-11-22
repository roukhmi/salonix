import { describe, expect, it } from "vitest";
import { getEnv } from "./helpers/env";
import { tokenHashLink, waitForEmail } from "./helpers/mailpit";
import {
  adminClient,
  anonClient,
  createConfirmedUser,
  signIn,
  TEST_PASSWORD,
  uniqueEmail,
} from "./helpers/supabase";

async function countUsersWithEmail(email: string): Promise<number> {
  const admin = adminClient();
  let count = 0;
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw error;
    count += data.users.filter((user) => user.email === email).length;
    if (data.users.length < 1000) return count;
  }
}

describe("INT-01 registration creates the auth user and the profile", () => {
  it("INT-01 sign-up stores the profile from metadata, mails an Arabic token-hash link, and confirming it opens a session", async () => {
    const { siteUrl } = getEnv();
    const email = uniqueEmail("int01-ar");

    const { data, error } = await anonClient().auth.signUp({
      email,
      password: TEST_PASSWORD,
      options: {
        data: { full_name: "  Amina Test  ", locale: "ar", account_type: "business" },
        emailRedirectTo: `${siteUrl}/auth/confirm`,
      },
    });
    expect(error).toBeNull();
    expect(data.session).toBeNull(); // email confirmation is required
    const userId = data.user?.id;
    expect(userId).toBeDefined();
    if (!userId) return;

    // The profile exists before confirmation (read with the trusted client: no session yet).
    const { data: profile, error: profileError } = await adminClient()
      .from("profiles")
      .select("full_name, locale, account_type, phone")
      .eq("id", userId)
      .single();
    expect(profileError).toBeNull();
    expect(profile).toEqual({
      full_name: "Amina Test",
      locale: "ar",
      account_type: "business",
      phone: null,
    });

    // Unconfirmed accounts cannot sign in.
    const early = await anonClient().auth.signInWithPassword({ email, password: TEST_PASSWORD });
    expect(early.error?.code).toBe("email_not_confirmed");
    expect(early.data.session).toBeNull();

    // Confirmation email: Arabic body, token-hash link to /auth/confirm.
    const mail = await waitForEmail(email);
    expect(mail.subject).toContain("Salonix");
    expect(mail.html).toContain('dir="rtl"');
    expect(mail.html).toContain("تأكيد بريدي الإلكتروني");
    const link = tokenHashLink(mail.html);
    expect(`${link.origin}${link.pathname}`).toBe(`${siteUrl}/auth/confirm`);
    expect(link.searchParams.get("type")).toBe("email");
    const tokenHash = link.searchParams.get("token_hash");
    expect(tokenHash).toMatch(/^[A-Za-z0-9_-]{20,}$/);
    if (!tokenHash) return;

    // What /auth/confirm does: verify the token hash, which opens a session.
    const client = anonClient();
    const verified = await client.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
    expect(verified.error).toBeNull();
    expect(verified.data.session?.user.id).toBe(userId);
    expect(verified.data.user?.email_confirmed_at).toBeTruthy();

    const own = await client.from("profiles").select("id, full_name").eq("id", userId);
    expect(own.error).toBeNull();
    expect(own.data).toEqual([{ id: userId, full_name: "Amina Test" }]);

    // Password sign-in now works.
    await expect(signIn(email, TEST_PASSWORD)).resolves.toBeDefined();
  });

  it("INT-01 the confirmation email follows the locale (en) and defaults to French", async () => {
    const { siteUrl } = getEnv();
    const english = uniqueEmail("int01-en");
    const french = uniqueEmail("int01-fr");

    const en = await anonClient().auth.signUp({
      email: english,
      password: TEST_PASSWORD,
      options: {
        data: { full_name: "Sam Test", locale: "en" },
        emailRedirectTo: `${siteUrl}/auth/confirm`,
      },
    });
    expect(en.error).toBeNull();
    const fr = await anonClient().auth.signUp({
      email: french,
      password: TEST_PASSWORD,
      options: { data: { full_name: "Nadia Test" }, emailRedirectTo: `${siteUrl}/auth/confirm` },
    });
    expect(fr.error).toBeNull();

    const enMail = await waitForEmail(english);
    expect(enMail.html).toContain('lang="en"');
    expect(enMail.html).toContain("Confirm my email");

    const frMail = await waitForEmail(french);
    expect(frMail.html).toContain('lang="fr"');
    expect(frMail.html).toContain("Confirmer mon e-mail");
    expect(tokenHashLink(frMail.html).searchParams.get("type")).toBe("email");

    const { data: profile } = await adminClient()
      .from("profiles")
      .select("locale, account_type")
      .eq("id", fr.data.user?.id ?? "")
      .single();
    expect(profile).toEqual({ locale: "fr", account_type: "customer" });
  });

  it("INT-01 a duplicate sign-up returns no error and does not create a second account", async () => {
    const user = await createConfirmedUser({ label: "int01-dup" });

    const again = await anonClient().auth.signUp({
      email: user.email,
      password: "Another-password-123",
      options: { emailRedirectTo: `${getEnv().siteUrl}/auth/confirm` },
    });
    expect(again.error).toBeNull(); // neutral response: account existence is not revealed
    expect(again.data.session).toBeNull();
    expect(await countUsersWithEmail(user.email)).toBe(1);

    // The original password still works; the attempted one does not.
    await expect(signIn(user.email, TEST_PASSWORD)).resolves.toBeDefined();
    const wrong = await anonClient().auth.signInWithPassword({
      email: user.email,
      password: "Another-password-123",
    });
    expect(wrong.error?.code).toBe("invalid_credentials");
  });
});

describe("INT-02 sign-in, sign-out and token refresh", () => {
  it("INT-02 password sign-in returns a session that authenticates API calls", async () => {
    const user = await createConfirmedUser({ label: "int02-signin" });
    const client = anonClient();

    const { data, error } = await client.auth.signInWithPassword({
      email: user.email,
      password: TEST_PASSWORD,
    });
    expect(error).toBeNull();
    expect(data.session?.access_token).toBeTruthy();
    expect(data.session?.refresh_token).toBeTruthy();
    expect(data.user?.id).toBe(user.id);

    const me = await client.auth.getUser();
    expect(me.data.user?.id).toBe(user.id);

    const profile = await client.from("profiles").select("id").eq("id", user.id);
    expect(profile.data).toEqual([{ id: user.id }]);
  });

  it("INT-02 refreshing rotates the refresh token and keeps the user signed in", async () => {
    const user = await createConfirmedUser({ label: "int02-refresh" });
    const before = (await user.client.auth.getSession()).data.session;
    expect(before).not.toBeNull();
    if (!before) return;

    const { data, error } = await user.client.auth.refreshSession();
    expect(error).toBeNull();
    expect(data.session?.refresh_token).toBeTruthy();
    expect(data.session?.refresh_token).not.toBe(before.refresh_token);
    expect(data.user?.id).toBe(user.id);

    const me = await user.client.auth.getUser();
    expect(me.error).toBeNull();
    expect(me.data.user?.id).toBe(user.id);
  });

  it("INT-02 sign-out clears the session and revokes the refresh token", async () => {
    const user = await createConfirmedUser({ label: "int02-signout" });
    const session = (await user.client.auth.getSession()).data.session;
    expect(session).not.toBeNull();
    if (!session) return;

    const { error } = await user.client.auth.signOut();
    expect(error).toBeNull();
    expect((await user.client.auth.getSession()).data.session).toBeNull();

    const reuse = await anonClient().auth.refreshSession({ refresh_token: session.refresh_token });
    expect(reuse.error).not.toBeNull();
    expect(reuse.data.session).toBeNull();
  });

  it("INT-02 a wrong password is rejected without a session", async () => {
    const user = await createConfirmedUser({ label: "int02-wrong" });
    const { data, error } = await anonClient().auth.signInWithPassword({
      email: user.email,
      password: "not-the-password",
    });
    expect(error?.code).toBe("invalid_credentials");
    expect(data.session).toBeNull();
  });
});
