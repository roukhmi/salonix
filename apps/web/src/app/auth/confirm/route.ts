import { DEFAULT_LOCALE, isLocale, type Locale } from "@salonix/validation";
import type { EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { LOCALE_COOKIE } from "@/i18n/routing";
import { defaultDestination } from "@/lib/destinations";
import { createClient } from "@/lib/supabase/server";
import { loadViewerFlags } from "@/lib/viewer";

/** OTP types an email link may carry (Supabase Auth token-hash flow). */
const EMAIL_OTP_TYPES: readonly EmailOtpType[] = [
  "email",
  "recovery",
  "signup",
  "invite",
  "magiclink",
  "email_change",
];

function isEmailOtpType(value: string | null): value is EmailOtpType {
  return value !== null && (EMAIL_OTP_TYPES as readonly string[]).includes(value);
}

/**
 * Landing point of confirmation and password-recovery emails:
 * `/auth/confirm?token_hash=…&type=email|recovery`. Verifies the token (which signs the user
 * in), then opens the reset-password page (recovery) or the user's home: the dashboard for
 * salon members and business accounts, the account page otherwise. The language is the
 * NEXT_LOCALE cookie, else the profile's, else French. Any failure ends on the sign-in page
 * with a translated "invalid link" message.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const cookieLocale = request.cookies.get(LOCALE_COOKIE)?.value;
  let locale: Locale | null = isLocale(cookieLocale) ? cookieLocale : null;

  if (!tokenHash || !isEmailOtpType(type)) {
    redirect(`/${locale ?? DEFAULT_LOCALE}/sign-in?error=link_invalid`);
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
  const userId = data.user?.id;
  if (error || !userId) {
    if (error) console.error("[auth/confirm] verification failed", error.code, error.status);
    redirect(`/${locale ?? DEFAULT_LOCALE}/sign-in?error=link_invalid`);
  }

  const flags = await loadViewerFlags(supabase, userId);
  locale ??= flags.locale ?? DEFAULT_LOCALE;

  if (type === "recovery") redirect(`/${locale}/reset-password`);
  redirect(defaultDestination(flags, locale));
}
