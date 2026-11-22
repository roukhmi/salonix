import { DEFAULT_TIME_ZONE } from "@salonix/domain";
import { INTL_LOCALES, type Locale } from "@salonix/validation";

/**
 * Numbers and dates go through the Moroccan BCP 47 tags (`ar-MA`, `fr-MA`, `en-GB`) and always
 * use Latin digits, as is usual in Morocco (I18N-05). Message catalogues receive the formatted
 * strings as parameters rather than formatting numbers themselves.
 */
export function formatNumber(value: number, locale: Locale): string {
  return new Intl.NumberFormat(INTL_LOCALES[locale], { numberingSystem: "latn" }).format(value);
}

export function formatDate(
  value: Date | string,
  locale: Locale,
  options: Intl.DateTimeFormatOptions = { dateStyle: "long" },
): string {
  return new Intl.DateTimeFormat(INTL_LOCALES[locale], {
    timeZone: DEFAULT_TIME_ZONE,
    numberingSystem: "latn",
    ...options,
  }).format(typeof value === "string" ? new Date(value) : value);
}

export function formatYear(value: Date, locale: Locale): string {
  return formatDate(value, locale, { year: "numeric" });
}

/**
 * Wraps user-provided text (an email address, a salon name) in Unicode first-strong isolates,
 * so it keeps its own direction inside an Arabic sentence and vice versa.
 */
export function isolate(text: string): string {
  return `⁨${text}⁩`;
}
