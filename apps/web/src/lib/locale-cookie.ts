import "server-only";
import type { Locale } from "@salonix/validation";
import { cookies } from "next/headers";
import { LOCALE_COOKIE, LOCALE_COOKIE_MAX_AGE } from "@/i18n/routing";
import { publicEnv } from "@/lib/env";

/** Stores the visitor's explicit language choice (Server Actions and Route Handlers only). */
export async function rememberLocale(locale: Locale): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: LOCALE_COOKIE_MAX_AGE,
    sameSite: "lax",
    secure: publicEnv().siteUrl.startsWith("https://"),
  });
}
