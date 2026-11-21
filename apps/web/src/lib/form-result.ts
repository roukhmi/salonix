import { isValidationKey, type ValidationKey } from "@salonix/validation";
import type { Messages } from "@/i18n/messages";

/** Form-level error, translated under `formErrors.<key>`. */
export type FormErrorKey = keyof Messages["formErrors"];

export type FieldErrors<Field extends string> = Partial<Record<Field, ValidationKey>>;

/**
 * What a server action returns to its form. Success usually redirects instead of returning;
 * failures carry translatable keys only, never raw server messages.
 */
export type ActionResult<Field extends string = string> =
  | { ok: true }
  | { ok: false; formError?: FormErrorKey; fieldErrors?: FieldErrors<Field> };

interface IssueLike {
  path: readonly PropertyKey[];
  message: string;
}

/**
 * First validation key per top-level field. Schemas only emit `ValidationKey` messages; a
 * non-key message (malformed request) is reported as `required`.
 */
export function fieldErrorsFrom<Field extends string>(issues: readonly IssueLike[]) {
  const errors: Partial<Record<string, ValidationKey>> = {};
  for (const issue of issues) {
    const field = issue.path[0];
    if (typeof field !== "string" || errors[field]) continue;
    errors[field] = isValidationKey(issue.message) ? issue.message : "required";
  }
  return errors as FieldErrors<Field>;
}
