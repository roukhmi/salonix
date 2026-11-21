import { z } from "zod";

export const LOCALES = ["ar", "fr", "en"] as const;
export type Locale = (typeof LOCALES)[number];

/** Fallback when the browser language is not supported (decision D5). */
export const DEFAULT_LOCALE: Locale = "fr";

/**
 * BCP 47 tags passed to `Intl` for each app locale. `ar-MA` uses Latin digits and Moroccan
 * month names; `en-GB` gives day-first dates, as used in Morocco.
 */
export const INTL_LOCALES: Record<Locale, string> = {
  ar: "ar-MA",
  fr: "fr-MA",
  en: "en-GB",
};

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

export function directionOf(locale: Locale): "rtl" | "ltr" {
  return locale === "ar" ? "rtl" : "ltr";
}

export const localeSchema = z.enum(LOCALES, { error: "invalidLocale" });
