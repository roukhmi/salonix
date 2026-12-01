import { DEFAULT_LOCALE, isLocale, type Locale } from "@salonix/validation";
import type { EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { LOCALE_COOKIE } from "@/i18n/routing";
import { defaultDestination } from "@/lib/destinations";
import { createClient } from "@/lib/supabase/server";
import { loadViewerFlags } from "@/lib/viewer";

/** OTP types our email templates send (sign-up confirmation, recovery, email change). */
const EMAIL_OTP_TYPES: readonly EmailOtpType[] = ["email", "recovery", "email_change"];

function isEmailOtpType(value: string | null): value is EmailOtpType {
  return value !== null && (EMAIL_OTP_TYPES as readonly string[]).includes(value);
}

/** Whether the session was opened by a password-recovery link (JWT `amr` claim). */
function isRecoverySession(claims: Record<string, unknown> | undefined): boolean {
  const amr = claims?.amr;
  return (
    Array.isArray(amr) &&
    amr.some(
      (entry) =>
        typeof entry === "object" &&
        entry !== null &&
        "method" in entry &&
        entry.method === "recovery",
    )
  );
}

/**
 * Landing point of confirmation and password-recovery emails, in two forms:
 * - Salonix templates (local, CI, and hosted projects with custom SMTP):
 *   `/auth/confirm?token_hash=…&type=email|recovery|email_change` → `verifyOtp`.
 * - Supabase's default templates (hosted free plan, where templates can't be customised):
 *   Supabase verifies the link itself, then redirects to `/auth/confirm?code=…` (PKCE) →
 *   `exchangeCodeForSession`; a recovery session is recognised by its `amr` claim.
 * Either way the user is signed in, then sent to the reset-password page (recovery) or their
 * home: the dashboard for salon members and business accounts, the account page otherwise. The
 * language is the NEXT_LOCALE cookie, else the profile's, else French. Any failure ends on the
 * sign-in page with a translated "invalid link" message.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const code = searchParams.get("code");
  const type = searchParams.get("type");
  const cookieLocale = request.cookies.get(LOCALE_COOKIE)?.value;
  let locale: Locale | null = isLocale(cookieLocale) ? cookieLocale : null;

  const supabase = await createClient();
  let userId: string | undefined;
  let recovery = false;

  if (tokenHash && isEmailOtpType(type)) {
    const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (error) console.error("[auth/confirm] verification failed", error.code, error.status);
    userId = data.user?.id;
    recovery = type === "recovery";
  } else if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) console.error("[auth/confirm] code exchange failed", error.code, error.status);
    userId = data.user?.id;
    if (userId) {
      const { data: claims } = await supabase.auth.getClaims();
      recovery = isRecoverySession(claims?.claims);
    }
  }
  if (!userId) redirect(`/${locale ?? DEFAULT_LOCALE}/sign-in?error=link_invalid`);

  const flags = await loadViewerFlags(supabase, userId);
  locale ??= flags.locale ?? DEFAULT_LOCALE;

  if (recovery) redirect(`/${locale}/reset-password`);
  redirect(defaultDestination(flags, locale));
}
