import { z } from "zod";

/**
 * Moroccan numbers: 9 national digits starting with 5 (landline), 6 or 7 (mobile) or 8 (other
 * services), written as `0XXXXXXXXX` nationally or `+212XXXXXXXXX` internationally.
 * Accepts `+212…`, `00212…`, `212…`, `0…`, the common `+2120…` mistake, and separators
 * (spaces, dots, dashes, slashes, parentheses).
 */
const MOROCCAN_PHONE = /^(?:(?:\+|00)?212)?0?([5-8]\d{8})$/;

/** Returns the number in E.164 form (`+212XXXXXXXXX`), or `null` if it is not a Moroccan number. */
export function normalizeMoroccanPhone(input: string): string | null {
  const compact = input.trim().replace(/[\s.\-/()]/g, "");
  const match = MOROCCAN_PHONE.exec(compact);
  return match ? `+212${match[1]}` : null;
}

/** Required Moroccan phone number, output normalised to E.164. */
export const moroccanPhoneSchema = z.string().transform((value, ctx) => {
  const normalized = normalizeMoroccanPhone(value);
  if (normalized === null) {
    ctx.addIssue({ code: "custom", message: value.trim() === "" ? "required" : "invalidPhone" });
    return z.NEVER;
  }
  return normalized;
});

/** Optional Moroccan phone number: empty input becomes `null`. */
export const optionalMoroccanPhoneSchema = z.string().transform((value, ctx) => {
  if (value.trim() === "") return null;
  const normalized = normalizeMoroccanPhone(value);
  if (normalized === null) {
    ctx.addIssue({ code: "custom", message: "invalidPhone" });
    return z.NEVER;
  }
  return normalized;
});
