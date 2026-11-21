/**
 * Validation error codes. Schemas never contain human text: every issue message is one of
 * these keys, and the UI translates it (web: `validation.<key>` in each messages file).
 * Adding a key means adding its translation in ar, fr and en.
 */
export const VALIDATION_KEYS = [
  "required",
  "invalidEmail",
  "passwordTooShort",
  "passwordTooLong",
  "passwordsDoNotMatch",
  "nameTooShort",
  "nameTooLong",
  "invalidPhone",
  "invalidLocale",
  "invalidAccountType",
  "invalidAudience",
  "invalidCity",
  "invalidNeighborhood",
  "invalidCategory",
  "tooManyCategories",
  "salonNameTooShort",
  "salonNameTooLong",
] as const;

export type ValidationKey = (typeof VALIDATION_KEYS)[number];

export function isValidationKey(value: unknown): value is ValidationKey {
  return typeof value === "string" && (VALIDATION_KEYS as readonly string[]).includes(value);
}
