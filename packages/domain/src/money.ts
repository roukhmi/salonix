import { INTL_LOCALES, type Locale } from "@salonix/validation";

/** Currency labels as used in Moroccan salons: "150 DH" / "150 درهم". */
const CURRENCY_LABELS: Record<string, Record<Locale, string>> = {
  MAD: { ar: "درهم", fr: "DH", en: "DH" },
};

/** Non-breaking space: keeps the amount and its currency on one line. */
const NBSP = String.fromCharCode(0xa0);

/**
 * Formats an amount stored in minor units (centimes) with Moroccan conventions (`fr-MA`
 * groups thousands with a dot: "1.500 DH"). Whole amounts show no decimals ("150 DH");
 * others show two ("149,50 DH"). Unknown currencies fall back to the ISO code.
 * Wording around the amount ("from …", "on request") comes from the UI translations.
 */
export function formatMoney(minor: number, locale: Locale, currency = "MAD"): string {
  if (!Number.isInteger(minor) || minor < 0) {
    throw new RangeError(`Amount must be a non-negative integer of minor units, got ${minor}`);
  }
  const whole = minor % 100 === 0;
  const amount = new Intl.NumberFormat(INTL_LOCALES[locale], {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: 2,
    numberingSystem: "latn",
  }).format(minor / 100);
  const label = CURRENCY_LABELS[currency]?.[locale] ?? currency;
  return `${amount}${NBSP}${label}`;
}
