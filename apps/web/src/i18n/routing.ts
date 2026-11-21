import { DEFAULT_LOCALE, LOCALES } from "@salonix/validation";
import { defineRouting } from "next-intl/routing";

/** Remembers the visitor's language; read by the proxy and by /auth/confirm. */
export const LOCALE_COOKIE = "NEXT_LOCALE";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/**
 * Every page lives under a locale prefix (/ar, /fr, /en — AD-05). A visit to `/` goes to the
 * language from the NEXT_LOCALE cookie, else the browser's Accept-Language, else French (D5).
 */
export const routing = defineRouting({
  locales: LOCALES,
  defaultLocale: DEFAULT_LOCALE,
  localePrefix: "always",
  localeCookie: { name: LOCALE_COOKIE, maxAge: LOCALE_COOKIE_MAX_AGE, sameSite: "lax" },
});
