"use server";

import {
  DEFAULT_LOCALE,
  forgotPasswordSchema,
  isLocale,
  resetPasswordSchema,
  signInSchema,
  signUpMetadata,
  signUpSchema,
  type Locale,
} from "@salonix/validation";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authFormError, isNeutralSignUpError, isRateLimited } from "@/lib/auth-errors";
import { defaultDestination } from "@/lib/destinations";
import { publicEnv } from "@/lib/env";
import { fieldErrorsFrom, type ActionResult } from "@/lib/form-result";
import { safeNextPath } from "@/lib/safe-redirect";
import { createClient } from "@/lib/supabase/server";
import { currentUserId, loadViewerFlags } from "@/lib/viewer";

function localeFrom(value: unknown): Locale {
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

function record(input: unknown): Record<string, unknown> {
  return typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
}

/** Where auth emails send the user back to (token-hash flow, see app/auth/confirm). */
function confirmUrl(): string {
  return `${publicEnv().siteUrl}/auth/confirm`;
}

export type SignUpField = "fullName" | "email" | "password" | "accountType" | "locale";

/**
 * Creates the account. Success and "this email is already registered" return the same result,
 * so the page never reveals whether an account exists (rls-matrix §6).
 */
export async function signUpAction(input: unknown): Promise<ActionResult<SignUpField>> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom<SignUpField>(parsed.error.issues) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: { data: signUpMetadata(parsed.data), emailRedirectTo: confirmUrl() },
  });

  if (error) {
    if (isNeutralSignUpError(error)) return { ok: true };
    if (error.code === "email_address_invalid") {
      return { ok: false, fieldErrors: { email: "invalidEmail" } };
    }
    const formError = authFormError(error);
    if (formError === "generic") console.error("[auth] sign-up failed", error.code, error.status);
    return { ok: false, formError };
  }

  // Only when email confirmation is disabled does sign-up return a session right away.
  if (data.session && data.user) {
    revalidatePath("/", "layout");
    redirect(
      defaultDestination(
        { accountType: parsed.data.accountType, isSalonMember: false },
        parsed.data.locale,
      ),
    );
  }
  return { ok: true };
}

export type SignInField = "email" | "password";

export async function signInAction(input: unknown): Promise<ActionResult<SignInField>> {
  const raw = record(input);
  const locale = localeFrom(raw.locale);
  const parsed = signInSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom<SignInField>(parsed.error.issues) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    const formError = error ? authFormError(error) : "generic";
    if (formError === "generic") console.error("[auth] sign-in failed", error?.code, error?.status);
    return { ok: false, formError };
  }

  const destination =
    safeNextPath(raw.next) ??
    defaultDestination(await loadViewerFlags(supabase, data.user.id), locale);
  revalidatePath("/", "layout");
  redirect(destination);
}

/** Signs out this browser only (other devices keep their sessions). */
export async function signOutAction(formData: FormData): Promise<void> {
  const locale = localeFrom(formData.get("locale"));
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) console.error("[auth] sign-out failed", error.code, error.status);
  revalidatePath("/", "layout");
  redirect(`/${locale}`);
}

export type ForgotPasswordField = "email";

/** Always answers with the same neutral message, whether or not the account exists. */
export async function forgotPasswordAction(
  input: unknown,
): Promise<ActionResult<ForgotPasswordField>> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom<ForgotPasswordField>(parsed.error.issues) };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: confirmUrl(),
  });
  if (error) {
    if (isRateLimited(error)) return { ok: false, formError: "rateLimited" };
    console.error("[auth] password reset request failed", error.code, error.status);
  }
  return { ok: true };
}

export type ResetPasswordField = "password" | "confirmPassword";

/** Sets a new password for the user signed in through the recovery link. */
export async function resetPasswordAction(
  input: unknown,
): Promise<ActionResult<ResetPasswordField>> {
  const raw = record(input);
  const locale = localeFrom(raw.locale);
  const parsed = resetPasswordSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom<ResetPasswordField>(parsed.error.issues) };
  }

  const supabase = await createClient();
  if (!(await currentUserId(supabase))) return { ok: false, formError: "sessionExpired" };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    const formError = authFormError(error);
    if (formError === "generic") {
      console.error("[auth] password update failed", error.code, error.status);
    }
    return { ok: false, formError };
  }

  revalidatePath("/", "layout");
  redirect(`/${locale}/account?status=password-updated`);
}
